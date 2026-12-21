import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { sharedCart, CartUnavailableError, CartRejectedError } from '../shared-cart';

/** Build a fake fetch Response whose .json() resolves to `body`. */
function res(body: unknown) {
  return { ok: true, json: async () => body } as unknown as Response;
}
const okCart = (data: unknown) => res({ status: true, data, message: 'ok' });
const emptyCart = () => res({ status: false, data: [], message: 'No items in the cart.' });

const ITEM = {
  product_id: '17', product_name: 'Screwdriver', product_url: 'screwdriver',
  product_image: 'https://x/a.jpg,https://x/b.jpg', product_price: 89, product_actual_price: 100,
  product_total: 178, product_gst: 0, product_qty: 12, cart_qty: 2,
  product_min_order: 1, product_jump_value: 1, product_max_order: 0, cart_parent_id: 0,
};
const CART = {
  cart_items: [ITEM], out_of_stock_items: [],
  cart_sub_total: 178, cart_grand_total: 178, cart_gst: 0, cart_taxable: 178, cart_discount: 0,
  cart_total_weight: 0.4, total_cart_items: 1, wallet_amount: 0,
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('sharedCart.get — mapping', () => {
  it('maps a populated cart to the CartSummary shape (rupees → paise)', async () => {
    fetchMock.mockResolvedValueOnce(okCart(CART));
    const s = await sharedCart.get('dev1');
    expect(s.items).toHaveLength(1);
    const line = s.items[0];
    expect(line.pid).toBe(17);
    expect(line.name).toBe('Screwdriver');
    expect(line.image).toBe('https://x/a.jpg'); // firstImage
    expect(line.unit_paise).toBe(8900); // 89 → paise
    expect(line.mrp_paise).toBe(10000); // 100 → paise (MRP ≥ unit)
    expect(line.qty).toBe(2);
    expect(line.in_stock).toBe(true);
    expect(s.totals.grand_paise).toBe(17800);
    expect(s.totals.subtotal_paise).toBe(17800);
    expect(s.totals.savings_paise).toBe(2200); // (100-89)*2*100
    expect(s.count).toBe(1);
    expect(s.display.grand).toBe(178);
  });

  it('treats status:false "No items in the cart." as an EMPTY cart (not an error)', async () => {
    fetchMock.mockResolvedValueOnce(emptyCart());
    const s = await sharedCart.get('dev1');
    expect(s.items).toHaveLength(0);
    expect(s.totals.grand_paise).toBe(0);
    expect(s.count).toBe(0);
    expect(s.mov.met).toBe(true);
  });

  it('maps out_of_stock_items to unavailable[] — with the product name + image so the UI can name which item to remove', async () => {
    fetchMock.mockResolvedValueOnce(okCart({ ...CART, cart_items: [], out_of_stock_items: [
      { product_id: '99', cart_qty: 1, product_name: 'Baku BK-3500 Hot Air Station', product_image: 'a.jpg,b.jpg', stock_message: 'Out of stock' },
    ] }));
    const s = await sharedCart.get('dev1');
    expect(s.unavailable).toEqual([{ pid: 99, qty: 1, name: 'Baku BK-3500 Hot Air Station', image: 'a.jpg', reason: 'Out of stock' }]);
  });

  it('falls back to a blank name/image and "Out of stock" when the backend omits them', async () => {
    fetchMock.mockResolvedValueOnce(okCart({ ...CART, cart_items: [], out_of_stock_items: [{ product_id: '99', cart_qty: 1, stock_message: 'None' }] }));
    const s = await sharedCart.get('dev1');
    expect(s.unavailable).toEqual([{ pid: 99, qty: 1, name: '', image: '', reason: 'Out of stock' }]);
  });

  it('throws CartUnavailableError on a network failure', async () => {
    fetchMock.mockRejectedValueOnce(new Error('ECONNRESET'));
    await expect(sharedCart.get('dev1')).rejects.toBeInstanceOf(CartUnavailableError);
  });

  it('throws CartUnavailableError on a malformed/other failure (status:false, non-empty message)', async () => {
    fetchMock.mockResolvedValueOnce(res({ status: false, message: 'Something broke' }));
    await expect(sharedCart.get('dev1')).rejects.toBeInstanceOf(CartUnavailableError);
  });
});

describe('sharedCart.get — AKT-MOVNET (F-1): cart indicator on the NET total, same rule as checkout', () => {
  // The cart reads the SAME net grand total + SAME ₹699 threshold the checkout summary and pre-place
  // guard use (config.minOrderValueInr), so the cart can never say "minimum met" while the final step
  // rejects — the F-1 consistency requirement, cart side.
  it('a ₹796 net cart (no coupon) meets the ₹699 minimum', async () => {
    fetchMock.mockResolvedValueOnce(okCart({ ...CART, cart_sub_total: 796, cart_grand_total: 796, cart_taxable: 796 }));
    expect((await sharedCart.get('dev1')).mov).toEqual({ required_paise: 69900, met: true, shortfall_paise: 0 });
  });

  it('a ₹100 coupon dropping the net to ₹696 falls BELOW the ₹699 minimum (shortfall ₹3)', async () => {
    fetchMock.mockResolvedValueOnce(okCart({ ...CART, cart_sub_total: 696, cart_grand_total: 696, cart_taxable: 696, coupon_name: 'SAVE100', coupon_amount: 100 }));
    expect((await sharedCart.get('dev1')).mov).toEqual({ required_paise: 69900, met: false, shortfall_paise: 300 });
  });

  it('prefers the backend mov fields when present (app_cart_meta on)', async () => {
    fetchMock.mockResolvedValueOnce(okCart({ ...CART, cart_grand_total: 696, mov: 800, mov_met: false, mov_shortfall: 104 }));
    expect((await sharedCart.get('dev1')).mov).toEqual({ required_paise: 80000, met: false, shortfall_paise: 10400 });
  });
});

describe('sharedCart.add', () => {
  it('calls api-add-to-cart then re-reads the authoritative cart', async () => {
    fetchMock
      .mockResolvedValueOnce(res({ status: true, data: { cart: {} }, message: 'Product Added to the cart' })) // add
      .mockResolvedValueOnce(okCart(CART)); // re-read
    const s = await sharedCart.add('dev1', 17, 1);
    expect(fetchMock.mock.calls[0][0]).toContain('api-add-to-cart');
    expect(fetchMock.mock.calls[0][1].body).toContain('product_id=17');
    expect(fetchMock.mock.calls[0][1].body).toContain('quantity=1');
    expect(fetchMock.mock.calls[0][1].body).toContain('device_id=dev1');
    expect(s.items).toHaveLength(1);
  });

  it('throws CartRejectedError carrying the server wording when the backend refuses (out of stock)', async () => {
    // The live stock table beats the 15-min-stale index: the card said "Add", the server says no.
    fetchMock.mockResolvedValueOnce(res({ status: false, message: 'This product is currently out of stock.' }));
    const err = await sharedCart.add('dev1', 17, 1).catch((e) => e);
    expect(err).toBeInstanceOf(CartRejectedError);
    expect(err.message).toBe('This product is currently out of stock.');
    // A refusal must NOT re-read (no second call) — the caller rolls back its own optimistic guess.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('sharedCart.set — absolute qty → add/minus delta', () => {
  it('increases: 2 → 5 sends type=add quantity=3', async () => {
    fetchMock
      .mockResolvedValueOnce(okCart(CART)) // current (qty 2)
      .mockResolvedValueOnce(res({ status: true, data: {}, message: 'updated' })) // update
      .mockResolvedValueOnce(okCart(CART)); // re-read
    await sharedCart.set('dev1', 17, 5);
    const body = fetchMock.mock.calls[1][1].body as string;
    expect(fetchMock.mock.calls[1][0]).toContain('api-update-cart-item');
    expect(body).toContain('type=add');
    expect(body).toContain('quantity=3');
  });

  it('decreases: 2 → 1 sends type=minus quantity=1', async () => {
    fetchMock
      .mockResolvedValueOnce(okCart(CART)) // current (qty 2)
      .mockResolvedValueOnce(res({ status: true, data: {}, message: 'updated' }))
      .mockResolvedValueOnce(okCart(CART));
    await sharedCart.set('dev1', 17, 1);
    const body = fetchMock.mock.calls[1][1].body as string;
    expect(body).toContain('type=minus');
    expect(body).toContain('quantity=1');
  });

  it('qty 0 removes the line', async () => {
    fetchMock
      .mockResolvedValueOnce(okCart(CART)) // current
      .mockResolvedValueOnce(res({ status: true, data: {}, message: 'removed' })) // remove
      .mockResolvedValueOnce(emptyCart()); // re-read
    await sharedCart.set('dev1', 17, 0);
    expect(fetchMock.mock.calls[1][0]).toContain('api-remove-cart-item');
  });

  it('throws CartRejectedError (with the server wording) when an increase is refused for max order', async () => {
    fetchMock
      .mockResolvedValueOnce(okCart(CART)) // current (qty 2)
      .mockResolvedValueOnce(res({ status: false, message: 'The available quantity for Screwdriver is: 3' })); // update refused
    const err = await sharedCart.set('dev1', 17, 5).catch((e) => e);
    expect(err).toBeInstanceOf(CartRejectedError);
    expect(err.message).toBe('The available quantity for Screwdriver is: 3');
  });

  it('a product not yet in the cart is ADDED', async () => {
    fetchMock
      .mockResolvedValueOnce(emptyCart()) // current (empty)
      .mockResolvedValueOnce(res({ status: true, data: {}, message: 'added' })) // add
      .mockResolvedValueOnce(okCart(CART));
    await sharedCart.set('dev1', 17, 3);
    expect(fetchMock.mock.calls[1][0]).toContain('api-add-to-cart');
    expect((fetchMock.mock.calls[1][1].body as string)).toContain('quantity=3');
  });
});

describe('sharedCart.remove', () => {
  it('calls api-remove-cart-item then re-reads', async () => {
    fetchMock
      .mockResolvedValueOnce(res({ status: true, data: {}, message: 'removed' }))
      .mockResolvedValueOnce(emptyCart());
    const s = await sharedCart.remove('dev1', 17);
    expect(fetchMock.mock.calls[0][0]).toContain('api-remove-cart-item');
    expect(s.items).toHaveLength(0);
  });
});

describe('auth token forwarding', () => {
  it('forwards the RAW token (no "Bearer") when provided, omits it for guests', async () => {
    fetchMock.mockResolvedValueOnce(okCart(CART));
    await sharedCart.get('dev1', 'tok123');
    const auth = (fetchMock.mock.calls[0][1].headers as Record<string, string>).Authorization;
    expect(auth).toBe('tok123'); // RAW — the backend matches the header verbatim against app_access_token
    expect(auth).not.toMatch(/bearer/i);
    fetchMock.mockResolvedValueOnce(okCart(CART));
    await sharedCart.get('dev1');
    expect((fetchMock.mock.calls[1][1].headers as Record<string, string>).Authorization).toBeUndefined();
  });
});
