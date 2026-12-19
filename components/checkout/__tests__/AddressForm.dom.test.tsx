import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { AddressForm } from '../AddressForm';

/**
 * Autofill routing regression (reported 2026-12-20): with no autocomplete attributes the browser
 * dumped the whole address into the OPTIONAL "Area, street, landmark" field (address-line2) and left
 * the REQUIRED "Flat / House / Building no." (address-line1) empty — blocking the save. Each field must
 * carry the correct autocomplete token so the browser fills the right input, line1 included.
 */
describe('AddressForm — autofill routing', () => {
  function tokenOf(name: string, container: HTMLElement): string | null {
    const el = container.querySelector(`input[name="${name}"]`);
    return el?.getAttribute('autocomplete') ?? null;
  }

  it('gives every input the correct autocomplete token (so autofill fills the required line1, not only the optional line2)', () => {
    const { container } = render(<AddressForm onSaved={() => {}} onCancel={() => {}} />);
    // Always-rendered fields (city/state appear only after a pincode resolves).
    expect(tokenOf('postal-code', container)).toBe('postal-code');
    expect(tokenOf('name', container)).toBe('name');
    expect(tokenOf('address-line1', container)).toBe('address-line1'); // Flat / House (required)
    expect(tokenOf('address-line2', container)).toBe('address-line2'); // Area / street (optional)
  });
});
