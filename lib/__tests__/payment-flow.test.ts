import { describe, expect, it, vi } from 'vitest';
import { classifyOrderOutcome, isResolved, pollOrderOutcome, type OrderOutcome } from '../payment-flow';
import type { PaymentStatusResp } from '../analytics';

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
});
