import { describe, expect, it, vi } from 'vitest';
import { classifyOrderOutcome, isResolved, pollOrderOutcome, shouldReconcile, shouldClearCart, isAwaitingLatePaid, watchForLatePaid, LATE_PAID_BACKOFF_MS, LATE_PAID_WATCH_MS, dropIsSettled, makeDropGuard, makeLatePaidGuard, LATE_PAID_DEDUPE_MS, postDropped, VERIFY_DELAYS, VERIFY_WINDOW_MS, type OrderOutcome, type PaymentPhase } from '../payment-flow';
import type { PaymentStatusResp } from '../analytics';
import type { DropResult } from '../checkout-api';

const resp = (data: NonNullable<PaymentStatusResp['data']> | null, ok = true): PaymentStatusResp => ({ ok, ...(data ? { data } : {}) });

describe('classifyOrderOutcome — the backend is the sole authority', () => {
  it('PAID when the status route sets paid:true', () => expect(classifyOrderOutcome(resp({ paid: true }))).toBe('PAID'));
  it('PAID when order_status is PAID', () => expect(classifyOrderOutcome(resp({ order_status: 'PAID' }))).toBe('PAID'));

  it('ACTIVE / TERMINATED / EXPIRED pass through as the backend reports them', () => {
    expect(classifyOrderOutcome(resp({ order_status: 'ACTIVE' }))).toBe('ACTIVE');
    expect(classifyOrderOutcome(resp({ order_status: 'TERMINATED' }))).toBe('TERMINATED');
    expect(classifyOrderOutcome(resp({ order_status: 'EXPIRED' }))).toBe('EXPIRED');
  });

  it('an unreadable (ok:false) / absent / primitive status is UNKNOWN — never a failure', () => {
    expect(classifyOrderOutcome(resp(null, false))).toBe('UNKNOWN');
    expect(classifyOrderOutcome(null)).toBe('UNKNOWN');
    expect(classifyOrderOutcome(undefined)).toBe('UNKNOWN');
    expect(classifyOrderOutcome(resp({}))).toBe('UNKNOWN');
  });

  it('a FAILED / USER_DROPPED-looking status maps to UNKNOWN (resumable), not a client failure verdict', () => {
    expect(classifyOrderOutcome(resp({ order_status: 'FAILED' }))).toBe('UNKNOWN');
    expect(classifyOrderOutcome(resp({ order_status: 'USER_DROPPED' }))).toBe('UNKNOWN');
  });
});

describe('isResolved', () => {
  it('PAID and the two terminals are final; ACTIVE/UNKNOWN are not', () => {
    expect(isResolved('PAID')).toBe(true);
    expect(isResolved('TERMINATED')).toBe(true);
    expect(isResolved('EXPIRED')).toBe(true);
    expect(isResolved('ACTIVE')).toBe(false);
    expect(isResolved('UNKNOWN')).toBe(false);
  });
});

describe('shouldClearCart — AKT-CARTCLEAR: empty the cart ONLY on backend-confirmed PAID', () => {
  it('clears exactly when the result phase reports PAID', () => {
    expect(shouldClearCart('result', 'PAID')).toBe(true);
  });

  it('never clears for a non-PAID outcome — resumable or settled-elsewhere baskets are preserved', () => {
    for (const o of ['ACTIVE', 'UNKNOWN', 'EXPIRED', 'TERMINATED', null, undefined] as (OrderOutcome | null | undefined)[]) {
      expect(shouldClearCart('result', o)).toBe(false);
    }
  });

  it('never clears before the backend has spoken (launching/verifying/session_missing), even at PAID', () => {
    for (const p of ['launching', 'verifying', 'session_missing'] as PaymentPhase[]) {
      expect(shouldClearCart(p, 'PAID')).toBe(false);
    }
  });
});

/** A fake clock whose sleep advances time — lets the window elapse deterministically, no real waiting. */
function fakeClock() {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => { t += ms; } };
}

describe('pollOrderOutcome — 15s UI window; never terminates or mutates the order', () => {
  it('returns PAID on the first read and stops', async () => {
    const readOnce = vi.fn(async () => 'PAID' as OrderOutcome);
    const c = fakeClock();
    expect(await pollOrderOutcome('o1', { readOnce, now: c.now, sleep: c.sleep })).toBe('PAID');
    expect(readOnce).toHaveBeenCalledTimes(1);
  });

  it('keeps polling through ACTIVE until the backend flips to PAID (late confirmation honoured)', async () => {
    const seq: OrderOutcome[] = ['ACTIVE', 'ACTIVE', 'PAID'];
    let i = 0;
    const readOnce = vi.fn(async () => seq[i++] ?? 'ACTIVE');
    const c = fakeClock();
    expect(await pollOrderOutcome('o1', { readOnce, now: c.now, sleep: c.sleep })).toBe('PAID');
    expect(readOnce).toHaveBeenCalledTimes(3);
  });

  it('when the window elapses still ACTIVE, returns ACTIVE (processing) — never PAID, never terminated', async () => {
    const readOnce = vi.fn(async () => 'ACTIVE' as OrderOutcome);
    const c = fakeClock();
    const out = await pollOrderOutcome('o1', { readOnce, now: c.now, sleep: c.sleep, windowMs: 6000, intervalMs: 2000 });
    expect(out).toBe('ACTIVE');
    expect(readOnce.mock.calls.length).toBeGreaterThan(1);
    expect(readOnce.mock.calls.length).toBeLessThan(10); // bounded — no runaway polling
  });

  it('returns a terminal outcome immediately', async () => {
    const readOnce = vi.fn(async () => 'EXPIRED' as OrderOutcome);
    const c = fakeClock();
    expect(await pollOrderOutcome('o1', { readOnce, now: c.now, sleep: c.sleep })).toBe('EXPIRED');
  });

  it('does nothing when already aborted (no reads)', async () => {
    const readOnce = vi.fn(async () => 'ACTIVE' as OrderOutcome);
    const ac = new AbortController();
    ac.abort();
    expect(await pollOrderOutcome('o1', { readOnce, signal: ac.signal })).toBe('UNKNOWN');
    expect(readOnce).not.toHaveBeenCalled();
  });

  it('reports each interim status via onTick without changing the final outcome', async () => {
    const seq: OrderOutcome[] = ['UNKNOWN', 'ACTIVE', 'PAID'];
    let i = 0;
    const readOnce = vi.fn(async () => seq[i++] ?? 'ACTIVE');
    const ticks: OrderOutcome[] = [];
    const c = fakeClock();
    const out = await pollOrderOutcome('o1', { readOnce, now: c.now, sleep: c.sleep, onTick: (o) => ticks.push(o) });
    expect(out).toBe('PAID');
    expect(ticks).toEqual(['UNKNOWN', 'ACTIVE', 'PAID']);
  });

  // New-App parity (boundedVerification.test.tsx "pins the schedule itself"). These pin the ACTUAL
  // ported cadence so "just shorten the 15s window" or a drift back to a flat interval fails here.
  it('pins the New-App schedule: immediate read then gaps [3000,5000,8000], hard-capped at 15s', () => {
    expect([...VERIFY_DELAYS]).toEqual([3000, 5000, 8000]);
    expect(VERIFY_WINDOW_MS).toBe(15_000);
    // the gap sum (16s) exceeds the window on purpose — the window, not the sum, owns expiry
    expect(VERIFY_DELAYS.reduce((a, b) => a + b, 0)).toBeGreaterThan(VERIFY_WINDOW_MS);
  });
  it('reads at the scheduled offsets (0, 3s, 8s) and resolves on the third read', async () => {
    const at: number[] = [];
    const seq: OrderOutcome[] = ['ACTIVE', 'ACTIVE', 'PAID'];
    let i = 0;
    const c = fakeClock();
    const readOnce = vi.fn(async () => { at.push(c.now()); return seq[i++] ?? 'ACTIVE'; });
    const out = await pollOrderOutcome('o1', { readOnce, now: c.now, sleep: c.sleep });
    expect(out).toBe('PAID');
    expect(at).toEqual([0, 3000, 8000]); // immediate, +3000, +5000
    expect(readOnce).toHaveBeenCalledTimes(3);
  });
  it('is bounded to at most 4 reads (1 + the three gaps) and never past the 15s deadline', async () => {
    const at: number[] = [];
    const c = fakeClock();
    const readOnce = vi.fn(async () => { at.push(c.now()); return 'ACTIVE' as OrderOutcome; });
    const out = await pollOrderOutcome('o1', { readOnce, now: c.now, sleep: c.sleep });
    expect(out).toBe('ACTIVE'); // unresolved → processing on a live order
    expect(readOnce).toHaveBeenCalledTimes(4);
    expect(at).toEqual([0, 3000, 8000, 15000]); // the last gap (8000) is clamped to the 15s deadline
    expect(Math.max(...at)).toBeLessThanOrEqual(VERIFY_WINDOW_MS);
  });
});

/* --------------------------------------------------- D1: dropped-transaction orchestration (parity) */

const drop = (p: Partial<DropResult> = {}): DropResult => ({ released: false, reason: 'unknown', terminal: false, terminalReason: '', ...p });

describe('shouldReconcile — only an UNRESOLVED attempt may be reconciled', () => {
  it('does NOT reconcile a resolved order (PAID / TERMINATED / EXPIRED)', () => {
    expect(shouldReconcile('PAID')).toBe(false);
    expect(shouldReconcile('TERMINATED')).toBe(false);
    expect(shouldReconcile('EXPIRED')).toBe(false);
  });
  it('reconciles an ACTIVE or UNKNOWN attempt (sheet closed / window elapsed)', () => {
    expect(shouldReconcile('ACTIVE')).toBe(true);
    expect(shouldReconcile('UNKNOWN')).toBe(true);
  });
});

describe('dropIsSettled — terminal-reason allowlist (never ask a settled order again)', () => {
  it('a confirmed wallet release is settled', () => expect(dropIsSettled(drop({ released: true, reason: 'released' }))).toBe(true));
  it('terminal reasons retire the order', () => {
    for (const reason of ['released', 'already-released', 'no-hold', 'not-new-app', 'refuse:backend-paid', 'refuse:not-an-outstanding-hold', 'unknown', 'terminated-no-hold'])
      expect(dropIsSettled(drop({ reason }))).toBe(true);
  });
  it('transient reasons leave the order askable again (PENDING / mid-decision / unreachable)', () => {
    for (const reason of ['webhook-busy', 'lock-busy', 'db-error', 'refuse:pre-state-pending', 'unreachable'])
      expect(dropIsSettled(drop({ reason }))).toBe(false);
  });
  it('refuse:backend-paid STICKS — a late success is never re-asked', () => expect(dropIsSettled(drop({ reason: 'refuse:backend-paid' }))).toBe(true));
});

describe('makeDropGuard — client idempotency (the endpoint has no server guard)', () => {
  it('fires once, then blocks while in flight, then blocks forever once settled', () => {
    const g = makeDropGuard();
    expect(g.shouldFire('o1')).toBe(true);
    g.begin('o1');
    expect(g.shouldFire('o1')).toBe(false);          // concurrency latch
    g.settle('o1', drop({ released: true, reason: 'released' }));
    g.end('o1');
    expect(g.shouldFire('o1')).toBe(false);           // settled — never again
  });

  it('a TRANSIENT answer leaves the order askable again (retry a still-pending hold)', () => {
    const g = makeDropGuard();
    g.begin('o1'); g.settle('o1', drop({ reason: 'webhook-busy' })); g.end('o1');
    expect(g.shouldFire('o1')).toBe(true);            // not settled → may retry
  });

  it('tracks orders independently', () => {
    const g = makeDropGuard();
    g.begin('o1'); g.settle('o1', drop({ reason: 'released', released: true })); g.end('o1');
    expect(g.shouldFire('o1')).toBe(false);
    expect(g.shouldFire('o2')).toBe(true);
  });
});

describe('postDropped — BFF boundary, never throws', () => {
  const okJson = (data: unknown) => ({ ok: true, json: async () => ({ ok: true, data }) }) as Response;

  it('sends {order_id, status:RECONCILE} to /api/checkout/dropped and maps the result', async () => {
    const seen: Array<{ url: string; body: unknown }> = [];
    const f = (async (url: string, init: RequestInit) => { seen.push({ url, body: JSON.parse(String(init.body)) }); return okJson({ released: true, reason: 'released', terminal: true, terminalReason: 'dropped' }); }) as typeof fetch;
    const r = await postDropped('o1', 'RECONCILE', f);
    expect(seen[0].url).toBe('/api/checkout/dropped');
    expect(seen[0].body).toEqual({ order_id: 'o1', status: 'RECONCILE' });
    expect(r).toEqual({ released: true, reason: 'released', terminal: true, terminalReason: 'dropped' });
  });

  it('defaults status to RECONCILE (V2 asserts nothing)', async () => {
    let sentStatus = '';
    const f = (async (_u: string, init: RequestInit) => { sentStatus = JSON.parse(String(init.body)).status; return okJson({ released: false, reason: 'webhook-busy', terminal: false }); }) as typeof fetch;
    await postDropped('o1', undefined, f);
    expect(sentStatus).toBe('RECONCILE');
  });

  it('an ok:false / error body → the unreachable default (order left open)', async () => {
    const f = (async () => ({ ok: false, json: async () => ({ ok: false }) }) as Response) as typeof fetch;
    expect(await postDropped('o1', 'RECONCILE', f)).toEqual({ released: false, reason: 'unreachable', terminal: false, terminalReason: '' });
  });

  it('a thrown fetch → the unreachable default — never throws into the UI', async () => {
    const f = (async () => { throw new Error('offline'); }) as typeof fetch;
    expect(await postDropped('o1', 'RECONCILE', f)).toEqual({ released: false, reason: 'unreachable', terminal: false, terminalReason: '' });
  });
});

/**
 * The five lifecycle scenarios the backend-authoritative drop flow must honour, exercised end-to-end
 * through the pure orchestration pieces (shouldReconcile → guard → dropIsSettled). No order lifecycle
 * is mutated here; the backend remains the sole authority — these assert the CLIENT's decisions only.
 */
describe('D1 lifecycle scenarios', () => {
  it('SUCCESS: a PAID attempt never fires a drop', () => {
    const g = makeDropGuard();
    expect(shouldReconcile('PAID')).toBe(false); // → resolveDropped is never reached
    expect(g.shouldFire('o1')).toBe(true);       // and the guard was never spent
  });

  it('FAILURE: an unresolved attempt the backend reconciles to terminal → settled, screen reflects it', () => {
    const g = makeDropGuard();
    expect(shouldReconcile('UNKNOWN')).toBe(true);
    g.begin('o1');
    const r = drop({ terminal: true, terminalReason: 'declined', reason: 'released', released: true });
    g.settle('o1', r); g.end('o1');
    expect(r.terminal).toBe(true);               // the re-read will show TERMINATED/EXPIRED
    expect(g.shouldFire('o1')).toBe(false);      // never re-asked
  });

  it('DROPPED: user closed the sheet → hold released → settled (wallet refresh is triggered on released)', () => {
    const g = makeDropGuard();
    expect(shouldReconcile('ACTIVE')).toBe(true);
    g.begin('o1');
    const r = drop({ released: true, reason: 'released' });
    g.settle('o1', r); g.end('o1');
    expect(r.released).toBe(true);               // → loadSummary() in resolveDropped
    expect(dropIsSettled(r)).toBe(true);
  });

  it('PENDING: a still-settleable attempt is answered transient → NOT settled, order stays resumable', () => {
    const g = makeDropGuard();
    g.begin('o1');
    const r = drop({ reason: 'refuse:pre-state-pending' }); // gateway not terminal yet
    g.settle('o1', r); g.end('o1');
    expect(r.released).toBe(false);
    expect(r.terminal).toBe(false);              // nothing terminated — "Continue payment" stays
    expect(g.shouldFire('o1')).toBe(true);       // may reconcile again later
  });

  it('LATE SUCCESS: a paid order answers refuse:backend-paid → never released, and is retired', () => {
    const g = makeDropGuard();
    g.begin('o1');
    const r = drop({ reason: 'refuse:backend-paid' });
    g.settle('o1', r); g.end('o1');
    expect(r.released).toBe(false);              // money never touched on a paid order
    expect(g.shouldFire('o1')).toBe(false);      // the success safeguard: never asked again
  });
});

describe('makeLatePaidGuard — AKT-LATEPAID: ask about a resting EXPIRED order, at most once / 10s, single-flight', () => {
  it('asks the first time, then is deduped within the 10s window for the SAME order', () => {
    const g = makeLatePaidGuard();
    const t0 = 1_000_000;
    expect(g.shouldAsk('o1', t0)).toBe(true);
    g.begin('o1', t0); g.end();
    expect(g.shouldAsk('o1', t0 + 1)).toBe(false);                       // just asked
    expect(g.shouldAsk('o1', t0 + LATE_PAID_DEDUPE_MS - 1)).toBe(false); // still inside the window
    expect(g.shouldAsk('o1', t0 + LATE_PAID_DEDUPE_MS)).toBe(true);      // window elapsed → may ask again
  });

  it('single-flight: never asks again while a read is in flight (begin without end)', () => {
    const g = makeLatePaidGuard();
    const t0 = 1_000_000;
    g.begin('o1', t0); // in flight, no end() yet
    expect(g.shouldAsk('o1', t0 + 1)).toBe(false);
    expect(g.shouldAsk('o2', t0 + 1)).toBe(false); // busy latch blocks every order, not just o1
    g.end();
    expect(g.shouldAsk('o2', t0 + 1)).toBe(true);  // a different order is outside o1's dedupe window
  });

  it('the dedupe is per-order: a different order may be asked immediately', () => {
    const g = makeLatePaidGuard();
    const t0 = 1_000_000;
    g.begin('o1', t0); g.end();
    expect(g.shouldAsk('o1', t0 + 1)).toBe(false);
    expect(g.shouldAsk('o2', t0 + 1)).toBe(true); // a newer outstanding order is not gated by o1's ask
  });
});

describe('isAwaitingLatePaid — AKT-LATEPAID (F-3): which result screens keep watching for a late PAID', () => {
  it('watches a non-final result: processing (ACTIVE/UNKNOWN) and EXPIRED', () => {
    expect(isAwaitingLatePaid('result', 'ACTIVE')).toBe(true);
    expect(isAwaitingLatePaid('result', 'UNKNOWN')).toBe(true);
    expect(isAwaitingLatePaid('result', 'EXPIRED')).toBe(true);
  });

  it('never watches a final result: PAID (already success) or TERMINATED (a real dead end)', () => {
    expect(isAwaitingLatePaid('result', 'PAID')).toBe(false);
    expect(isAwaitingLatePaid('result', 'TERMINATED')).toBe(false);
  });

  it('never watches before the backend has spoken (non-result phases), nor a null/undefined outcome', () => {
    for (const p of ['launching', 'verifying', 'session_missing'] as PaymentPhase[]) {
      expect(isAwaitingLatePaid(p, 'ACTIVE')).toBe(false);
      expect(isAwaitingLatePaid(p, 'PAID')).toBe(false);
    }
    expect(isAwaitingLatePaid('result', null)).toBe(false);
    expect(isAwaitingLatePaid('result', undefined)).toBe(false);
  });
});

describe('watchForLatePaid — AKT-LATEPAID (F-3): background, upgrade-only, bounded', () => {
  it('(1) PAID within the window → resolves true on the immediate read, polling the given order', async () => {
    const c = fakeClock();
    const readOnce = vi.fn(async () => 'PAID' as OrderOutcome);
    expect(await watchForLatePaid('o1', { readOnce, now: c.now, sleep: c.sleep })).toBe(true);
    expect(readOnce).toHaveBeenCalledTimes(1);
    expect(readOnce).toHaveBeenCalledWith('o1'); // the correct order is polled, never another
  });

  it('(2/5) PAID AFTER several ACTIVE reads (late success past the verify window) → resolves true', async () => {
    const c = fakeClock();
    const seq: OrderOutcome[] = ['ACTIVE', 'ACTIVE', 'ACTIVE', 'PAID'];
    let i = 0;
    const readOnce = vi.fn(async () => seq[i++] ?? 'ACTIVE');
    expect(await watchForLatePaid('o1', { readOnce, now: c.now, sleep: c.sleep })).toBe(true);
    expect(readOnce).toHaveBeenCalledTimes(4);
  });

  it('(3) stays ACTIVE for the whole schedule → resolves false (screen rests on processing), bounded reads', async () => {
    const c = fakeClock();
    const readOnce = vi.fn(async () => 'ACTIVE' as OrderOutcome);
    expect(await watchForLatePaid('o1', { readOnce, now: c.now, sleep: c.sleep })).toBe(false);
    // 1 immediate read + one per backoff gap — never a runaway loop
    expect(readOnce).toHaveBeenCalledTimes(1 + LATE_PAID_BACKOFF_MS.length);
  });

  it('keeps watching through EXPIRED (unlike pollOrderOutcome, EXPIRED is not a stop) and still promotes a late PAID', async () => {
    const c = fakeClock();
    const seq: OrderOutcome[] = ['EXPIRED', 'EXPIRED', 'PAID'];
    let i = 0;
    const readOnce = vi.fn(async () => seq[i++] ?? 'EXPIRED');
    expect(await watchForLatePaid('o1', { readOnce, now: c.now, sleep: c.sleep })).toBe(true);
    expect(readOnce).toHaveBeenCalledTimes(3);
  });

  it('a non-PAID terminal never promotes: all-EXPIRED resolves false (never a false success)', async () => {
    const c = fakeClock();
    const readOnce = vi.fn(async () => 'EXPIRED' as OrderOutcome);
    expect(await watchForLatePaid('o1', { readOnce, now: c.now, sleep: c.sleep })).toBe(false);
  });

  it('aborts promptly: an already-aborted signal does no reads and resolves false', async () => {
    const ac = new AbortController(); ac.abort();
    const readOnce = vi.fn(async () => 'PAID' as OrderOutcome);
    expect(await watchForLatePaid('o1', { readOnce, signal: ac.signal })).toBe(false);
    expect(readOnce).not.toHaveBeenCalled();
  });

  it('respects the hard window cap: stops once the deadline is reached, never scheduling past it', async () => {
    const c = fakeClock();
    const readOnce = vi.fn(async () => 'ACTIVE' as OrderOutcome);
    // window 5s, gaps that would overshoot: immediate(t=0) + sleep3000(t=3000) + sleep2000-clamped(t=5000), then remaining<=0
    const out = await watchForLatePaid('o1', { readOnce, now: c.now, sleep: c.sleep, windowMs: 5000, delays: [3000, 5000, 8000] });
    expect(out).toBe(false);
    expect(c.now()).toBeLessThanOrEqual(5000);
    expect(readOnce).toHaveBeenCalledTimes(3); // immediate + 2 within the window; the 3rd gap is past the deadline
  });

  it('calls onTick for every read so the UI can reflect the interim status', async () => {
    const c = fakeClock();
    const seq: OrderOutcome[] = ['ACTIVE', 'UNKNOWN', 'PAID'];
    let i = 0;
    const readOnce = vi.fn(async () => seq[i++] ?? 'ACTIVE');
    const ticks: OrderOutcome[] = [];
    await watchForLatePaid('o1', { readOnce, now: c.now, sleep: c.sleep, onTick: (o) => ticks.push(o) });
    expect(ticks).toEqual(['ACTIVE', 'UNKNOWN', 'PAID']);
  });
});
