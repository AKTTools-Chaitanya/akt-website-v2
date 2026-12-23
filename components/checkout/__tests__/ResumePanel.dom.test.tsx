import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ResumePanel, type ResumeView } from '../ResumePanel';

// next/image needs the optimizer/loader; next/link needs an app-router context jsdom has no provider
// for. Stub both to plain elements so we test the panel's own logic, not Next internals.
vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: unknown; children: React.ReactNode }) => (
    <a href={typeof href === 'string' ? href : '#'} {...rest}>{children}</a>
  ),
}));

const base: ResumeView = {
  order_id: '2275761797998590',
  status_label: 'Payment Pending',
  payment_status_label: 'Unpaid',
  items: [{ pid: 12455, name: '2UUL PW10 Cable', image: '', qty: 3, unit_paise: 74900, line_total_paise: 224700 }],
  totals: { subtotal_paise: 224700, discount_paise: 0, shipping_paise: 9900, tax_paise: 35786, grand_paise: 234600 },
  wallet: { applied_paise: 150000, online_paise: 84600 },
  unavailable_pids: [],
  resume: { ok: true, session_id: 'session_abc' },
};
const view = (over: Partial<ResumeView> = {}): ResumeView => ({ ...base, ...over });

describe('ResumePanel (AKT-ORDERRESUME)', () => {
  it('renders the FROZEN order — items, totals, held wallet and the online payable', () => {
    render(<ResumePanel view={view()} onContinue={() => {}} onChangeItems={() => {}} busy={false} />);
    expect(screen.getByText('Complete your payment')).toBeInTheDocument();
    expect(screen.getByText('2UUL PW10 Cable')).toBeInTheDocument();
    expect(screen.getByText(/Qty 3/)).toBeInTheDocument();
    expect(screen.getByText('₹2,346')).toBeInTheDocument(); // order total (frozen)
    expect(screen.getByText('− ₹1,500')).toBeInTheDocument(); // wallet held
    // The CTA carries the order's OWN payable (₹846), never a re-priced live cart.
    expect(screen.getByRole('button', { name: /Continue payment · ₹846/ })).toBeInTheDocument();
  });

  it('Continue payment re-opens the original session (onContinue), Change items leaves (onChangeItems)', async () => {
    const onContinue = vi.fn();
    const onChangeItems = vi.fn();
    render(<ResumePanel view={view()} onContinue={onContinue} onChangeItems={onChangeItems} busy={false} />);
    await userEvent.click(screen.getByRole('button', { name: /Continue payment/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Change items' }));
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(onChangeItems).toHaveBeenCalledTimes(1);
  });

  it('is fail-closed on a blocked order: NO "Continue payment", shows the reason + "Start a new order"', () => {
    render(
      <ResumePanel
        view={view({ resume: { ok: false, reason: 'blocked', message: 'Some items are out of stock' }, unavailable_pids: [12455] })}
        onContinue={() => {}}
        onChangeItems={() => {}}
        busy={false}
      />,
    );
    expect(screen.queryByRole('button', { name: /Continue payment/ })).not.toBeInTheDocument();
    expect(screen.getByText('Some items are out of stock')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start a new order' })).toBeInTheDocument();
    // Both the block banner AND the per-line short marker call it out.
    expect(screen.getAllByText(/out of stock/i).length).toBeGreaterThanOrEqual(2);
  });

  it('expired → no resume, a clear message, and only a fresh-start action', () => {
    render(<ResumePanel view={view({ resume: { ok: false, reason: 'expired' } })} onContinue={() => {}} onChangeItems={() => {}} busy={false} />);
    expect(screen.queryByRole('button', { name: /Continue payment/ })).not.toBeInTheDocument();
    expect(screen.getByText(/payment session has expired/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start a new order' })).toBeInTheDocument();
  });

  it('a paid (settled) order is never re-presented as payable', () => {
    render(<ResumePanel view={view({ resume: { ok: false, reason: 'settled' } })} onContinue={() => {}} onChangeItems={() => {}} busy={false} />);
    expect(screen.queryByRole('button', { name: /Continue payment/ })).not.toBeInTheDocument();
    expect(screen.getByText(/already paid/i)).toBeInTheDocument();
  });
});
