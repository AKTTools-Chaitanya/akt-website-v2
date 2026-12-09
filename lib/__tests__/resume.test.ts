import { describe, expect, it } from 'vitest';
import { resumeEligibility, type ResumeInput } from '../resume';

/**
 * Ported verbatim-in-spirit from the New App source of truth: `src/api/__tests__/resumeEligibility.test.ts`
 * (AKT-RESUME-ELIG 2026-10-22). Every original assertion and edge case is preserved; the input factory is
 * narrowed from the New App `OrderDetail` to V2's `ResumeInput` (the resume-relevant fields only), since
 * the gate reads nothing else.
 *
 * The invariant that matters more than any single case: nothing we cannot positively establish may ever
 * come back `ok: true`.
 */
const NOW = Date.parse('2026-10-22T10:00:00.000Z');
const future = new Date(NOW + 60 * 60 * 1000).toISOString();
const past = new Date(NOW - 60 * 1000).toISOString();

const order = (over: Partial<ResumeInput> = {}): ResumeInput => ({
  lane: 'unpaid',
  resumeSessionId: 'sess_1',
  resumeExpiresAt: future,
  resumeBlockedReason: null,
  ...over,
});

describe('resumeEligibility (ported from New App resumeEligibility.test.ts)', () => {
  it('allows an unpaid, unblocked, unexpired order and hands back the server session', () => {
    expect(resumeEligibility(order(), NOW)).toEqual({ ok: true, sessionId: 'sess_1' });
  });

  it('allows an order with no expiry at all — absent is not expired', () => {
    expect(resumeEligibility(order({ resumeExpiresAt: null }), NOW)).toEqual({ ok: true, sessionId: 'sess_1' });
  });

  it('refuses an order that is no longer on the unpaid lane', () => {
    expect(resumeEligibility(order({ lane: 'paid' }), NOW)).toEqual({ ok: false, reason: 'settled' });
  });

  it('paid beats everything else, so a paid order is never reported as merely blocked', () => {
    const r = resumeEligibility(order({ lane: 'paid', resumeBlockedReason: 'only 0 item(s) available.' }), NOW);
    expect(r).toEqual({ ok: false, reason: 'settled' });
  });

  it('refuses a blocked order and carries the server wording through verbatim', () => {
    expect(resumeEligibility(order({ resumeBlockedReason: 'only 0 item(s) available.' }), NOW)).toEqual({
      ok: false,
      reason: 'blocked',
      message: 'only 0 item(s) available.',
    });
  });

  it('treats whitespace-only block text as no block', () => {
    expect(resumeEligibility(order({ resumeBlockedReason: '   ' }), NOW)).toEqual({ ok: true, sessionId: 'sess_1' });
  });

  it('refuses an expired session', () => {
    expect(resumeEligibility(order({ resumeExpiresAt: past }), NOW)).toEqual({ ok: false, reason: 'expired' });
  });

  it('refuses a session expiring exactly now — the boundary is not a grace period', () => {
    expect(resumeEligibility(order({ resumeExpiresAt: new Date(NOW).toISOString() }), NOW)).toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('refuses an UNPARSEABLE expiry rather than assuming it is live', () => {
    expect(resumeEligibility(order({ resumeExpiresAt: 'not a date' }), NOW)).toEqual({ ok: false, reason: 'expired' });
  });

  it('refuses when there is no session to re-open', () => {
    expect(resumeEligibility(order({ resumeSessionId: null }), NOW)).toEqual({ ok: false, reason: 'no-session' });
  });

  it('treats a whitespace-only session id as no session', () => {
    expect(resumeEligibility(order({ resumeSessionId: '  ' }), NOW)).toEqual({ ok: false, reason: 'no-session' });
  });

  it('refuses an absent order entirely', () => {
    expect(resumeEligibility(null, NOW)).toEqual({ ok: false, reason: 'unreadable' });
    expect(resumeEligibility(undefined, NOW)).toEqual({ ok: false, reason: 'unreadable' });
  });

  it('blocked outranks expired, so the customer is told the actionable thing', () => {
    const r = resumeEligibility(order({ resumeBlockedReason: 'out of stock', resumeExpiresAt: past }), NOW);
    expect(r).toEqual({ ok: false, reason: 'blocked', message: 'out of stock' });
  });

  it('never returns ok for anything it cannot positively establish', () => {
    const bad: Partial<ResumeInput>[] = [
      { lane: 'paid' },
      { resumeBlockedReason: 'x' },
      { resumeExpiresAt: past },
      { resumeExpiresAt: 'garbage' },
      { resumeSessionId: null },
      { resumeSessionId: '' },
    ];
    for (const over of bad) expect(resumeEligibility(order(over), NOW).ok).toBe(false);
    expect(resumeEligibility(null, NOW).ok).toBe(false);
  });

  it('defaults `now` to the real clock, so callers need not pass one', () => {
    expect(resumeEligibility(order({ resumeExpiresAt: new Date(Date.now() + 60_000).toISOString() })).ok).toBe(true);
    expect(resumeEligibility(order({ resumeExpiresAt: new Date(Date.now() - 60_000).toISOString() })).ok).toBe(false);
  });
});
