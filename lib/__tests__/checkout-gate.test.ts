import { describe, expect, it } from 'vitest';
import { checkoutGateView, shouldAutoOpenLogin, checkoutDisplayPricing, resolveEntrySelection } from '../checkout-gate';

/**
 * The checkout entry gate decides what a signed-out / empty-cart customer sees. These pin the
 * direct-checkout behaviour: a Checkout click opens the LoginModal straight away (no intermediate
 * sign-in page), the customer stays on /checkout, and nothing here ever redirects to Home.
 */

describe('shouldAutoOpenLogin', () => {
  it('opens the modal once when a signed-out customer reaches a ready checkout', () => {
    expect(shouldAutoOpenLogin(true, /* isServer */ false, /* alreadyOpened */ false)).toBe(true);
  });
  it('does not reopen after it has already been opened/dismissed (respects the customer)', () => {
    expect(shouldAutoOpenLogin(true, false, true)).toBe(false);
  });
  it('does not open before the cart context is ready', () => {
    expect(shouldAutoOpenLogin(false, false, false)).toBe(false);
  });
  it('never opens for a signed-in customer', () => {
    expect(shouldAutoOpenLogin(true, true, false)).toBe(false);
  });
});

describe('checkoutGateView', () => {
  const base = { ready: true, isServer: false, modalOpen: false, cartCount: 2 };

  it('shows a skeleton until the cart context is ready', () => {
    expect(checkoutGateView({ ...base, ready: false })).toBe('loading');
  });

  it('signed out with the modal OPEN shows the checkout skeleton behind it — never an intermediate page', () => {
    expect(checkoutGateView({ ...base, isServer: false, modalOpen: true })).toBe('signin');
  });

  it('signed out with the modal CLOSED shows the quiet fallback (so a dismissal is not a dead end)', () => {
    expect(checkoutGateView({ ...base, isServer: false, modalOpen: false })).toBe('signin-dismissed');
  });

  it('signed in with an empty cart shows the empty-cart gate', () => {
    expect(checkoutGateView({ ...base, isServer: true, cartCount: 0 })).toBe('empty');
    expect(checkoutGateView({ ...base, isServer: true, cartCount: null })).toBe('empty');
  });

  it('signed in with items renders the real checkout', () => {
    expect(checkoutGateView({ ...base, isServer: true, cartCount: 3 })).toBe('ready');
  });

  it('cart contents (count) are irrelevant while signed out — sign-in comes first, cart is preserved', () => {
    expect(checkoutGateView({ ...base, isServer: false, modalOpen: true, cartCount: 0 })).toBe('signin');
  });

  // AKT-UPIRETURN — the gate is outstanding-order aware so a UPI round-trip return is never stranded on
  // "empty cart". The approved truth table:
  //   cart has items / no outstanding  → ready (normal checkout)
  //   cart has items / outstanding     → ready (resume existing order)
  //   cart empty     / outstanding     → ready (allow resumption)
  //   cart empty     / no outstanding  → empty
  it('has items + no outstanding order → ready (normal checkout)', () => {
    expect(checkoutGateView({ ...base, isServer: true, cartCount: 3, hasOutstanding: false })).toBe('ready');
  });
  it('has items + an outstanding order → ready (resume)', () => {
    expect(checkoutGateView({ ...base, isServer: true, cartCount: 3, hasOutstanding: true })).toBe('ready');
  });
  it('empty cart + an outstanding order → ready (resume, NOT empty) — the UPI-return case', () => {
    expect(checkoutGateView({ ...base, isServer: true, cartCount: 0, hasOutstanding: true })).toBe('ready');
    expect(checkoutGateView({ ...base, isServer: true, cartCount: null, hasOutstanding: true })).toBe('ready');
  });
  it('empty cart + no outstanding order → empty', () => {
    expect(checkoutGateView({ ...base, isServer: true, cartCount: 0, hasOutstanding: false })).toBe('empty');
  });
  it('a signed-out customer with an outstanding order still sees sign-in first (order is user-bound)', () => {
    expect(checkoutGateView({ ...base, isServer: false, modalOpen: true, cartCount: 0, hasOutstanding: true })).toBe('signin');
  });
  it('omitted hasOutstanding keeps the prior behaviour (empty cart → empty)', () => {
    expect(checkoutGateView({ ...base, isServer: true, cartCount: 0 })).toBe('empty');
  });
});

/**
 * AKT-V2-P1-05 — delivery-charge parity with the New App. The reported bug: the price panel showed
 * "Delivery charge ₹99" and a shipping-inclusive total while the pay button still read "Select delivery
 * option", because the server summary bakes its DEFAULT courier's charge into grand/shipping before the
 * customer has chosen one. The New App shows no charge and excludes it from the total until a courier is
 * chosen. These pin that: unchosen → no charge, shipping-excluded total; chosen → the server's figures.
 */
describe('checkoutDisplayPricing (AKT-V2-P1-05 delivery parity)', () => {
  // Our live staging repro: 3 items, coupon applied, one Borzo courier at ₹99.
  const totals = { grand_paise: 3908400, shipping_paise: 9900 }; // ₹39,084 incl. the ₹99 default courier

  it('UNCHOSEN: no delivery charge and the total EXCLUDES shipping (the reported fix)', () => {
    const p = checkoutDisplayPricing({ totals, deliveryChosen: false, wallet: null, walletOn: false, useWalletToggle: false });
    expect(p.deliveryChargePaise).toBeNull();          // row renders "—"
    expect(p.totalPaise).toBe(3908400 - 9900);         // ₹38,985 — the server default courier is stripped
    expect(p.label).toBe('To pay');
    expect(p.showWalletApplied).toBe(false);
  });

  // AKT-V2-P1-06 — the wallet must reflect BEFORE a courier is chosen (only the delivery charge waits).
  // The first P1-05 cut wrongly suppressed it, so the toggle read "Applied to this order" while the
  // total ignored the ₹1,000 until a courier was picked (reported from staging video).
  it('UNCHOSEN reflects the wallet: delivery "—" but "Paid from wallet" shows and the total drops', () => {
    const p = checkoutDisplayPricing({
      totals, deliveryChosen: false,
      wallet: { applied_paise: 100000, online_paise: 3808400 }, walletOn: true, useWalletToggle: true,
    });
    expect(p.deliveryChargePaise).toBeNull();        // delivery still waits for a courier
    expect(p.totalPaise).toBe(3898500 - 100000);     // ₹37,985 — goods minus the ₹1,000 wallet
    expect(p.showWalletApplied).toBe(true);          // the "Paid from wallet" row shows
    expect(p.label).toBe('Pay online');
  });

  it('UNCHOSEN, wallet OFF: no wallet line, total is the plain goods figure', () => {
    const p = checkoutDisplayPricing({ totals, deliveryChosen: false, wallet: null, walletOn: false, useWalletToggle: false });
    expect(p.deliveryChargePaise).toBeNull();
    expect(p.totalPaise).toBe(3898500);
    expect(p.showWalletApplied).toBe(false);
  });

  it('UNCHOSEN, wallet larger than the goods: the deduction is capped so the total never goes negative', () => {
    const p = checkoutDisplayPricing({
      totals, deliveryChosen: false,
      wallet: { applied_paise: 9_999_999, online_paise: 0 }, walletOn: true, useWalletToggle: true,
    });
    expect(p.totalPaise).toBe(0);                    // goods fully covered, never below zero
    expect(p.showWalletApplied).toBe(true);
    expect(p.label).toBe('To pay');                  // nothing left to pay online
  });

  it('CHOSEN, no wallet: delivery charge and total are the server summary verbatim', () => {
    const p = checkoutDisplayPricing({ totals, deliveryChosen: true, wallet: null, walletOn: false, useWalletToggle: false });
    expect(p.deliveryChargePaise).toBe(9900);          // ₹99
    expect(p.totalPaise).toBe(3908400);                // ₹39,084
    expect(p.label).toBe('To pay');
  });

  it('CHOSEN with a free courier: charge is 0 (not null) so the panel can read "Free"', () => {
    const p = checkoutDisplayPricing({ totals: { grand_paise: 3898500, shipping_paise: 0 }, deliveryChosen: true, wallet: null, walletOn: false, useWalletToggle: false });
    expect(p.deliveryChargePaise).toBe(0);
    expect(p.totalPaise).toBe(3898500);
  });

  it('CHOSEN with a wallet split: pays the online remainder and labels it "Pay online"', () => {
    const p = checkoutDisplayPricing({
      totals, deliveryChosen: true,
      wallet: { applied_paise: 100000, online_paise: 3808400 }, walletOn: true, useWalletToggle: true,
    });
    expect(p.totalPaise).toBe(3808400);                // online remainder
    expect(p.label).toBe('Pay online');
    expect(p.showWalletApplied).toBe(true);
  });

  // AKT-V2-P1-07 — a wallet that FULLY covers a chosen-courier order must read ₹0, not the pre-wallet
  // grand. The earlier split keyed on online_paise > 0, which is false on full cover, so it fell back to
  // the full grand while still showing the "Paid from wallet" row — off by the entire wallet.
  it('CHOSEN, wallet FULLY covers the order: headline is ₹0, not the pre-wallet grand', () => {
    const p = checkoutDisplayPricing({
      totals, deliveryChosen: true,
      wallet: { applied_paise: 3908400, online_paise: 0 }, walletOn: true, useWalletToggle: true,
    });
    expect(p.deliveryChargePaise).toBe(9900);          // the courier charge still shows
    expect(p.totalPaise).toBe(0);                      // ₹0 — fully covered by the wallet
    expect(p.label).toBe('To pay');                    // nothing left to pay online
    expect(p.showWalletApplied).toBe(true);            // and the "Paid from wallet" row shows
  });

  // AKT-V2-P1-11 — a RESUMED wallet order (committed/held allocation, live toggle off) must still show the
  // "Paid from wallet" line in Price details, matching the New App's committedWallet. Earlier it split the
  // total but dropped the line, leaving the reduction unexplained there.
  it('CHOSEN, resumed order (toggle off but walletOutstanding): splits AND shows the "Paid from wallet" row', () => {
    const p = checkoutDisplayPricing({
      totals, deliveryChosen: true,
      wallet: { applied_paise: 100000, online_paise: 3808400 }, walletOn: true, useWalletToggle: false,
      walletOutstanding: true,
    });
    expect(p.totalPaise).toBe(3808400);
    expect(p.label).toBe('Pay online');
    expect(p.showWalletApplied).toBe(true);            // the committed/held allocation surfaces the row
  });

  it('CHOSEN, live toggle off and NOT outstanding (transient after toggling off): hides the "Paid from wallet" row', () => {
    const p = checkoutDisplayPricing({
      totals, deliveryChosen: true,
      wallet: { applied_paise: 100000, online_paise: 3808400 }, walletOn: true, useWalletToggle: false,
      walletOutstanding: false,
    });
    expect(p.totalPaise).toBe(3808400);                // total still correct from the (stale) applied split
    expect(p.showWalletApplied).toBe(false);           // but no committed allocation → row follows the live toggle
  });

  it('no courier options (deliveryChosen true by absence): shows the server shipping as-is', () => {
    const p = checkoutDisplayPricing({ totals: { grand_paise: 3898500, shipping_paise: 0 }, deliveryChosen: true, wallet: null, walletOn: false, useWalletToggle: false });
    expect(p.deliveryChargePaise).toBe(0);
  });

  it('no summary yet: falls back to the cart grand, nothing to strip', () => {
    const p = checkoutDisplayPricing({ totals: null, deliveryChosen: false, wallet: null, walletOn: false, useWalletToggle: false, fallbackGrandPaise: 3898500 });
    expect(p.deliveryChargePaise).toBeNull();
    expect(p.totalPaise).toBe(3898500);
  });
});

describe('resolveEntrySelection (AKT-SELRESTORE — on-entry delivery selection)', () => {
  const addrs = [{ id: 10, is_default: false }, { id: 20, is_default: true }, { id: 30 }];

  it('restores the outstanding address + courier when the address still exists', () => {
    const r = resolveEntrySelection({ restored: { address_id: '10', shipping_id: 'fast:Borzo' }, addresses: addrs });
    expect(r).toEqual({ addressId: 10, shippingId: 'fast:Borzo', restored: true, openAddressSheet: false });
  });

  it('a restored address with NO courier still restores the address (courier left unchosen)', () => {
    const r = resolveEntrySelection({ restored: { address_id: '30', shipping_id: null }, addresses: addrs });
    expect(r).toEqual({ addressId: 30, shippingId: null, restored: true, openAddressSheet: false });
  });

  it('falls back to the DEFAULT address (not the restored one) when the restored address was deleted', () => {
    const r = resolveEntrySelection({ restored: { address_id: '99', shipping_id: 'fast:Borzo' }, addresses: addrs });
    expect(r).toEqual({ addressId: 20, shippingId: null, restored: false, openAddressSheet: false });
  });

  it('with no outstanding selection, picks the default and never pre-picks a courier', () => {
    expect(resolveEntrySelection({ restored: null, addresses: addrs })).toEqual({ addressId: 20, shippingId: null, restored: false, openAddressSheet: false });
  });

  it('falls back to the first address when none is marked default', () => {
    const r = resolveEntrySelection({ restored: null, addresses: [{ id: 7 }, { id: 8 }] });
    expect(r).toEqual({ addressId: 7, shippingId: null, restored: false, openAddressSheet: false });
  });

  it('an empty address book asks to add one (openAddressSheet), restoring nothing', () => {
    expect(resolveEntrySelection({ restored: { address_id: '10', shipping_id: 'x' }, addresses: [] }))
      .toEqual({ addressId: null, shippingId: null, restored: false, openAddressSheet: true });
  });
});
