import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { submitConfirmDeletion } from '../account-deletion-client';
import { makeSingleFlight } from '../support-domain';

/**
 * Browser → BFF confirm lifecycle. MOCKS ONLY — the real api-confirm-account-deletion is destructive
 * and is never invoked. These pin: outcome passthrough, the body sent (ref + otp only, never the typed
 * word), transport-error mapping, and that a single call is made (no retry).
 */
type Body = { ok?: boolean; message?: string; data?: unknown };
let posts: { url: string; init: RequestInit }[] = [];

function fetchReturning(res: { ok: boolean; status: number; body: Body } | { throw: true }): typeof fetch {
  return vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    posts.push({ url: String(url), init: init ?? {} });
    if ('throw' in res) throw new Error('network down');
    return { ok: res.ok, status: res.status, json: async () => res.body } as unknown as Response;
  }) as unknown as typeof fetch;
}
const lastSent = () => JSON.parse(String(posts[posts.length - 1].init.body));

beforeEach(() => { posts = []; });
afterEach(() => { vi.restoreAllMocks(); });

describe('submitConfirmDeletion — outcomes (mocked)', () => {
  it('passes a deleted outcome through and posts ONLY deletion_ref + otp (never the typed word)', async () => {
    const out = await submitConfirmDeletion({ ref: 'del_abc12345', otp: '123456', fetchImpl: fetchReturning({ ok: true, status: 200, body: { ok: true, data: { kind: 'deleted', ref: 'del_abc12345', state: 'completed', deletedAt: 'x', authRevoked: true, retained: ['orders_and_invoices'] } } }) });
    expect(out).toMatchObject({ kind: 'deleted', authRevoked: true });
    expect(posts[0].url).toBe('/api/account/deletion/confirm');
    expect(lastSent()).toEqual({ deletion_ref: 'del_abc12345', otp: '123456' });
    expect(posts).toHaveLength(1); // one call, no retry
  });
  it('passes a blocked re-check through', async () => {
    const out = await submitConfirmDeletion({ ref: 'r', otp: '123456', fetchImpl: fetchReturning({ ok: true, status: 200, body: { ok: true, data: { kind: 'blocked', reason: 'order_in_progress', message: 'm', orderIds: ['1'] } } }) });
    expect(out).toMatchObject({ kind: 'blocked', reason: 'order_in_progress' });
  });
  it('passes bad_code through (retry in place)', async () => {
    const out = await submitConfirmDeletion({ ref: 'r', otp: '000000', fetchImpl: fetchReturning({ ok: true, status: 200, body: { ok: true, data: { kind: 'bad_code', message: 'That code is not correct.' } } }) });
    expect(out).toEqual({ kind: 'bad_code', message: 'That code is not correct.' });
  });
  it('passes restart through', async () => {
    const out = await submitConfirmDeletion({ ref: 'r', otp: '123456', fetchImpl: fetchReturning({ ok: true, status: 200, body: { ok: true, data: { kind: 'restart', message: 'That code has expired. Please start again.' } } }) });
    expect(out).toEqual({ kind: 'restart', message: 'That code has expired. Please start again.' });
  });
});

describe('submitConfirmDeletion — faults map to a recoverable error', () => {
  it('a 502 → error with the server message', async () => {
    const out = await submitConfirmDeletion({ ref: 'r', otp: '123456', fetchImpl: fetchReturning({ ok: false, status: 502, body: { ok: false, message: 'Your request could not be completed right now.' } }) });
    expect(out).toEqual({ kind: 'error', message: 'Your request could not be completed right now.' });
  });
  it('a network failure → generic error', async () => {
    const out = await submitConfirmDeletion({ ref: 'r', otp: '123456', fetchImpl: fetchReturning({ throw: true }) });
    expect(out.kind).toBe('error');
  });
});

describe('single-flight latch (the detail screen wraps confirm in it; a success is never re-sent)', () => {
  it('drops a concurrent second confirm — exactly one call reaches the BFF', async () => {
    const flight = makeSingleFlight();
    const fetchImpl = fetchReturning({ ok: true, status: 200, body: { ok: true, data: { kind: 'deleted', ref: 'r', state: 'completed', deletedAt: 'x', authRevoked: true, retained: [] } } });
    const run = () => flight.run(() => submitConfirmDeletion({ ref: 'r', otp: '123456', fetchImpl }));
    const [a, b] = await Promise.all([run(), run()]);
    expect(a).toMatchObject({ kind: 'deleted' });
    expect(b).toBeUndefined();
    expect(posts).toHaveLength(1);
  });
});
