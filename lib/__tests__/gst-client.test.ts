import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSavedGst, submitSaveGst, makeGstSaveFlight } from '../gst-client';

const VALID = '27ABCDE1234F1Z5';
type Body = Record<string, unknown>;
let posts: { url: string; init: RequestInit }[] = [];

function fetchReturning(res: { ok: boolean; status: number; body: Body } | { throw: true }): typeof fetch {
  return vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    posts.push({ url: String(url), init: init ?? {} });
    if ('throw' in res) throw new Error('network down');
    return { ok: res.ok, status: res.status, json: async () => res.body } as unknown as Response;
  }) as unknown as typeof fetch;
}
afterEach(() => { posts = []; vi.restoreAllMocks(); });

describe('fetchSavedGst', () => {
  it('returns the domain profile when the BFF has one', async () => {
    const out = await fetchSavedGst(fetchReturning({ ok: true, status: 200, body: { ok: true, data: { orgName: 'Acme', gstin: VALID } } }));
    expect(out).toEqual({ orgName: 'Acme', gstin: VALID });
    expect(posts[0].url).toBe('/api/account/gst');
  });
  it('returns null when nothing is saved (data:null) and never throws on error/401', async () => {
    expect(await fetchSavedGst(fetchReturning({ ok: true, status: 200, body: { ok: true, data: null } }))).toBeNull();
    expect(await fetchSavedGst(fetchReturning({ ok: false, status: 401, body: { ok: false } }))).toBeNull();
    expect(await fetchSavedGst(fetchReturning({ throw: true }))).toBeNull();
  });
});

describe('submitSaveGst', () => {
  it('POSTs the pair and returns the saved profile + server message on success', async () => {
    const out = await submitSaveGst({ orgName: 'Acme', gstin: VALID }, fetchReturning({ ok: true, status: 200, body: { ok: true, data: { orgName: 'Acme', gstin: VALID }, message: 'GST details saved.' } }));
    expect(out).toEqual({ ok: true, message: 'GST details saved.', saved: { orgName: 'Acme', gstin: VALID } });
    expect(JSON.parse(String(posts[0].init.body))).toEqual({ orgName: 'Acme', gstin: VALID });
    expect(posts[0].init.method).toBe('POST');
  });
  it('surfaces a server refusal message verbatim (not a throw)', async () => {
    const out = await submitSaveGst({ orgName: 'Acme', gstin: VALID }, fetchReturning({ ok: false, status: 422, body: { ok: false, message: 'All fields are required.' } }));
    expect(out).toEqual({ ok: false, message: 'All fields are required.' });
  });
  it('returns a generic error on a network fault', async () => {
    const out = await submitSaveGst({ orgName: 'Acme', gstin: VALID }, fetchReturning({ throw: true }));
    expect(out.ok).toBe(false);
  });
});

describe('makeGstSaveFlight — duplicate-save protection', () => {
  it('drops a second concurrent save; exactly one request is sent', async () => {
    const flight = makeGstSaveFlight();
    const fetchImpl = fetchReturning({ ok: true, status: 200, body: { ok: true, data: { orgName: 'Acme', gstin: VALID }, message: 'ok' } });
    const run = () => flight.run(() => submitSaveGst({ orgName: 'Acme', gstin: VALID }, fetchImpl));
    const [a, b] = await Promise.all([run(), run()]);
    expect(a?.ok).toBe(true);
    expect(b).toBeUndefined();     // the concurrent second call was dropped
    expect(posts).toHaveLength(1); // only one save reached the BFF
  });
});
