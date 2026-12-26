import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RewardsTrack } from '../RewardsTrack';
import type { RewardOffer } from '@/lib/coupon-offer';

/**
 * RewardsTrack (AKT-CARTREWARD) — the order minimum (MOV) and the coupon threshold are different
 * numbers, and a coupon can unlock while the order is still below MOV. The honesty rule: the
 * order-blocking message LEADS; the coupon reward is the second line until MOV is met. Nothing here
 * grants anything — the server rules on Apply.
 */
const offer = (o: Partial<RewardOffer> = {}): RewardOffer =>
  ({ code: 'SAVE50', minOrder: 999, discount: 50, shortfall: 200, ...o }) as RewardOffer;

const noop = { onApply: () => {}, onRemove: () => {}, onViewAll: () => {}, onExplore: () => {} };

describe('RewardsTrack', () => {
  it('applied state shows the server saving and REMOVE calls back', async () => {
    const onRemove = vi.fn();
    render(<RewardsTrack basis={1200} mov={null} offer={null} applied={{ code: 'SAVE50', amount: 50 }} {...noop} onRemove={onRemove} />);
    expect(screen.getByText('SAVE50 applied')).toBeInTheDocument();
    expect(screen.getByText(/You saved ₹50 on this order/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /remove/i }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('HONESTY: while below MOV the order-blocking message leads, even when the coupon is already unlocked', () => {
    // basis 800 < MOV 699? no — pick MOV 999 unmet, coupon unlocked (shortfall<=0).
    render(
      <RewardsTrack
        basis={800}
        mov={{ value: 999, met: false, shortfall: 199 }}
        offer={offer({ minOrder: 500, shortfall: 0, discount: 50 })}
        applied={null}
        {...noop}
      />,
    );
    const headline = screen.getByTestId('cart-rewards-headline');
    expect(headline).toHaveTextContent('Add ₹199 more to place your order'); // blocker leads
    // the unlocked reward is demoted to the secondary line, never the headline
    expect(headline).not.toHaveTextContent(/off is yours/);
    expect(screen.getByText(/off is already unlocked/i)).toBeInTheDocument();
  });

  it('MOV met + coupon unlocked → headline celebrates the reward and Apply calls onApply with the code', async () => {
    const onApply = vi.fn();
    render(
      <RewardsTrack
        basis={1200}
        mov={{ value: 699, met: true, shortfall: 0 }}
        offer={offer({ code: 'SAVE50', minOrder: 999, shortfall: 0, discount: 50 })}
        applied={null}
        {...noop}
        onApply={onApply}
      />,
    );
    expect(screen.getByTestId('cart-rewards-headline')).toHaveTextContent('₹50 off is yours — SAVE50');
    await userEvent.click(screen.getByTestId('cart-rewards-apply'));
    expect(onApply).toHaveBeenCalledWith('SAVE50');
  });

  it('coupon not yet unlocked → shows the shortfall as a hint and offers Add items, not Apply', () => {
    render(
      <RewardsTrack basis={400} mov={{ value: 699, met: false, shortfall: 299 }} offer={offer({ shortfall: 599, minOrder: 999 })} applied={null} {...noop} />,
    );
    expect(screen.queryByTestId('cart-rewards-apply')).toBeNull();
    expect(screen.getByTestId('cart-rewards-explore')).toBeInTheDocument();
  });

  it('a guest (no onViewAll) sees the same minimum-order progress, without the coupons link', () => {
    render(<RewardsTrack basis={400} mov={{ value: 699, met: false, shortfall: 299 }} offer={null} applied={null} {...noop} onViewAll={undefined} />);
    expect(screen.getByTestId('cart-rewards-headline')).toHaveTextContent('Add ₹299 more to place your order');
    expect(screen.getByTestId('cart-rewards-marker-699')).toBeInTheDocument();
    expect(screen.getByTestId('cart-rewards-explore')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /view all/i })).toBeNull();
  });

  it('drops "you’re here" when it would overlap the minimum-order label, and keeps it when there is room', () => {
    const { rerender } = render(<RewardsTrack basis={549} mov={{ value: 699, met: false, shortfall: 150 }} offer={null} applied={null} {...noop} />);
    expect(screen.queryByTestId('cart-rewards-here')).toBeNull();
    expect(screen.getByTestId('cart-rewards-total')).toHaveTextContent('Cart ₹549');
    rerender(<RewardsTrack basis={300} mov={{ value: 699, met: false, shortfall: 399 }} offer={null} applied={null} {...noop} />);
    expect(screen.getByTestId('cart-rewards-here')).toHaveTextContent('₹300');
  });

  it('renders nothing when the basket clears MOV and there is no offer', () => {
    const { container } = render(<RewardsTrack basis={2000} mov={{ value: 699, met: true, shortfall: 0 }} offer={null} applied={null} {...noop} />);
    expect(container).toBeEmptyDOMElement();
  });
});
