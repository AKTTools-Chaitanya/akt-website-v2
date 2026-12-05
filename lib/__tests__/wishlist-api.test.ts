import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', () => ({ config: { apiBase: 'https://test.local', readOnly: false } }));

import { config } from '../config';
import { getWishlist, addWishlist, removeWishlist, toWishlistProduct, WishlistUnavailableError } from '../wishlist-api';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
function stub(body: unknown, status = 200) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return { status, json: async () => body } as Response;
  }));
}
const lastBody = () => new URLSearchParams(String(calls[calls.length - 1].init.body ?? ''));
const lastHeaders = () => (calls[calls.length - 1].init.headers ?? {}) as Record<string, string>;

beforeEach(() => { calls = []; (config as { readOnly: boolean }).readOnly = false; });
afterEach(() => { vi.unstubAllGlobals(); });

const row = (o: Record<string, unknown> = {}) => ({
  pro_id: '11693', pro_name: '2UUL Multimeter', pro_url: '2uul-multimeter', pro_image: 'a.jpg,b.jpg',
  pro_actual_price: '6000', pro_discounted_price: '2898', qty: '40', min_order: '1', wishlist_id: '55', ...o,
});

describe('toWishlistProduct (full product row → lean Product)', () => {
  it('maps the lean fields and ignores wishlist_id', () => {
    const p = toWishlistProduct(row())!;
    expect(p.pro_id).toBe(11693);
    expect(p.pro_name).toBe('2UUL Multimeter');
    expect(p.pro_url).toBe('2uul-multimeter');
    expect(p.pro_actual_price).toBe(6000);
    expect(p.pro_discounted_price).toBe(2898);
    expect(p.qty).toBe(40);
    expect(JSON.stringify(p)).not.toContain('wishlist_id');
  });
  it('returns null for a row with no product id', () => {
    expect(toWishlistProduct({ pro_name: 'no id' })).toBeNull();
  });
});

describe('getWishlist (api-get-wishlist)', () => {
  it('reads the DOUBLE-NESTED wishlists.wishlists array and maps rows; sends user_id + device_id + token', async () => {
    stub({ status: true, wishlists: { wishlists: [row({ pro_id: '11693' }), row({ pro_id: '7004' })], total_wishlist: 2 } });
    const list = await getWishlist('TKN', '248813', 'dev-1');
    expect(list.map((p) => Number(p.pro_id))).toEqual([11693, 7004]);
    expect(calls[0].url).toContain('api-get-wishlist');
    expect(lastBody().get('user_id')).toBe('248813');
    expect(lastBody().get('device_id')).toBe('dev-1');
    expect(lastHeaders().Authorization).toBe('TKN');
  });

  it('drops a row that fails to map (one bad product must not blank the list)', async () => {
    stub({ status: true, wishlists: { wishlists: [row({ pro_id: '11693' }), { pro_name: 'no id at all' }, row({ pro_id: '7004' })] } });
    expect((await getWishlist('TKN', '0', 'd')).map((p) => Number(p.pro_id))).toEqual([11693, 7004]);
  });

  it('"No items in the wishlist." is empty, not an error', async () => {
    stub({ status: false, message: 'No items in the wishlist.' });
    expect(await getWishlist('TKN', '0', 'd')).toEqual([]);
  });

  it('a real failure throws', async () => {
    stub({ status: false, message: 'Database error occurred.' });
    await expect(getWishlist('TKN', '0', 'd')).rejects.toBeInstanceOf(WishlistUnavailableError);
  });
});

describe('addWishlist (api-add-wishlist)', () => {
  it('posts product_id + device_id and returns ok', async () => {
    stub({ status: true, message: 'Product added to wishlist' });
    const r = await addWishlist('TKN', 'dev-1', 11693);
    expect(r.ok).toBe(true);
    expect(lastBody().get('product_id')).toBe('11693');
    expect(lastBody().get('device_id')).toBe('dev-1');
    expect(calls[0].url).toContain('api-add-wishlist');
  });

  it('surfaces the server cap/dup message verbatim on refusal (no hardcoded cap)', async () => {
    stub({ status: false, message: 'You can add only 15 items on the wishlist.' });
    expect(await addWishlist('TKN', 'd', 1)).toEqual({ ok: false, message: 'You can add only 15 items on the wishlist.' });
  });

  it('is blocked by the read-only guard', async () => {
    (config as { readOnly: boolean }).readOnly = true;
    stub({ status: true });
    await expect(addWishlist('TKN', 'd', 1)).rejects.toThrow(/read-only/i);
  });
});

describe('removeWishlist (api-delete-wishlist)', () => {
  it('posts product_id (NOT wishlist_id) + device_id', async () => {
    stub({ status: true, message: 'Item removed from wishlist successfully.' });
    const r = await removeWishlist('TKN', 'dev-1', 11693);
    expect(r.ok).toBe(true);
    expect(lastBody().get('product_id')).toBe('11693');
    expect(lastBody().toString()).not.toContain('wishlist_id');
    expect(calls[0].url).toContain('api-delete-wishlist');
  });

  it('surfaces a refusal verbatim so the client rolls back (New App parity)', async () => {
    stub({ status: false, message: 'Wishlist item not found.' });
    expect(await removeWishlist('TKN', 'd', 1)).toEqual({ ok: false, message: 'Wishlist item not found.' });
  });
});
