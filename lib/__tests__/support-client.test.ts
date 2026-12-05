import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { submitSupportMutation } from '../support-client';
import { makeSingleFlight } from '../support-domain';

/**
 * The browser → BFF mutation lifecycle for follow-up / reopen. These pin the behaviours the support
 * detail depends on and that a DOM test would otherwise be needed for: the server decides the outcome,
 * the re-read is best-effort, and a failure leaves the caller able to keep the draft.
 */

type Body = { ok?: boolean; message?: string; data?: { reopened?: boolean } };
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

describe('submitSupportMutation — follow-up', () => {
  it('posts action=follow-up + message to the ticket, re-reads on success, returns kind "sent"', async () => {
    const refresh = vi.fn(async () => {});
    const out = await submitSupportMutation({
      ref: 'AKT-2026-99', mode: 'followup', message: 'Any update?', refresh,
      fetchImpl: fetchReturning({ ok: true, status: 200, body: { ok: true, data: {} } }),
    });
    expect(out).toEqual({ ok: true, kind: 'sent' });
    expect(posts[0].url).toBe('/api/support/AKT-2026-99');
    expect(lastSent()).toEqual({ action: 'follow-up', message: 'Any update?' });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe('submitSupportMutation — reopen', () => {
  it('reports a real reopen as "reopened"', async () => {
    const out = await submitSupportMutation({
      ref: 'r', mode: 'reopen', message: 'Still broken.', refresh: vi.fn(async () => {}),
      fetchImpl: fetchReturning({ ok: true, status: 200, body: { ok: true, data: { reopened: true } } }),
    });
    expect(out).toEqual({ ok: true, kind: 'reopened' });
    expect(lastSent().action).toBe('reopen');
  });

  it('does NOT claim a reopen when the server says the ticket was already live (reopened:false → "sent")', async () => {
    const out = await submitSupportMutation({
      ref: 'r', mode: 'reopen', message: 'Still broken.', refresh: vi.fn(async () => {}),
      fetchImpl: fetchReturning({ ok: true, status: 200, body: { ok: true, data: { reopened: false } } }),
    });
    expect(out).toEqual({ ok: true, kind: 'sent' });
  });
});

describe('submitSupportMutation — failure keeps the message and never re-reads', () => {
  it('surfaces WINDOW_PASSED verbatim and does not refresh', async () => {
    const refresh = vi.fn(async () => {});
    const out = await submitSupportMutation({
      ref: 'r', mode: 'reopen', message: 'Still broken.', refresh,
      fetchImpl: fetchReturning({ ok: false, status: 422, body: { ok: false, message: 'this request finished more than 14 days ago, so it can no longer be reopened' } }),
    });
    expect(out).toEqual({ ok: false, error: 'this request finished more than 14 days ago, so it can no longer be reopened' });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('returns a generic error on a network failure (so the caller keeps the draft)', async () => {
    const out = await submitSupportMutation({
      ref: 'r', mode: 'followup', message: 'hi', refresh: vi.fn(async () => {}),
      fetchImpl: fetchReturning({ throw: true }),
    });
    expect(out.ok).toBe(false);
    expect((out as { error: string }).error).toMatch(/could not be sent/i);
  });
});

describe('submitSupportMutation — a successful mutation whose re-read then fails is STILL a success', () => {
  it('reports success even when refresh throws (refresh is best-effort)', async () => {
    const refresh = vi.fn(async () => { throw new Error('inbox fetch failed'); });
    const out = await submitSupportMutation({
      ref: 'r', mode: 'followup', message: 'hi', refresh,
      fetchImpl: fetchReturning({ ok: true, status: 200, body: { ok: true, data: {} } }),
    });
    expect(out).toEqual({ ok: true, kind: 'sent' });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe('duplicate-submit protection (the latch the detail screen wraps submit in)', () => {
  it('a second concurrent submit is dropped — exactly one request is sent', async () => {
    const flight = makeSingleFlight();
    const fetchImpl = fetchReturning({ ok: true, status: 200, body: { ok: true, data: {} } });
    const run = () => flight.run(() => submitSupportMutation({ ref: 'r', mode: 'followup', message: 'hi', refresh: vi.fn(async () => {}), fetchImpl }));
    const [a, b] = await Promise.all([run(), run()]);
    expect(a).toEqual({ ok: true, kind: 'sent' });
    expect(b).toBeUndefined();         // the concurrent second press was dropped
    expect(posts).toHaveLength(1);     // and only one mutation reached the BFF
  });
});
