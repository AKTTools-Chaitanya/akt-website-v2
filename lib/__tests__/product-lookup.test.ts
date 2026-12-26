import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', () => ({ config: { apiBase: 'https://test.local', readOnly: false } }));

import { getProductBySlug } from '../api';

const answer = (body: unknown, status = 200) =>
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: status < 400, status, json: async () => body }) as Response));

afterEach(() => vi.unstubAllGlobals());

describe('getProductBySlug — only a product that truly does not exist may become a 404', () => {
  it('returns the product when the backend has it', async () => {
    answer({ status: true, data: { product: { pro_id: '19' } } });
    expect(await getProductBySlug('x')).toMatchObject({ product: { pro_id: '19' } });
  });
  it('returns null when the backend says it does not exist', async () => {
    answer({ status: false, message: 'Product not found.' });
    expect(await getProductBySlug('x')).toBeNull();
  });
  it.each([500, 502, 503, 429, 403, 404])('throws on HTTP %i, so an outage never looks like a deleted product', async (code) => {
    answer({}, code);
    await expect(getProductBySlug('x')).rejects.toThrow(/lookup failed/);
  });
  it('throws on an unexplained failure', async () => {
    answer({ status: false, errors: '' });
    await expect(getProductBySlug('x')).rejects.toThrow(/lookup failed/);
  });
  it.each([['57%3D6m-ic', '57=6m-ic'], ['8q%3D7l-4s%3D3m-ic', '8q=7l-4s=3m-ic'], ['a%3Ab', 'a:b'], ['100%-new', '100%-new']])(
    'looks up %s as %s, the address the catalogue stores',
    async (fromNext, stored) => {
      const f = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true, status: 200, json: async () => ({ status: true, data: { product: {} } }) }) as Response);
      vi.stubGlobal('fetch', f);
      await getProductBySlug(fromNext);
      expect(new URLSearchParams(String(f.mock.calls[0][1].body)).get('slug')).toBe(stored);
    },
  );
  it('a cached "not found" is confirmed with a fresh lookup before it counts', async () => {
    const replies = [{ status: false, message: 'Product not found.' }, { status: true, data: { product: { pro_id: '7' } } }];
    const f = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true, status: 200, json: async () => replies.shift() }) as Response);
    vi.stubGlobal('fetch', f);
    expect(await getProductBySlug('back-again')).toMatchObject({ product: { pro_id: '7' } });
    expect((f.mock.calls[1][1] as { next?: { revalidate?: number } }).next?.revalidate).toBe(0);
  });
});
