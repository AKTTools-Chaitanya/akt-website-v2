import { describe, expect, it } from 'vitest';
import { shouldSeedHomeGuard } from '../back-nav';

/**
 * AKT-BACKNAV — when to seed a Home floor beneath a landing page so Back stays in-app and only Home
 * exits (New-App exitGuard parity). The decision is pure; the seeding/popstate wiring lives in
 * <BackGuard> and is validated on a real device.
 */
const ORIGIN = 'https://v2.example.com';
const base = { origin: ORIGIN, alreadyRooted: false, historyLength: 1 };

describe('shouldSeedHomeGuard (AKT-BACKNAV)', () => {
  it('never seeds on Home itself — Home is the one place Back may exit', () => {
    expect(shouldSeedHomeGuard({ ...base, path: '/', referrer: '', historyLength: 1 })).toBe(false);
    expect(shouldSeedHomeGuard({ ...base, path: '/', referrer: ORIGIN + '/cart', historyLength: 5 })).toBe(false);
  });

  it('seeds a WhatsApp/deep entry: non-home page, empty referrer, single-entry history', () => {
    expect(shouldSeedHomeGuard({ ...base, path: '/checkout', referrer: '', historyLength: 1 })).toBe(true);
    expect(shouldSeedHomeGuard({ ...base, path: '/product/123', referrer: '', historyLength: 1 })).toBe(true);
  });

  it('seeds an external-referrer entry even when history already has entries', () => {
    // e.g. a link opened in an existing tab from another site / an in-app browser
    expect(shouldSeedHomeGuard({ ...base, path: '/checkout', referrer: 'https://wa.me/', historyLength: 4 })).toBe(true);
  });

  it('seeds a non-home page that has no in-app step to go back to (historyLength <= 1), any referrer', () => {
    expect(shouldSeedHomeGuard({ ...base, path: '/cart', referrer: ORIGIN + '/product/1', historyLength: 1 })).toBe(true);
  });

  it('does NOT seed an internal navigation with real history (referrer is our origin, history > 1)', () => {
    expect(shouldSeedHomeGuard({ ...base, path: '/checkout', referrer: ORIGIN + '/cart', historyLength: 3 })).toBe(false);
  });

  it('never seeds twice in a tab (alreadyRooted)', () => {
    expect(shouldSeedHomeGuard({ ...base, path: '/checkout', referrer: '', historyLength: 1, alreadyRooted: true })).toBe(false);
  });
});
