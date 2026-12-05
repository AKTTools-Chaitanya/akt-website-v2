import { describe, expect, it } from 'vitest';
import {
  normaliseDeletionDetails, deletionBlockedTitle, isDeletionState, isBlockedReason,
  isTypedConfirmationValid,
} from '../account-deletion-domain';

describe('normaliseDeletionDetails (PHP empty-array quirk)', () => {
  it('collapses an empty ARRAY (how PHP encodes an empty assoc array) to an empty object', () => {
    expect(normaliseDeletionDetails([])).toEqual({});
  });
  it('collapses null/undefined to an empty object', () => {
    expect(normaliseDeletionDetails(null)).toEqual({});
    expect(normaliseDeletionDetails(undefined)).toEqual({});
  });
  it('reads wallet_balance (number or numeric string)', () => {
    expect(normaliseDeletionDetails({ wallet_balance: 250 })).toEqual({ wallet_balance: 250 });
    expect(normaliseDeletionDetails({ wallet_balance: '68.5' })).toEqual({ wallet_balance: 68.5 });
  });
  it('reads order_ids as strings', () => {
    expect(normaliseDeletionDetails({ order_ids: ['2269871791911663', 123] })).toEqual({ order_ids: ['2269871791911663', '123'] });
  });
});

describe('deletionBlockedTitle', () => {
  it('maps each reason to its New App title', () => {
    expect(deletionBlockedTitle('wallet_balance')).toMatch(/balance in your wallet/i);
    expect(deletionBlockedTitle('order_in_progress')).toMatch(/order on the way/i);
    expect(deletionBlockedTitle('payment_in_flight')).toMatch(/payment is still being confirmed/i);
  });
});

describe('type guards', () => {
  it('isDeletionState accepts the seven states and rejects others', () => {
    for (const s of ['requested', 'verified', 'purging', 'completed', 'blocked', 'expired', 'failed']) expect(isDeletionState(s)).toBe(true);
    for (const s of ['', 'done', 'deleted', null, undefined, 5]) expect(isDeletionState(s)).toBe(false);
  });
  it('isBlockedReason accepts the three reasons only', () => {
    for (const r of ['wallet_balance', 'order_in_progress', 'payment_in_flight']) expect(isBlockedReason(r)).toBe(true);
    for (const r of ['other', '', null, undefined]) expect(isBlockedReason(r)).toBe(false);
  });
});

describe('isTypedConfirmationValid (strict safeguard)', () => {
  it('accepts exactly uppercase DELETE', () => {
    expect(isTypedConfirmationValid('DELETE')).toBe(true);
  });
  it('rejects lowercase, mixed case, surrounding whitespace, partials and other text', () => {
    for (const s of ['delete', 'Delete', 'dELETE', ' DELETE', 'DELETE ', ' DELETE ', 'DELET', 'DELETEE', 'DELETE account', '', '  ']) {
      expect(isTypedConfirmationValid(s)).toBe(false);
    }
  });
});
