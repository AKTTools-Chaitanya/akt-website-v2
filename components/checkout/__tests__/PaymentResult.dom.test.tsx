import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  PaidScreen,
  ProcessingScreen,
  VerifyingScreen,
  TerminalScreen,
  SessionMissingScreen,
  PaymentBusyScreen,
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
    expect(screen.getByRole('heading', { name: /order placed successfully/i })).toBeInTheDocument();
    expect(screen.getByText('₹1,087')).toBeInTheDocument();
    expect(screen.getByTestId('purchase-tracker')).toHaveAttribute('data-order', 'web1-ABC');
  });

  it('the WhatsApp Channel row is on the PAID screen only, after every order button', () => {
    const go = () => {};
    const { unmount } = render(<PaidScreen ctx={ctx} />);
    expect(screen.getAllByRole('link').at(-1)).toHaveAccessibleName(/whatsapp channel/i);
    unmount();
    for (const el of [
      <ProcessingScreen key="1" ctx={ctx} onRecheck={go} rechecking={false} onContinue={go} onReturn={go} />,
      <TerminalScreen key="2" ctx={ctx} expired />,
      <TerminalScreen key="3" ctx={ctx} expired={false} />,
      <SessionMissingScreen key="4" ctx={ctx} onRecheck={go} rechecking={false} onReturn={go} />,
      <VerifyingScreen key="5" seconds={5} nonce={1} />,
      <PaymentBusyScreen key="6" label="Opening" />,
    ]) {
      const r = render(el);
      expect(r.container.innerHTML).not.toMatch(/whatsapp/i);
      r.unmount();
    }
  });

  it('ACTIVE/processing NEVER says paid/successful and does NOT mount PurchaseTracker (no purchase fires while unresolved)', () => {
    render(<ProcessingScreen ctx={ctx} onRecheck={() => {}} rechecking={false} />);
    expect(screen.queryByTestId('purchase-tracker')).toBeNull();
    expect(screen.queryByText(/successful/i)).toBeNull();
    expect(screen.queryByText(/\bpaid\b/i)).toBeNull();
    expect(screen.getByRole('heading', { name: /checking your payment/i })).toBeInTheDocument();
    // It offers a re-check, never a fresh payment, while the attempt is unresolved.
    expect(screen.getByRole('button', { name: /check payment status/i })).toBeInTheDocument();
  });

  it('resumable ACTIVE offers to CONTINUE the same order (no second order), and re-check does not pay', async () => {
    const onContinue = vi.fn();
    const onRecheck = vi.fn();
    render(<ProcessingScreen ctx={ctx} onRecheck={onRecheck} rechecking={false} onContinue={onContinue} />);
    expect(screen.getByRole('heading', { name: /finish your payment/i })).toBeInTheDocument();
    // Simple, short copy — no long "won't be charged twice / no new order" paragraph.
    expect(screen.getByText(/your order is saved/i)).toBeInTheDocument();
    expect(screen.getByText(/continue payment to complete your order/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /continue payment/i }));
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(onRecheck).not.toHaveBeenCalled();
  });

  it('AKT-PAYUX: the three actions are Continue payment / Return to checkout / Check payment status, and "Go to My account" is gone', async () => {
    const onReturn = vi.fn();
    render(<ProcessingScreen ctx={ctx} onRecheck={() => {}} rechecking={false} onContinue={() => {}} onReturn={onReturn} />);
    expect(screen.getByRole('button', { name: /continue payment/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /return to checkout/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /check payment status/i })).toBeInTheDocument();
    expect(screen.queryByText(/my account/i)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /return to checkout/i }));
    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it('AKT-V2-P1-03: the processing screen reassures that any held wallet money is safe (simple copy)', () => {
    render(<ProcessingScreen ctx={ctx} onRecheck={() => {}} rechecking={false} />);
    expect(screen.getByText(/your wallet money is safe/i)).toBeInTheDocument();
    expect(screen.getByText(/returned if payment fails/i)).toBeInTheDocument();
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

  it('SESSION-MISSING tells the customer not to re-place the order, offers Return to checkout, drops My account', async () => {
    const onReturn = vi.fn();
    render(<SessionMissingScreen ctx={ctx} onRecheck={() => {}} rechecking={false} onReturn={onReturn} />);
    expect(screen.queryByTestId('purchase-tracker')).toBeNull();
    expect(screen.getByText(/please don’t place the order again/i)).toBeInTheDocument();
    expect(screen.queryByText(/my account/i)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /return to checkout/i }));
    expect(onReturn).toHaveBeenCalledTimes(1);
  });
});

describe('VerifyingScreen — truthful countdown, zero is never failure (AKT-PAYUX)', () => {
  it('shows the countdown derived from the real poll gap, and the "next check in N seconds" line', () => {
    render(<VerifyingScreen seconds={5} nonce={1} />);
    expect(screen.getByRole('heading', { name: /confirming your payment and order/i })).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText(/next check in 5 seconds/i)).toBeInTheDocument();
    // never interprets the countdown as a failure / never claims success
    expect(screen.queryByText(/fail/i)).toBeNull();
    expect(screen.queryByText(/successful/i)).toBeNull();
  });

  it('uses the singular "second" at 1 (copy derived from the actual value, not invented)', () => {
    render(<VerifyingScreen seconds={1} nonce={1} />);
    expect(screen.getByText(/next check in 1 second\b/i)).toBeInTheDocument();
  });

  it('shows a plain "checking now" state while a check is actually running (seconds = null)', () => {
    render(<VerifyingScreen seconds={null} nonce={0} />);
    expect(screen.getByText(/checking now/i)).toBeInTheDocument();
    expect(screen.queryByText(/fail/i)).toBeNull();
  });
});
