import { describe, expect, it } from 'vitest';
import { toProfileResult } from '../auth-api';

/**
 * The network-vs-invalid distinction is the correctness core of the L3 session-expiry work: a dead
 * token must be cleared + surfaced as "expired", but a transport blip must NEVER be — it keeps the
 * session. toProfileResult is the pure classifier behind getProfile.
 */
describe('toProfileResult', () => {
  it('transport fault → network (so a blip is never treated as expiry)', () => {
    expect(toProfileResult({ __networkError: true })).toEqual({ ok: false, reason: 'network' });
  });
  it('status:false or empty reply → invalid (dead token)', () => {
    expect(toProfileResult({ status: false })).toEqual({ ok: false, reason: 'invalid' });
    expect(toProfileResult({})).toEqual({ ok: false, reason: 'invalid' });
  });
  it('status:true but no user → invalid', () => {
    expect(toProfileResult({ status: true })).toEqual({ ok: false, reason: 'invalid' });
  });
  it('status:true + user → ok with the normalised user', () => {
    expect(
      toProfileResult({ status: true, user: { id: 7, user_phone: '9000000199', user_email: 'e@x.com', username: 'E' } }),
    ).toEqual({ ok: true, user: { id: 7, phone: '9000000199', email: 'e@x.com', name: 'E' } });
  });
});
