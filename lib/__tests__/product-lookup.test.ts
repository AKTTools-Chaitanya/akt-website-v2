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
});
