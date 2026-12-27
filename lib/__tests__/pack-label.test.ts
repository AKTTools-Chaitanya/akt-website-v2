import { describe, expect, it } from 'vitest';
import { addLabel, cartMinimumLabel, minimumLabel } from '../pack-label';

describe('minimum order wording', () => {
  it.each([
    // min, step, label, button
    [1, 1, '', 'Add to cart'],
    [1, 5, '', 'Add to cart'],
    [3, 1, 'Minimum 3', 'Add 3 to cart'],
    [3, undefined, 'Minimum 3', 'Add 3 to cart'], // step not sent: true either way
    [3, NaN, 'Minimum 3', 'Add 3 to cart'],
    [30, 30, 'Pack of 30', 'Add pack of 30'],
  ])('minimum %s, step %s → "%s" / "%s"', (min, jump, label, button) => {
    expect(minimumLabel(min, jump)).toBe(label);
    expect(addLabel(min, jump)).toBe(button);
  });
  it('the button names the number the customer chose', () => expect(addLabel(3, 1, 5)).toBe('Add 5 to cart'));
  it('a cart pack names its step only when it differs', () => {
    expect(cartMinimumLabel(10, 5)).toBe('Pack of 10 · steps of 5');
    expect(cartMinimumLabel(10, 10)).toBe('Pack of 10');
    expect(cartMinimumLabel(10, 1)).toBe('Minimum 10');
  });
});
