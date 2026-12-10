import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CouponSheet, formatValidTill } from '../CouponSheet';
import type { EligibleCoupon } from '@/lib/cart-types';

const coupon = (o: Partial<EligibleCoupon> & { code: string }): EligibleCoupon =>
  ({ type: 'fixed', value: 50, max: null, min_order: 0, ...o });

const base = {
  open: true as const,
  onClose: () => {},
  basis: 800,
  applied: null,
  onRemove: () => {},
};
const ok = vi.fn(async () => ({ ok: true }));

describe('formatValidTill (pure)', () => {
  it('formats a well-formed Y-m-d and rejects anything else', () => {
    expect(formatValidTill('2026-10-31')).toBe('31 Oct 2026');
    expect(formatValidTill('2026-13-01')).toBeNull(); // bad month
    expect(formatValidTill('31-10-2026')).toBeNull(); // wrong order
    expect(formatValidTill('')).toBeNull();
    expect(formatValidTill(null)).toBeNull();
  });
});

describe('CouponSheet — presents, never decides (the server rules on apply)', () => {
  it('an eligible coupon applies through the host callback with the code', async () => {
    const onApply = vi.fn(async () => ({ ok: true }));
    render(<CouponSheet {...base} coupons={[coupon({ code: 'SAVE50', min_order: 500 })]} onApply={onApply} />);
    await userEvent.click(screen.getByRole('button', { name: /Apply SAVE50/i }));
    expect(onApply).toHaveBeenCalledWith('SAVE50');
  });

  it('an INELIGIBLE coupon (basket below min) is shown but not applicable, with the shortfall as a hint', () => {
    render(<CouponSheet {...base} basis={400} coupons={[coupon({ code: 'BIG', min_order: 999 })]} onApply={ok} />);
    const row = screen.getByText('BIG').closest('div')!.parentElement!.parentElement!;
    expect(within(row).getByRole('button', { name: /needs ₹599 more/i })).toBeDisabled();
    expect(screen.getByText(/Add ₹599 more to use this coupon/i)).toBeInTheDocument();
  });

  it('an already-used coupon is kept out of the default list and lives under the Used tab, where it cannot be applied', async () => {
    render(<CouponSheet {...base} coupons={[coupon({ code: 'ONCE', already_used: true })]} onApply={ok} />);
    // Excluded from "All" (spent coupons never clutter the usable list)…
    expect(screen.queryByRole('button', { name: /ONCE already used/i })).toBeNull();
    // …but present under "Used", disabled.
    await userEvent.click(screen.getByRole('tab', { name: /Used \(1\)/ }));
    const btn = screen.getByRole('button', { name: /ONCE already used/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveTextContent('Used');
  });

  it('the manual Apply is disabled until the typed code is at least 3 chars, and uppercases input', async () => {
    const onApply = vi.fn(async () => ({ ok: true }));
    render(<CouponSheet {...base} coupons={[]} onApply={onApply} />);
    const input = screen.getByLabelText('Coupon code');
    const apply = screen.getByRole('button', { name: /^Apply$/ });
    await userEvent.type(input, 'ab');
    expect(apply).toBeDisabled();
    await userEvent.type(input, 'c');
    expect(input).toHaveValue('ABC'); // uppercased
    expect(apply).toBeEnabled();
  });

  it('a double tap applies only ONCE (synchronous in-flight guard)', async () => {
    let resolve!: (v: { ok: boolean }) => void;
    const onApply = vi.fn(() => new Promise<{ ok: boolean }>((r) => { resolve = r; }));
    render(<CouponSheet {...base} coupons={[coupon({ code: 'DOUBLE', min_order: 0 })]} onApply={onApply} />);
    const btn = screen.getByRole('button', { name: /Apply DOUBLE/i });
    await userEvent.click(btn);
    await userEvent.click(btn); // second press while the first is still in flight
    expect(onApply).toHaveBeenCalledTimes(1);
    resolve({ ok: true });
  });

  it('a server refusal surfaces the error message (role=alert); it is never swallowed as success', async () => {
    const onApply = vi.fn(async () => ({ ok: false, error: 'Coupon expired' }));
    render(<CouponSheet {...base} coupons={[coupon({ code: 'OLD', min_order: 0 })]} onApply={onApply} />);
    await userEvent.click(screen.getByRole('button', { name: /Apply OLD/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Coupon expired');
  });

  it('the applied banner shows the server saving and REMOVE calls back', async () => {
    const onRemove = vi.fn();
    render(<CouponSheet {...base} applied={{ code: 'SAVE50', amount: 50 }} coupons={[coupon({ code: 'SAVE50' })]} onApply={ok} onRemove={onRemove} />);
    expect(screen.getByText(/SAVE50 applied · you saved ₹50 on this order/)).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: /^REMOVE$/ })[0]);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('no coupons → an honest empty state', () => {
    render(<CouponSheet {...base} coupons={[]} onApply={ok} />);
    expect(screen.getByText(/No coupons available right now/i)).toBeInTheDocument();
  });
});
