import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CouponWin } from '../CouponWin';

/**
 * CouponWin (AKT-CPNWIN) — celebrates the SERVER's confirmed saving, and cannot be skipped by a stray
 * tap. Behaviour asserted as-is.
 */
describe('CouponWin', () => {
  it('shows the server-confirmed saving and the code, as an accessible alertdialog', () => {
    render(<CouponWin code="save100" amount={187} onDismiss={() => {}} />);
    expect(screen.getByText('Saved ₹187')).toBeInTheDocument(); // the host passes summary.coupon, not an advertised figure
    expect(screen.getByText('SAVE100 APPLIED')).toBeInTheDocument();
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-labelledby', 'coupon-win-amount');
  });

  it('"Got it" dismisses; a backdrop tap does NOT (the acknowledgement cannot be skipped)', async () => {
    const onDismiss = vi.fn();
    render(<CouponWin code="save100" amount={187} onDismiss={onDismiss} />);
    // Backdrop is the presentation wrapper around the dialog — it has no dismiss handler.
    await userEvent.click(screen.getByRole('presentation'));
    expect(onDismiss).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /got it/i }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('Escape dismisses', async () => {
    const onDismiss = vi.fn();
    render(<CouponWin code="save100" amount={187} onDismiss={onDismiss} />);
    await userEvent.keyboard('{Escape}');
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
