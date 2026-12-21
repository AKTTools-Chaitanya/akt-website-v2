import { describe, expect, it } from 'vitest';
import { packStepper, type Pack } from '../pack-stepper';

/**
 * AKT-PACKSTEP — the MOQ add/stepper rules the New App enforces on a PDP buy control: first add =
 * min_order, +/- steps by jump_value, capped at max_order, and stepping below the minimum REMOVES the
 * line. These pin every edge so the PDP sticky buy bar (which now renders this descriptor) can't drift.
 */

const SINGLE: Pack = { min: 1, jump: 1, max: null };   // ordinary single-unit product
const PACK: Pack = { min: 5, jump: 5, max: 20 };        // pack of 5, steps of 5, cap 20

const call = (over: Partial<Parameters<typeof packStepper>[0]>) =>
  packStepper({ pack: SINGLE, qty: 0, available: true, priceUnavailable: false, soldOutRefusal: false, ...over });

describe('packStepper (AKT-PACKSTEP — MOQ add/stepper rules)', () => {
  it('single-unit, in stock, empty → add control, "Add to cart", "per piece"', () => {
    const s = call({});
    expect(s.mode).toBe('add');
    expect(s.addLabel).toBe('Add to cart');
    expect(s.unitLabel).toBe('per piece');
    expect(s.canBuy).toBe(true);
    expect(s.soldOut).toBe(false);
  });

  it('a pack product names the pack size in the add label and the unit line', () => {
    const s = call({ pack: PACK });
    expect(s.addLabel).toBe('Add pack of 5');
    expect(s.unitLabel).toBe('Min 5 · ×5');
    expect(s.incTo).toBe(5); // first add lands on the minimum
  });

  it('min N with jump 1 → unit line omits the step suffix', () => {
    expect(call({ pack: { min: 3, jump: 1, max: null } }).unitLabel).toBe('Min 3');
  });

  it('+ steps by jump and is capped at max_order', () => {
    expect(call({ pack: PACK, qty: 5 }).incTo).toBe(10);
    expect(call({ pack: PACK, qty: 15 }).incTo).toBe(20); // 20 is the cap
    const atCap = call({ pack: PACK, qty: 20 });
    expect(atCap.incTo).toBe(20);
    expect(atCap.incDisabled).toBe(true);
  });

  it('+ is not disabled below the cap; no cap (max null) never disables +', () => {
    expect(call({ pack: PACK, qty: 15 }).incDisabled).toBe(false);
    expect(call({ qty: 999 }).incDisabled).toBe(false); // SINGLE has max null → Infinity cap
    expect(call({}).cap).toBe(Number.POSITIVE_INFINITY);
  });

  it('- steps by jump when it stays at/above the minimum', () => {
    expect(call({ pack: PACK, qty: 15 }).dec).toEqual({ to: 10, removes: false });
    expect(call({ pack: PACK, qty: 10 }).dec).toEqual({ to: 5, removes: false }); // lands exactly on min
  });

  it('- below the minimum REMOVES the line (to 0)', () => {
    expect(call({ pack: PACK, qty: 5 }).dec).toEqual({ to: 0, removes: true }); // 5-5=0 < min 5
    expect(call({ qty: 1 }).dec).toEqual({ to: 0, removes: true });             // single: 1-1=0 < min 1
  });

  it('out of stock with nothing in the cart → unavailable control, "Out of stock"', () => {
    const s = call({ available: false });
    expect(s.mode).toBe('unavailable');
    expect(s.soldOut).toBe(true);
    expect(s.unavailableLabel).toBe('Out of stock');
  });

  it('a live sold-out refusal (in-stock listing) with empty cart → unavailable', () => {
    const s = call({ soldOutRefusal: true });
    expect(s.mode).toBe('unavailable');
    expect(s.soldOut).toBe(true);
    // NOTE (preserved behaviour): the label follows the listing `available`, not the live refusal — so a
    // refusal on a still-"in-stock" listing reads "Unavailable", not "Out of stock". A minor copy nuance
    // the extraction keeps as-is; flagged for a future parity tweak rather than changed here.
    expect(s.unavailableLabel).toBe('Unavailable');
  });

  it('out of stock but a line already exists → stepper stays (customer can still reduce/remove)', () => {
    const s = call({ pack: PACK, qty: 10, available: false });
    expect(s.soldOut).toBe(false);   // soldOut only replaces the control when qty === 0
    // available:false → canBuy:false → the control is still "unavailable" (cannot add), but soldOut is false
    expect(s.mode).toBe('unavailable');
  });

  it('price unavailable → cannot buy, "Unavailable" (not "Out of stock" — stock is fine)', () => {
    const s = call({ priceUnavailable: true });
    expect(s.canBuy).toBe(false);
    expect(s.mode).toBe('unavailable');
    expect(s.unavailableLabel).toBe('Unavailable');
  });

  it('in stock with a line → stepper mode', () => {
    expect(call({ pack: PACK, qty: 5 }).mode).toBe('stepper');
  });
});
