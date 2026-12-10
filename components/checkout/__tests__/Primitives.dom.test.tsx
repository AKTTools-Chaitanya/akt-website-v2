import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StickyBar } from '../Primitives';

/**
 * First Phase-B component test — validates the jsdom + RTL harness AND a real money-safety rule:
 * StickyBar must never let a transiently-stale total read as final (C1). Behaviour asserted against
 * the component as-is; no component change.
 */
describe('StickyBar (checkout/cart money bar)', () => {
  it('renders the amount and its label', () => {
    render(<StickyBar primaryLabel="Place order" amount="₹1,087" amountLabel="Total" href="/pay" />);
    expect(screen.getByText('₹1,087')).toBeInTheDocument();
    expect(screen.getByText('Total')).toBeInTheDocument();
    expect(screen.getByText('Place order')).toBeInTheDocument();
  });

  it('C1: while repricing (busy), the amount is dimmed and marked aria-busy so a stale total is not read as final', () => {
    render(<StickyBar primaryLabel="Pay" amount="₹999" amountLabel="Total" href="/pay" busy />);
    const amountRegion = screen.getByText('₹999').closest('[aria-busy]');
    expect(amountRegion).not.toBeNull();
    expect(amountRegion).toHaveClass('opacity-50');
  });

  it('a disabled href CTA cannot be followed (pointer-events-none + aria-disabled), guarding against paying a stale amount', () => {
    render(<StickyBar primaryLabel="Pay" amount="₹999" href="/pay" disabled />);
    const cta = screen.getByText('Pay').closest('a')!;
    expect(cta).toHaveAttribute('aria-disabled', 'true');
    expect(cta).toHaveClass('pointer-events-none');
    expect(cta).not.toHaveAttribute('href');
  });

  it('loading shows a wait state and disables the button CTA (no second submit)', () => {
    render(<StickyBar primaryLabel="Pay" amount="₹999" onPrimary={() => {}} loading />);
    expect(screen.getByText('Please wait…')).toBeInTheDocument();
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('a button CTA fires onPrimary exactly once per click', async () => {
    const onPrimary = vi.fn();
    render(<StickyBar primaryLabel="Pay" amount="₹999" onPrimary={onPrimary} />);
    await userEvent.click(screen.getByRole('button', { name: /Pay/ }));
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  it('expandable amount toggles the price breakup disclosure (aria-expanded)', async () => {
    render(
      <StickyBar primaryLabel="Pay" amount="₹999" amountLabel="Total" onPrimary={() => {}} breakup={<div>Items ₹900</div>} />,
    );
    const toggle = screen.getByRole('button', { name: /price breakup/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Items ₹900')).not.toBeInTheDocument();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Items ₹900')).toBeInTheDocument();
  });
});
