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

/**
 * Docked-CTA guard (regression 2026-12-21). The add-address Save button sat at the bottom of a single
 * scrolling form, so with the Android keyboard up it was hidden behind the keyboard and the new-customer
 * first-order step was unusable. The fix docks Save in a <footer> OUTSIDE the scroll area, where the
 * sheet's keyboard-aware layer keeps it above the keyboard. This test makes the regression impossible:
 * the primary button must never live inside the scrolling field area again.
 */
describe('AddressForm — Save is docked above the keyboard', () => {
  it('renders the Save button in a footer, NOT inside the scrolling field area', () => {
    const { container } = render(<AddressForm step={2} onStepChange={() => {}} onSaved={() => {}} onCancel={() => {}} />);
    const save = container.querySelector('button[type="submit"]');
    expect(save, 'step 2 must have a submit (Save) button').not.toBeNull();
    // It lives in a docked <footer>…
    expect(save!.closest('footer'), 'Save must be inside a docked <footer>').not.toBeNull();
    // …and is NOT a descendant of the scrolling field container (which the keyboard would cover).
    const scroll = container.querySelector('.overflow-y-auto');
    expect(scroll, 'the field area must be a scroll container').not.toBeNull();
    expect(scroll!.contains(save!), 'Save must NOT be inside the scrolling field area').toBe(false);
  });
});
