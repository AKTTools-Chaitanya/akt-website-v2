import { describe, expect, it } from 'vitest';
import {
  meaningfulLength, validateName, validateLine1, validateLine2, validateCity,
  isPincodeFormat, addressErrors, isAddressReady, effectiveDefaultId,
} from '../address-validation';

/** Acceptance ported from the New App (src/lib/__tests__/addressValidation.test.ts) + effectiveDefaultId. */

describe('meaningfulLength', () => {
  it('counts only letters and digits, stripping separators', () => {
    expect(meaningfulLength('A-302')).toBe(4);
    expect(meaningfulLength('B/12')).toBe(3);
    expect(meaningfulLength('Shop 5, 2nd Flr')).toBe(11);
    expect(meaningfulLength('...')).toBe(0);
    expect(meaningfulLength('---')).toBe(0);
    expect(meaningfulLength('   ')).toBe(0);
  });
});

describe('field rules', () => {
  it('name: real names pass; "A" and punctuation fail', () => {
    expect(validateName('Chaitanya')).toBeNull();
    expect(validateName('Jo')).toBeNull();
    expect(validateName('A')).not.toBeNull();
    expect(validateName('  ')).not.toBeNull();
  });
  it('line1: real house numbers pass ("A-302", "12B", "Shop 5"); "A"/"..." fail', () => {
    expect(validateLine1('A-302')).toBeNull();
    expect(validateLine1('Shop 5')).toBeNull();
    expect(validateLine1('A')).not.toBeNull();
    expect(validateLine1('...')).not.toBeNull();
  });
  it('line2: blank is valid, but a lone token is not', () => {
    expect(validateLine2('')).toBeNull();
    expect(validateLine2('Near the park')).toBeNull();
    expect(validateLine2('B')).not.toBeNull();
  });
  it('city: real cities pass; empty/one-char fail', () => {
    expect(validateCity('Delhi')).toBeNull();
    expect(validateCity('')).not.toBeNull();
    expect(validateCity('.')).not.toBeNull();
  });
  it('pincode format is exactly 6 digits', () => {
    expect(isPincodeFormat('110005')).toBe(true);
    expect(isPincodeFormat('11000')).toBe(false);
    expect(isPincodeFormat('1100a5')).toBe(false);
  });
});

describe('isAddressReady', () => {
  const good = { name: 'Chaitanya', line1: 'Shop 14, Gaffar Market', line2: '', city: 'New Delhi', pincode: '110005' };
  it('is false until the pincode resolves, even when every field is valid', () => {
    expect(isAddressReady(good, false)).toBe(false);
    expect(isAddressReady(good, true)).toBe(true);
  });
  it('is false when any field fails, even once resolved', () => {
    expect(isAddressReady({ ...good, line1: 'A' }, true)).toBe(false);
    expect(addressErrors({ ...good, line1: 'A' }).line1).not.toBeNull();
  });
});

describe('effectiveDefaultId', () => {
  it('returns the FIRST flagged row (the server may flag several)', () => {
    expect(effectiveDefaultId([
      { id: 1, is_default: false },
      { id: 2, is_default: true },
      { id: 3, is_default: true },
    ])).toBe(2);
  });
  it('returns null when none is flagged, and handles an empty list', () => {
    expect(effectiveDefaultId([{ id: 1, is_default: false }])).toBeNull();
    expect(effectiveDefaultId([])).toBeNull();
  });
});
