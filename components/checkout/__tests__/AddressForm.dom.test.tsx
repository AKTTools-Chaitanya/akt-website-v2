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
    // Two-step form (New-App parity): the pincode lives on step 1, the identity + street lines on
    // step 2. Each still carries its own autocomplete token so the browser routes autofill correctly.
    const step1 = render(<AddressForm step={1} onStepChange={() => {}} onSaved={() => {}} onCancel={() => {}} />);
    expect(tokenOf('postal-code', step1.container)).toBe('postal-code');
    step1.unmount();

    const step2 = render(<AddressForm step={2} onStepChange={() => {}} onSaved={() => {}} onCancel={() => {}} />);
    expect(tokenOf('name', step2.container)).toBe('name');
    expect(tokenOf('address-line1', step2.container)).toBe('address-line1'); // Flat / House (required)
    expect(tokenOf('address-line2', step2.container)).toBe('address-line2'); // Area / street (optional)
  });
});
