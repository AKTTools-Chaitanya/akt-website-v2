import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  PaidScreen,
  ProcessingScreen,
  TerminalScreen,
  SessionMissingScreen,
  type PaymentCtx,
} from '../PaymentResult';

// Isolate the screens: PurchaseTracker does its own ownership-gated re-verify + GA4 fire; stub it to a
// marker so we can assert WHERE it is mounted without any network/analytics. next/link needs an app
// router context that jsdom has no provider for; stub it to a plain anchor.
vi.mock('@/components/PurchaseTracker', () => ({
  PurchaseTracker: (p: { orderId: string }) => <div data-testid="purchase-tracker" data-order={p.orderId} />,
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: unknown; children: React.ReactNode }) => (
    <a href={typeof href === 'string' ? href : '#'} {...rest}>{children}</a>
  ),
}));

const ctx: PaymentCtx = { orderId: 'web1-ABC', amount: 1087, items: [], extras: {} as PaymentCtx['extras'] };

describe('PaymentResult — backend-authoritative outcome honesty (G2.2)', () => {
  it('PAID is the only screen that claims success, and the only one that mounts PurchaseTracker', () => {
    render(<PaidScreen ctx={ctx} />);
    expect(screen.getByRole('heading', { name: /payment successful/i })).toBeInTheDocument();
    expect(screen.getByText(/₹1,087 paid/)).toBeInTheDocument();
    expect(screen.getByTestId('purchase-tracker')).toHaveAttribute('data-order', 'web1-ABC');
  });

  it('ACTIVE/processing NEVER says paid/successful and does NOT mount PurchaseTracker (no purchase fires while unresolved)', () => {
    render(<ProcessingScreen ctx={ctx} onRecheck={() => {}} rechecking={false} />);
    expect(screen.queryByTestId('purchase-tracker')).toBeNull();
    expect(screen.queryByText(/successful/i)).toBeNull();
    expect(screen.queryByText(/\bpaid\b/i)).toBeNull();
    expect(screen.getByRole('heading', { name: /payment processing/i })).toBeInTheDocument();
    // It offers a re-check, never a fresh payment, while the attempt is unresolved.
    expect(screen.getByRole('button', { name: /check payment status/i })).toBeInTheDocument();
  });

  it('resumable ACTIVE offers to CONTINUE the same order (no second order), and re-check does not pay', async () => {
    const onContinue = vi.fn();
    const onRecheck = vi.fn();
    render(<ProcessingScreen ctx={ctx} onRecheck={onRecheck} rechecking={false} onContinue={onContinue} />);
    expect(screen.getByRole('heading', { name: /finish your payment/i })).toBeInTheDocument();
    expect(screen.getByText(/won’t be charged twice and no new order is created/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /continue payment/i }));
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(onRecheck).not.toHaveBeenCalled();
  });

  it('AKT-V2-P1-03: the processing screen reassures that any held wallet money is safe (New-App copy)', () => {
    render(<ProcessingScreen ctx={ctx} onRecheck={() => {}} rechecking={false} />);
    expect(screen.getByText(/your wallet money is safe/i)).toBeInTheDocument();
    expect(screen.getByText(/released if the payment doesn’t complete/i)).toBeInTheDocument();
    // still never claims success while unresolved
    expect(screen.queryByText(/successful/i)).toBeNull();
  });

  it('a re-check in flight disables the control (no double status spam)', () => {
    render(<SessionMissingScreen ctx={ctx} onRecheck={() => {}} rechecking />);
    expect(screen.getByRole('button', { name: /checking…/i })).toBeDisabled();
  });

  it('TERMINATED/EXPIRED never claims success and promises automatic reconciliation of any charge', () => {
    render(<TerminalScreen ctx={ctx} expired />);
    expect(screen.queryByText(/successful/i)).toBeNull();
    expect(screen.queryByTestId('purchase-tracker')).toBeNull();
    expect(screen.getByRole('heading', { name: /payment session expired/i })).toBeInTheDocument();
    expect(screen.getByText(/reconciled automatically/i)).toBeInTheDocument();
  });

  it('SESSION-MISSING tells the customer not to re-place the order (no silent second order)', () => {
    render(<SessionMissingScreen ctx={ctx} onRecheck={() => {}} rechecking={false} />);
    expect(screen.queryByTestId('purchase-tracker')).toBeNull();
    expect(screen.getByText(/please don’t place the order again/i)).toBeInTheDocument();
  });
});
