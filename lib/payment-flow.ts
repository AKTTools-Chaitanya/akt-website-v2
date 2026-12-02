'use client';

import type { PaymentStatusResp } from './analytics';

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
