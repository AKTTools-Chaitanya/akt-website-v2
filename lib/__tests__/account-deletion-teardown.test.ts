import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  runAccountDeletionTeardown,
  markAccountDeleted, readAccountDeleted, clearAccountDeleted,
  ACCOUNT_DELETED_KEY, ACCOUNT_DELETED_TTL_MS,
} from '../account-deletion-teardown';

/**
 * G3.7 Phase 3 teardown lifecycle — pure/injectable, so session invalidation + completion persistence
 * are proven without a DOM (the matrix's #19 session invalidation, #20 idempotent/repeated, #21 Back).
 */

describe('runAccountDeletionTeardown (session invalidation)', () => {
  it('clears the session (logout) THEN flips the cart to guest — in that order, once each', async () => {
    const order: string[] = [];
    const logout = vi.fn(async () => { order.push('logout'); });
    const refreshCart = vi.fn(async () => { order.push('refresh'); });
    await runAccountDeletionTeardown({ logout, refreshCart });
    expect(logout).toHaveBeenCalledTimes(1);
    expect(refreshCart).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['logout', 'refresh']); // logout first so the dead cookie is gone before resync
  });

  it('is best-effort: a failed logout still flips the cart and never throws (incomplete teardown self-heals)', async () => {
    const refreshCart = vi.fn(async () => {});
    await expect(
      runAccountDeletionTeardown({ logout: async () => { throw new Error('network'); }, refreshCart }),
    ).resolves.toBeUndefined();
    expect(refreshCart).toHaveBeenCalledTimes(1); // the backend already revoked the token; next read clears it
  });

  it('a failed cart refresh also never throws (completion is never blocked)', async () => {
    const logout = vi.fn(async () => {});
    await expect(
      runAccountDeletionTeardown({ logout, refreshCart: async () => { throw new Error('cart down'); } }),
    ).resolves.toBeUndefined();
    expect(logout).toHaveBeenCalledTimes(1);
  });
});

describe('completion marker (refresh / Back-Forward safety)', () => {
  function fakeStore() {
    const map = new Map<string, string>();
    return {
      map,
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => { map.set(k, v); },
      removeItem: (k: string) => { map.delete(k); },
    };
  }
  let store: ReturnType<typeof fakeStore>;
  beforeEach(() => { store = fakeStore(); });

  it('round-trips a confirmed-deletion mark within the window', () => {
    markAccountDeleted('DRF1', 1000, store);
    expect(readAccountDeleted(1000 + 1000, store)).toEqual({ ref: 'DRF1', at: 1000 });
  });

  it('returns null (and prunes) once the mark lapses past its TTL', () => {
    markAccountDeleted('DRF1', 1000, store);
    expect(readAccountDeleted(1000 + ACCOUNT_DELETED_TTL_MS, store)).toBeNull();
    expect(store.map.has(ACCOUNT_DELETED_KEY)).toBe(false);
  });

  it('rejects a clock-skew (negative age) mark and a malformed payload', () => {
    markAccountDeleted('DRF1', 5000, store);
    expect(readAccountDeleted(1000, store)).toBeNull(); // clock moved back
    store.map.set(ACCOUNT_DELETED_KEY, 'not json');
    expect(readAccountDeleted(1000, store)).toBeNull();
    store.map.set(ACCOUNT_DELETED_KEY, JSON.stringify({ ref: 'x', at: 'nope' }));
    expect(readAccountDeleted(1000, store)).toBeNull();
  });

  it('no mark → null; clear removes it', () => {
    expect(readAccountDeleted(1000, store)).toBeNull();
    markAccountDeleted('DRF1', 1000, store);
    clearAccountDeleted(store);
    expect(readAccountDeleted(1000, store)).toBeNull();
  });

  it('tolerates unavailable storage (null store) without throwing', () => {
    expect(() => markAccountDeleted('DRF1', 1000, null)).not.toThrow();
    expect(readAccountDeleted(1000, null)).toBeNull();
    expect(() => clearAccountDeleted(null)).not.toThrow();
  });
});
