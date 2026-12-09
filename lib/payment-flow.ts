'use client';

import type { PaymentStatusResp } from './analytics';
import type { DropResult, DropStatus } from './checkout-api';

/**
 * Backend-authoritative payment resolution — G2.2. The backend `/api/payment/status` is the SOLE
 * authority on payment outcome; this module only classifies its order-level status and runs a bounded
 * UI poll. It never infers PAID/FAILED from an SDK callback and never invents a backend state.
 *
 * The 15-second window is a UI mechanism, NOT a payment timeout: when it elapses with the order still
 * ACTIVE/unknown, the UI shows "processing" and the order remains fully alive and resumable — nothing
 * is terminated, and no second payment is started while the same attempt is unresolved.
 */

/** The only order-level states the backend reports. `UNKNOWN` = status unreadable right now (NOT failure). */
export type OrderOutcome = 'PAID' | 'ACTIVE' | 'TERMINATED' | 'EXPIRED' | 'UNKNOWN';

export const VERIFY_WINDOW_MS = 15_000; // UI window only — never a payment timeout
export const VERIFY_INTERVAL_MS = 2_000; // gentle poll; avoids uncontrolled/too-frequent requests

/**
 * Map a `/api/payment/status` envelope to an {@link OrderOutcome}. An `ok:false` / unreadable / absent
 * status is `UNKNOWN`, never a failure. Only the backend's own word is used; no SDK input is consulted.
 */
export function classifyOrderOutcome(resp: PaymentStatusResp | null | undefined): OrderOutcome {
  if (!resp || resp.ok !== true || !resp.data) return 'UNKNOWN';
  if (resp.data.paid === true) return 'PAID';
  const s = (resp.data.order_status ?? '').toUpperCase();
  if (s === 'PAID') return 'PAID';
  if (s === 'TERMINATED') return 'TERMINATED';
  if (s === 'EXPIRED') return 'EXPIRED';
  if (s === 'ACTIVE') return 'ACTIVE';
  return 'UNKNOWN';
}

/** PAID and the two terminal states are final; ACTIVE/UNKNOWN mean "keep checking / still resumable". */
export function isResolved(o: OrderOutcome): boolean {
  return o === 'PAID' || o === 'TERMINATED' || o === 'EXPIRED';
}

/* ------------------------------------------------- dropped-transaction orchestration (D1) */

/**
 * May we ask the backend to reconcile this attempt yet? ONLY when the order is NOT resolved — i.e. the
 * attempt ended ACTIVE or UNKNOWN (the customer closed/left the sheet, or the 15 s window elapsed with
 * nothing final). A PAID order, or one already TERMINATED/EXPIRED by the backend, needs nothing. This
 * is the web analogue of the New App's "returned with no verdict" reconcile condition.
 */
export function shouldReconcile(outcome: OrderOutcome): boolean {
  return !isResolved(outcome);
}

/**
 * The backend `release_reason` words that mean "settled — never ask about this order again" (the New
 * App's DROP_TERMINAL_REASONS, read from the DEPLOYED `akt_app_wallet_terminate_and_release()`). It is
 * an ALLOWLIST: a terminal reason retires the order client-side; everything ELSE (webhook-busy,
 * lock-busy, db-error, refuse:pre-state-*, unreachable, …) is transient and leaves the order open so a
 * later attempt may reconcile again. `refuse:backend-paid` is terminal and MUST stick — asking again
 * on a paid order is exactly what the success safeguards prevent. `unknown` is terminal on purpose:
 * silence is not evidence of a transient fault. `unreachable` is NOT here — there the client knows the
 * request never completed, so the order stays open.
 */
const DROP_SETTLED_REASONS = new Set<string>([
  'released', 'already-released', 'no-hold', 'not-new-app',
  'refuse:backend-paid', 'refuse:not-an-outstanding-hold', 'unknown', 'terminated-no-hold',
]);

/** A drop answer is "settled" (stop asking) when a hold was released OR the reason is terminal. */
export function dropIsSettled(r: Pick<DropResult, 'released' | 'reason'>): boolean {
  return r.released || DROP_SETTLED_REASONS.has(r.reason);
}

/**
 * Per-session client idempotency for the drop call — the endpoint has NO server guard, so the client
 * guarantees at-most-once-per-order-while-unsettled, plus a concurrency latch. Mirrors the New App's
 * `dropSettled` / `dropInFlight` refs. Pure and unit-testable (no React, no DOM).
 */
export interface DropGuard {
  /** True iff a drop may be sent for this order right now (not settled, not already in flight). */
  shouldFire(orderId: string): boolean;
  /** Mark a drop in flight (call immediately before sending). */
  begin(orderId: string): void;
  /** Record the answer: a settled result retires the order; a transient one leaves it askable again. */
  settle(orderId: string, r: Pick<DropResult, 'released' | 'reason'>): void;
  /** Release the concurrency latch (call in `finally`). */
  end(orderId: string): void;
}

export function makeDropGuard(): DropGuard {
  const settled = new Set<string>();
  const inFlight = new Set<string>();
  return {
    shouldFire: (id) => !settled.has(id) && !inFlight.has(id),
    begin: (id) => { inFlight.add(id); },
    settle: (id, r) => { if (dropIsSettled(r)) settled.add(id); },
    end: (id) => { inFlight.delete(id); },
  };
}

/** The unreachable default — a dropped attempt must never throw into the UI. NOT released, NOT terminal. */
const DROP_UNREACHABLE: DropResult = { released: false, reason: 'unreachable', terminal: false, terminalReason: '' };

/**
 * POST the BFF `/api/checkout/dropped` boundary (which gates ownership and forwards the authed shared
 * `api-dropped-cashfree-transactions`). Never throws — any failure resolves to {@link DROP_UNREACHABLE},
 * so the caller treats it as "not confirmed" and leaves the order open. V2 sends RECONCILE by default.
 */
export async function postDropped(
  orderId: string,
  status: DropStatus = 'RECONCILE',
  fetchImpl: typeof fetch = fetch,
): Promise<DropResult> {
  try {
    const r = await fetchImpl('/api/checkout/dropped', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: orderId, status }),
      cache: 'no-store',
    });
    const json = (await r.json()) as { ok?: boolean; data?: Partial<DropResult> };
    if (!r.ok || json?.ok !== true || !json.data) return DROP_UNREACHABLE;
    const d = json.data;
    return {
      released: d.released === true,
      reason: typeof d.reason === 'string' && d.reason ? d.reason : 'unknown',
      terminal: d.terminal === true,
      terminalReason: (d.terminalReason === 'dropped' || d.terminalReason === 'declined' || d.terminalReason === 'reversed') ? d.terminalReason : '',
    };
  } catch {
    return DROP_UNREACHABLE;
  }
}

/** Read the backend status once for an order and classify it. Never throws — a failure → `UNKNOWN`. */
export async function fetchOrderOutcome(orderId: string, fetchImpl: typeof fetch = fetch): Promise<OrderOutcome> {
  try {
    const r = await fetchImpl(`/api/payment/status?order_id=${encodeURIComponent(orderId)}`, { cache: 'no-store' });
    const json = (await r.json()) as PaymentStatusResp;
    return classifyOrderOutcome(json);
  } catch {
    return 'UNKNOWN';
  }
}

export interface PollOptions {
  windowMs?: number;
  intervalMs?: number;
  /** Injectable single-read for tests; defaults to {@link fetchOrderOutcome}. */
  readOnce?: (orderId: string) => Promise<OrderOutcome>;
  /** Injectable delay for tests; defaults to setTimeout. Resolves early if aborted. */
  sleep?: (ms: number) => Promise<void>;
  /** Clock, injectable for tests. */
  now?: () => number;
  /** Abort further polling (e.g. component unmount or focus-driven recheck taking over). */
  signal?: AbortSignal;
  /** Called after every read, so the UI can reflect the latest interim status while polling. */
  onTick?: (outcome: OrderOutcome) => void;
}

const defaultSleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal?.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
  });

/**
 * Poll the backend status until the order resolves (PAID/TERMINATED/EXPIRED) or the UI window elapses.
 * Returns the final outcome; if the window elapses while still ACTIVE/UNKNOWN, returns that last
 * interim outcome (the order is untouched — the caller shows "processing"). Reads immediately, then
 * every `intervalMs`. Safe against unmount/abort. NEVER terminates or mutates the order.
 */
export async function pollOrderOutcome(orderId: string, opts: PollOptions = {}): Promise<OrderOutcome> {
  const windowMs = opts.windowMs ?? VERIFY_WINDOW_MS;
  const intervalMs = opts.intervalMs ?? VERIFY_INTERVAL_MS;
  const readOnce = opts.readOnce ?? ((id: string) => fetchOrderOutcome(id));
  const now = opts.now ?? (() => Date.now());
  const sleep = opts.sleep ?? ((ms: number) => defaultSleep(ms, opts.signal));
  const deadline = now() + windowMs;

  let last: OrderOutcome = 'UNKNOWN';
  // Always read at least once, even if the window is ~0.
  for (;;) {
    if (opts.signal?.aborted) return last;
    last = await readOnce(orderId);
    opts.onTick?.(last);
    if (isResolved(last)) return last;
    if (opts.signal?.aborted || now() >= deadline) return last;
    await sleep(intervalMs);
    if (opts.signal?.aborted || now() >= deadline) {
      // One final read on the way out, so a status that flipped during the last interval is caught.
      if (opts.signal?.aborted) return last;
      last = await readOnce(orderId);
      opts.onTick?.(last);
      return last;
    }
  }
}
