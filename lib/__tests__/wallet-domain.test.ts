import { describe, expect, it } from 'vitest';
import {
  walletTxnStatus, WALLET_TXN_LABEL, amountSign, classifyTopupState,
  validateTopupAmount, makeSingleFlight, TOPUP_MIN, TOPUP_MAX,
  findResumableTopup, RESUMABLE_TOPUP_WINDOW_MS, type WalletTxn,
} from '../wallet-domain';

/**
 * Money-integrity rules ported from the New App source of truth
 * (src/api/__tests__/walletLedgerLabels.test.ts + domain/wallet.ts @ 4f408f7).
 */

describe('walletTxnStatus (ledger status → label)', () => {
  it('a released hold reads "Not charged", NOT "Refunded"', () => {
    const s = walletTxnStatus('minus', '2', 'PAID', 'Product Purchased');
    expect(s).toBe('released');
    expect(WALLET_TXN_LABEL[s]).toBe('Not charged');
  });

  it('a real refund credit still reads "Refunded"', () => {
    const s = walletTxnStatus('add', '1', null, 'Amount refund for the order due to failed activities');
    expect(s).toBe('refunded');
    expect(WALLET_TXN_LABEL[s]).toBe('Refunded');
  });

  it('settled=1 → Successful; released=2 → Not charged; held minus=0 → On hold', () => {
    expect(walletTxnStatus('minus', '1', 'PAID', 'Product Purchased')).toBe('successful');
    expect(walletTxnStatus('add', '1', 'PAID', 'Add Money By App')).toBe('successful');
    expect(walletTxnStatus('minus', '2', 'PAID', 'Product Purchased')).toBe('released');
    expect(walletTxnStatus('minus', '0', 'ACTIVE', 'Product Purchased')).toBe('held');
  });

  it('a pending add=0 is Failed only when the gateway is a terminal failure', () => {
    expect(walletTxnStatus('add', '0', 'ACTIVE', 'Add Money By App')).toBe('pending');
    expect(walletTxnStatus('add', '0', '', 'Add Money By App')).toBe('pending');
    expect(walletTxnStatus('add', '0', 'TERMINATED', 'Add Money By App')).toBe('failed');
    expect(walletTxnStatus('add', '0', 'EXPIRED', 'Add Money By App')).toBe('failed');
    expect(walletTxnStatus('add', '0', 'FAILED', 'Add Money By App')).toBe('failed');
    expect(walletTxnStatus('add', '0', 'CANCELLED', 'Add Money By App')).toBe('failed');
  });
});

describe('amountSign (signed only when settled)', () => {
  it('only a successful row shows a sign', () => {
    expect(amountSign({ status: 'successful', direction: 'credit' })).toBe('+');
    expect(amountSign({ status: 'successful', direction: 'debit' })).toBe('−');
  });
  it('every non-settled status is unsigned', () => {
    for (const status of ['pending', 'failed', 'held', 'released', 'refunded'] as const) {
      expect(amountSign({ status, direction: 'credit' })).toBe('');
      expect(amountSign({ status, direction: 'debit' })).toBe('');
    }
  });
});

describe('classifyTopupState (Cashfree authority → outcome)', () => {
  it('PAID is the only success', () => {
    expect(classifyTopupState('PAID')).toBe('paid');
    expect(classifyTopupState('paid')).toBe('paid');
  });
  it('empty or ACTIVE stays pending (never falsely failed)', () => {
    expect(classifyTopupState('')).toBe('pending');
    expect(classifyTopupState('ACTIVE')).toBe('pending');
  });
  it('any explicit terminal non-PAID state is failed', () => {
    expect(classifyTopupState('EXPIRED')).toBe('failed');
    expect(classifyTopupState('TERMINATED')).toBe('failed');
    expect(classifyTopupState('CANCELLED')).toBe('failed');
    expect(classifyTopupState('FAILED')).toBe('failed');
  });
});

describe('validateTopupAmount', () => {
  it('accepts whole rupees within range', () => {
    expect(validateTopupAmount('500')).toEqual({ ok: true, amount: 500 });
    expect(validateTopupAmount(String(TOPUP_MIN))).toEqual({ ok: true, amount: TOPUP_MIN });
    expect(validateTopupAmount(String(TOPUP_MAX))).toEqual({ ok: true, amount: TOPUP_MAX });
  });
  it('rejects empty, non-numeric, below-min and above-max', () => {
    expect(validateTopupAmount('').ok).toBe(false);
    expect(validateTopupAmount('5.5').ok).toBe(false);
    expect(validateTopupAmount('abc').ok).toBe(false);
    expect(validateTopupAmount('0').ok).toBe(false);
    expect(validateTopupAmount(String(TOPUP_MAX + 1)).ok).toBe(false);
  });
});

describe('makeSingleFlight (duplicate-submission latch)', () => {
  it('runs the first call and drops a concurrent second (one top-up per double-click)', async () => {
    const sf = makeSingleFlight();
    let runs = 0;
    const slow = () => new Promise<string>((res) => setTimeout(() => { runs++; res('ok'); }, 10));
    const [a, b] = await Promise.all([sf.run(slow), sf.run(slow)]);
    expect(runs).toBe(1);
    expect(a).toBe('ok');
    expect(b).toBeUndefined();
  });
  it('allows a new call once the first settles', async () => {
    const sf = makeSingleFlight();
    expect(await sf.run(async () => 1)).toBe(1);
    expect(await sf.run(async () => 2)).toBe(2);
  });
});

describe('findResumableTopup (recover an in-flight top-up on screen entry)', () => {
  const NOW = Date.parse('2026-12-23T15:00:00Z');
  const row = (over: Partial<WalletTxn> = {}): WalletTxn => ({
    id: '1', direction: 'credit', amount: 500, status: 'pending', label: 'Pending',
    remarks: 'Add Money By App', reference: 'AKTW-1', orderId: null,
    createdAt: new Date(NOW - 60_000).toISOString(), ...over,
  });

  it('returns the newest recent PENDING credit (the just-paid top-up)', () => {
    const t = findResumableTopup([row()], NOW);
    expect(t?.reference).toBe('AKTW-1');
  });

  it('ignores a SETTLED credit — money is never resumed/shown as spendable from here', () => {
    expect(findResumableTopup([row({ status: 'successful' })], NOW)).toBeNull();
  });

  it('ignores a pending DEBIT (an order hold is never a top-up)', () => {
    expect(findResumableTopup([row({ direction: 'debit', status: 'held' })], NOW)).toBeNull();
  });

  it('ignores a STALE pending top-up older than the resume window', () => {
    const stale = row({ createdAt: new Date(NOW - RESUMABLE_TOPUP_WINDOW_MS - 60_000).toISOString() });
    expect(findResumableTopup([stale], NOW)).toBeNull();
  });

  it('picks the pending top-up even when a newer non-topup row sits above it (hold placed after top-up)', () => {
    // History is newest-first: a hold (debit) created after the pending top-up is on top.
    const hold = row({ id: '2', direction: 'debit', status: 'held', reference: 'ORD-9', createdAt: new Date(NOW - 10_000).toISOString() });
    const pendingTopup = row({ id: '1', reference: 'AKTW-1', createdAt: new Date(NOW - 120_000).toISOString() });
    expect(findResumableTopup([hold, pendingTopup], NOW)?.reference).toBe('AKTW-1');
  });

  it('treats an unparseable timestamp as resumable (the newest-row signal stands)', () => {
    expect(findResumableTopup([row({ createdAt: '' })], NOW)?.reference).toBe('AKTW-1');
  });
});
