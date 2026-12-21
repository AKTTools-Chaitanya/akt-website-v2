import { describe, expect, it } from 'vitest';
import { checkoutGateView, shouldAutoOpenLogin, checkoutDisplayPricing, payGateView } from '../checkout-gate';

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

/**
 * AKT-CKGATE — the Pay button's state for every server verdict. These are the New-App-parity rules the
 * checkout route used to carry inline (so a reason either showed as a greyed button with no sentence, or
 * let Pay through when it should block). Defaults = a ready, courier-chosen, not-placing cart.
 */
const base = {
  ready: true,
  hasSummary: true,
  reasons: [] as string[],
  unavailableCount: 0,
  placing: false,
  deliveryChosen: true,
  walletOutstanding: false,
};

describe('payGateView (AKT-CKGATE — pay-button gating)', () => {
  it('ready + courier chosen + not placing → can pay, enabled, "Place order", no reasons', () => {
    const g = payGateView(base);
    expect(g).toEqual({
      canPay: true, needsDelivery: false, disabled: false, primary: 'Place order',
      reasons: [], blockerDelivery: false, blockerReason: null,
    });
  });

  it('a resumed same-basket order (walletOutstanding) reads "Continue payment", still enabled', () => {
    const g = payGateView({ ...base, walletOutstanding: true });
    expect(g.primary).toBe('Continue payment');
    expect(g.disabled).toBe(false);
    expect(g.canPay).toBe(true);
  });

  it('placing → disabled, label "Placing…" (wins over every other state)', () => {
    const g = payGateView({ ...base, placing: true });
    expect(g.disabled).toBe(true);
    expect(g.primary).toBe('Placing…');
    expect(g.canPay).toBe(false);
  });

  it('ready but NO courier chosen → needsDelivery: ENABLED, label "Select delivery option", blockerDelivery', () => {
    const g = payGateView({ ...base, deliveryChosen: false });
    expect(g.needsDelivery).toBe(true);
    expect(g.disabled).toBe(false); // choosing a courier is free — the tap is never refused
    expect(g.primary).toBe('Select delivery option');
    expect(g.canPay).toBe(false);
    expect(g.blockerDelivery).toBe(true);
    expect(g.blockerReason).toBeNull();
    expect(g.reasons).toEqual([]); // ready === true, so no server reasons
  });

  it('not ready (below_mov) → disabled, lists the reason, blockerReason is the raw first reason', () => {
    const g = payGateView({ ...base, ready: false, reasons: ['below_mov'] });
    expect(g.disabled).toBe(true);
    expect(g.canPay).toBe(false);
    expect(g.needsDelivery).toBe(false);
    expect(g.reasons).toEqual(['below_mov']);
    expect(g.blockerDelivery).toBe(false);
    expect(g.blockerReason).toBe('below_mov');
  });

  it('not ready with several reasons → all listed; blockerReason is the FIRST (raw)', () => {
    const g = payGateView({ ...base, ready: false, reasons: ['no_address', 'below_mov'] });
    expect(g.reasons).toEqual(['no_address', 'below_mov']);
    expect(g.blockerReason).toBe('no_address');
  });

  it('out_of_stock is dropped from the bullets when an unavailable banner already names those lines', () => {
    const g = payGateView({ ...base, ready: false, reasons: ['out_of_stock', 'below_mov'], unavailableCount: 2 });
    expect(g.reasons).toEqual(['below_mov']); // banner carries out_of_stock
    expect(g.blockerReason).toBe('out_of_stock'); // the single-line blocker still uses the RAW first reason
    expect(g.disabled).toBe(true);
  });

  it('out_of_stock is KEPT as a bullet when there is no unavailable banner (count 0)', () => {
    const g = payGateView({ ...base, ready: false, reasons: ['out_of_stock'], unavailableCount: 0 });
    expect(g.reasons).toEqual(['out_of_stock']);
  });

  it('null summary (hasSummary:false, not ready) → disabled, "Place order", no reasons/blocker', () => {
    const g = payGateView({ ...base, ready: false, hasSummary: false });
    expect(g.disabled).toBe(true);
    expect(g.canPay).toBe(false);
    expect(g.needsDelivery).toBe(false);
    expect(g.reasons).toEqual([]);
    expect(g.blockerReason).toBeNull();
    expect(g.blockerDelivery).toBe(false);
  });

  it('placing takes precedence over needsDelivery (disabled + "Placing…")', () => {
    const g = payGateView({ ...base, placing: true, deliveryChosen: false });
    expect(g.disabled).toBe(true);
    expect(g.primary).toBe('Placing…');
  });
});
