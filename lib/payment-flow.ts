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

export const VERIFY_WINDOW_MS = 15_000; // UI window only — never a payment timeout (New App UI_DEADLINE_MS)
export const VERIFY_INTERVAL_MS = 2_000; // legacy flat interval (still used by the wallet top-up poll)

/**
 * The New App's actual verification cadence — features/checkout/CheckoutContext.tsx
 * `VERIFY_DELAYS = [3000, 5000, 8000]`: an immediate read, then reads after 3s, 8s and 16s of elapsed
 * time, each capped by the hard 15s wall-clock deadline above. These are the INTER-poll gaps, not the
 * sum; the window (not the gap sum) owns expiry. Four reads at most — gentler than a flat 2s interval,
 * and ported verbatim rather than "shortening the window" (the explicit brief instruction).
 */
export const VERIFY_DELAYS: readonly number[] = [3000, 5000, 8000];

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
 * AKT-NOTERMACTIVE (B1, 2026-12-24): may a CLOSE / Back / tab-return reconcile this order? ONLY when the
 * gateway itself proved it non-payable (EXPIRED).
 *
 * WHY this is NOT `shouldReconcile`. Against the DEPLOYED shared backend, `dropcashfreetransaction` →
 * `akt_app_wallet_terminate_and_release` calls `akt_app_wallet_terminate_call($order_id)` UNCONDITIONALLY
 * (the payability check gates only the wallet RELEASE, never the gateway TERMINATE). So sending RECONCILE
 * on a close/return TERMINATES the gateway order. `shouldReconcile` (= `!isResolved`) is true for ACTIVE and
 * UNKNOWN — reconciling on those terminated a STILL-PAYABLE, resumable order ("Order closed"), the B1 defect.
 * A modal close / Back / UPI-app round-trip must never terminate a still-payable order (owner B1):
 *   - ACTIVE  → still payable → stays resumable (Continue payment); a genuinely abandoned one is released by
 *               the server-side sweeper, not a client terminate.
 *   - UNKNOWN → status unreadable → treated as possibly-payable, so never terminated on a close/return.
 *   - EXPIRED → gateway already non-payable → reconcile IS allowed: the terminate side-effect is harmless and
 *               the backend's independent re-read must release any wallet HOLD still on it (AKT-EXPNOTTERM).
 *   - PAID / TERMINATED → final, need nothing.
 * `shouldReconcile` is retained for any pure "is this attempt still unresolved?" query; it must NOT gate a
 * close/return reconcile.
 */
export function reconcileOnClose(outcome: OrderOutcome): boolean {
  return outcome === 'EXPIRED';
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

/* ------------------------------------------------- AKT-LATEPAID — the late-payment re-read (D1) */

/**
 * The New App's `LATE_PAID_DEDUPE_MS` (features/checkout/CheckoutContext.tsx): the minimum gap between
 * two late-payment reads about the SAME order, so walking between checkout sub-screens or a quick
 * app-switch asks the backend at most once.
 */
export const LATE_PAID_DEDUPE_MS = 10_000;

/**
 * Per-session client guard for the LATE-PAYMENT re-read (AKT-LATEPAID). An EXPIRED order is NOT
 * permanently dead — Cashfree honours a pre-expiry attempt that completes within its TTL (up to ~24h),
 * flipping EXPIRED → PAID — so while the customer rests on the EXPIRED screen the app keeps asking the
 * backend, but ONLY to UPGRADE to PAID, never to re-open or downgrade the order. This guard is the
 * at-most-once-per-10s + single-flight latch, mirroring the New App's `latePaidAsked` /
 * `LATE_PAID_DEDUPE_MS` / `latePaidBusy`. Pure and unit-testable (no React, no DOM).
 */
export interface LatePaidGuard {
  /** True iff a late-paid read may be sent for this order right now (not in flight, outside the dedupe window). */
  shouldAsk(orderId: string, now: number): boolean;
  /** Mark a read in flight and record the ask time (call immediately before sending). */
  begin(orderId: string, now: number): void;
  /** Release the concurrency latch (call in `finally`). The dedupe record persists. */
  end(): void;
}

export function makeLatePaidGuard(): LatePaidGuard {
  let busy = false;
  let asked: { orderId: string; at: number } | null = null;
  return {
    shouldAsk: (id, now) => !busy && !(asked !== null && asked.orderId === id && now - asked.at < LATE_PAID_DEDUPE_MS),
    begin: (id, now) => { busy = true; asked = { orderId: id, at: now }; },
    end: () => { busy = false; },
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

/**
 * AKT-PAIDFRESH / AKT-ONESCREEN — release a SETTLED order's checkout identity (POST
 * /api/checkout/start-fresh) so the next checkout is a fresh order instead of resuming the paid one.
 * Checkout now calls this on EVERY entry (New App parity: clear identity on PAID), so a return after
 * paying lands on a clean checkout, never a pending-order screen. The BFF clears only a confirmed-paid
 * order (owner-scoped re-read); an unpaid order is a server-side no-op. Never throws — a failure resolves
 * to {cleared:false} and entry proceeds as if there were no paid order (the prior, safe behaviour).
 */
export async function postStartFresh(fetchImpl: typeof fetch = fetch): Promise<{ cleared: boolean }> {
  try {
    const r = await fetchImpl('/api/checkout/start-fresh', { method: 'POST', cache: 'no-store' });
    const json = (await r.json()) as { ok?: boolean; data?: { cleared?: boolean } };
    if (!r.ok || json?.ok !== true) return { cleared: false };
    return { cleared: json.data?.cleared === true };
  } catch {
    return { cleared: false };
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
  /** New-App inter-poll gaps (defaults to {@link VERIFY_DELAYS}). Overrides `intervalMs` when set. */
  delays?: readonly number[];
  /** Legacy flat interval — when set (and `delays` is not), repeated to fill the window. */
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
  /**
   * Called right before each scheduled wait, with the ACTUAL gap (ms) until the next read — derived from
   * the real poll schedule (the clamped {@link VERIFY_DELAYS} gap), so the UI can show a truthful
   * "next check in N seconds" countdown instead of a made-up duration. Presentational only: it never
   * changes the schedule, the reads, or the verdict.
   */
  onSchedule?: (waitMs: number) => void;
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
 * interim outcome (the order is untouched — the caller shows "processing").
 *
 * New-App parity (features/checkout/CheckoutContext.tsx bounded poller): an immediate read, then a read
 * after each gap in {@link VERIFY_DELAYS} ([3000, 5000, 8000]), every gap clamped so it never schedules
 * past the hard {@link VERIFY_WINDOW_MS} deadline (the window, not the gap sum, owns expiry). The
 * schedule is bounded (≤4 reads) — the poller simply stops once the gaps are spent, exactly as the New
 * App's `verifyTick >= VERIFY_DELAYS.length` guard does. Safe against unmount/abort. NEVER terminates or
 * mutates the order. `intervalMs` (legacy) is honoured when `delays` is not given, repeated to fill the
 * window, so the wallet top-up poll keeps its flat cadence.
 */
export async function pollOrderOutcome(orderId: string, opts: PollOptions = {}): Promise<OrderOutcome> {
  const windowMs = opts.windowMs ?? VERIFY_WINDOW_MS;
  const readOnce = opts.readOnce ?? ((id: string) => fetchOrderOutcome(id));
  const now = opts.now ?? (() => Date.now());
  const sleep = opts.sleep ?? ((ms: number) => defaultSleep(ms, opts.signal));
  const deadline = now() + windowMs;
  // Resolve the gap schedule: explicit `delays`, else a flat `intervalMs` repeated to span the window,
  // else the New App's VERIFY_DELAYS. A flat interval needs ceil(window/interval) gaps to cover it.
  const delays: readonly number[] = opts.delays
    ?? (opts.intervalMs ? Array<number>(Math.max(1, Math.ceil(windowMs / opts.intervalMs))).fill(opts.intervalMs) : VERIFY_DELAYS);

  if (opts.signal?.aborted) return 'UNKNOWN';
  // Immediate read (the New App's initial check), then one read after each scheduled gap.
  let last = await readOnce(orderId);
  opts.onTick?.(last);
  if (isResolved(last)) return last;

  for (const gap of delays) {
    if (opts.signal?.aborted) return last;
    const remaining = deadline - now();
    if (remaining <= 0) return last; // never schedule past the hard deadline
    const waitMs = Math.min(gap, remaining);
    opts.onSchedule?.(waitMs); // report the real upcoming gap so the UI countdown is truthful (presentational)
    await sleep(waitMs);
    if (opts.signal?.aborted) return last;
    last = await readOnce(orderId);
    opts.onTick?.(last);
    if (isResolved(last)) return last;
  }
  return last; // schedule spent, still unresolved → caller shows "processing" on a live, resumable order
}
