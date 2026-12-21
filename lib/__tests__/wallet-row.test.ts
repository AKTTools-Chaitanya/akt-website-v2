import { describe, expect, it } from 'vitest';
import { walletRowView, type WalletInfo } from '../wallet-row';

/**
 * AKT-WALLETROW — the checkout wallet row's state. These pin the New-App parity rules that were inline
 * in the checkout route: a resumed order reads "on" from the server's committed amount; the row hides
 * only on a true zero; the caption precedence is restoring > applied > held > available; and the toggle
 * label names the applied amount only when the wallet is both on and applied.
 */

const w = (over: Partial<WalletInfo>): WalletInfo => ({ available_paise: 0, applied_paise: 0, held_paise: 0, ...over });
const view = (over: Partial<Parameters<typeof walletRowView>[0]>) =>
  walletRowView({ wallet: null, useWalletToggle: false, restoring: false, ...over });

describe('walletRowView (AKT-WALLETROW — wallet row state)', () => {
  it('no wallet object → hidden, off, "available" caption, zero amounts', () => {
    const r = view({ wallet: null });
    expect(r.show).toBe(false);
    expect(r.on).toBe(false);
    expect(r.caption).toBe('available');
    expect(r.showAmountLabel).toBe(false);
  });

  it('a true zero (balance 0, nothing applied/held, no restore) → hidden', () => {
    expect(view({ wallet: w({}) }).show).toBe(false);
  });

  it('a spendable balance, toggle off → shown, off, "available"', () => {
    const r = view({ wallet: w({ available_paise: 5000 }) });
    expect(r.show).toBe(true);
    expect(r.on).toBe(false);
    expect(r.caption).toBe('available');
    expect(r.availablePaise).toBe(5000);
    expect(r.showAmountLabel).toBe(false);
  });

  it('toggle ON with a balance → on, but caption stays "available" until the server applies it', () => {
    const r = view({ wallet: w({ available_paise: 5000 }), useWalletToggle: true });
    expect(r.on).toBe(true);
    expect(r.caption).toBe('available');
    expect(r.showAmountLabel).toBe(false); // nothing applied yet
  });

  it('server applied an amount → on even with the toggle OFF (resumed order), caption "applied"', () => {
    const r = view({ wallet: w({ applied_paise: 3000 }), useWalletToggle: false });
    expect(r.on).toBe(true);           // keyed off the committed amount, not the live toggle
    expect(r.show).toBe(true);
    expect(r.caption).toBe('applied');
    expect(r.appliedPaise).toBe(3000);
    expect(r.showAmountLabel).toBe(true); // on && applied → the label names the amount
  });

  it('applied on an OUTSTANDING (resumed) order → caption "applied_outstanding"', () => {
    const r = view({ wallet: w({ applied_paise: 3000, outstanding: true }) });
    expect(r.caption).toBe('applied_outstanding');
    expect(r.on).toBe(true);
  });

  it('money HELD but not applied → shown, caption "held", NOT on, label stays default', () => {
    const r = view({ wallet: w({ held_paise: 2000 }) });
    expect(r.show).toBe(true);
    expect(r.caption).toBe('held');
    expect(r.on).toBe(false);          // held is not applied
    expect(r.showAmountLabel).toBe(false);
  });

  it('restoring wins over every other state (protected amount)', () => {
    const r = view({ wallet: w({ applied_paise: 3000, held_paise: 2000, available_paise: 5000 }), restoring: true });
    expect(r.caption).toBe('restoring');
    expect(r.show).toBe(true);
  });

  it('caption precedence applied > held when both are present', () => {
    expect(view({ wallet: w({ applied_paise: 3000, held_paise: 2000 }) }).caption).toBe('applied');
  });

  it('restoring without a wallet object does NOT force the row open (show needs a wallet)', () => {
    expect(view({ wallet: null, restoring: true }).show).toBe(false);
  });
});
