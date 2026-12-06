import { describe, expect, it } from 'vitest';
import { formatSigninPhone } from '../login-success';

describe('formatSigninPhone', () => {
  it('groups a clean 10-digit number as +91 and 5 + 5', () => {
    expect(formatSigninPhone('9876543210')).toBe('+91 98765 43210');
  });

  it('strips spaces, prefixes and non-digits, then takes the last 10', () => {
    expect(formatSigninPhone('+91 98765 43210')).toBe('+91 98765 43210');
    expect(formatSigninPhone('098765-43210')).toBe('+91 98765 43210'); // last 10 after dropping junk
  });

  it('never throws on partial/empty input (the card is cosmetic)', () => {
    expect(formatSigninPhone('98765')).toBe('+91 98765');
    expect(formatSigninPhone('')).toBe('+91');
    // @ts-expect-error — defensive against a non-string at runtime
    expect(formatSigninPhone(undefined)).toBe('+91');
  });
});
