import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory cookie jar standing in for Next's httpOnly cookie store. `setLog` records the options of
// the last `.set()` so tests can inspect the real Set-Cookie attributes (path, maxAge, …).
const jar = new Map<string, string>();
const setLog: { last: { name: string; value: string; opts?: Record<string, unknown> } | null } = { last: null };
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k)! } : undefined),
    set: (k: string, v: string, opts?: Record<string, unknown>) => { jar.set(k, v); setLog.last = { name: k, value: v, opts }; },
    delete: (k: string) => { jar.delete(k); },
  }),
}));
// Mutable mocked config: a REAL 32-char secret by default (so effectiveSecret returns it directly).
vi.mock('../config', () => ({ config: { authCookieSecret: 'x'.repeat(32), cookieSecure: false } }));

import { config } from '../config';
import {
  basketKey, hashKey, contentsKey, newOrderRef, readIdentity, writeIdentity, clearIdentity, resolveIdentity,
  secretMisconfigured,
} from '../checkout-identity';

const BK = {
  lines: [{ pid: 11, qty: 2 }, { pid: 7, qty: 1 }],
  addressId: '59301', shippingId: 'standard:Delhivery', useWallet: true, couponId: '6637', serverGrandTotal: 900,
};
const UID = '227263';

beforeEach(() => { jar.clear(); config.authCookieSecret = 'x'.repeat(32); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe('basketKey + hashKey (F10)', () => {
  it('basketKey is stable regardless of line order', () => {
    expect(basketKey(BK)).toBe(basketKey({ ...BK, lines: [{ pid: 7, qty: 1 }, { pid: 11, qty: 2 }] }));
  });
  it('hashKey is a stable fingerprint: identical baskets hash identically, changes differ', () => {
    expect(hashKey(basketKey(BK))).toBe(hashKey(basketKey(BK)));
    expect(hashKey(basketKey({ ...BK, serverGrandTotal: 901 }))).not.toBe(hashKey(basketKey(BK)));
  });
  it('the cookie stores the HASH, not the raw basket key (no "l=" leak, bounded size)', () => {
    writeIdentity(resolveIdentity(BK, UID).identity, UID);
    const raw = jar.get('akt_checkout_identity')!;
    const payload = Buffer.from(raw.split('.')[0], 'base64url').toString('utf8');
    expect(payload).not.toContain('l='); // the raw basket key is not present
    expect(raw.length).toBeLessThan(600); // bounded regardless of cart size
  });
});

describe('contentsKey (AKT-WALLETHOLD) — wallet-hold resume fingerprint', () => {
  it('is stable regardless of line order', () => {
    expect(contentsKey(BK)).toBe(contentsKey({ ...BK, lines: [{ pid: 7, qty: 1 }, { pid: 11, qty: 2 }] }));
  });
  it('IGNORES the delivery selection: a different address or courier yields the SAME key', () => {
    // This is the whole point — the held wallet survives a re-resolved address/courier on return.
    // Typed variables (not inline literals) so the delivery fields are carried but structurally ignored.
    const diffAddr: typeof BK = { ...BK, addressId: '99999' };
    const diffCourier: typeof BK = { ...BK, shippingId: 'fast:SomethingElse' };
    const walletOff: typeof BK = { ...BK, useWallet: false };
    expect(contentsKey(diffAddr)).toBe(contentsKey(BK));
    expect(contentsKey(diffCourier)).toBe(contentsKey(BK));
    expect(contentsKey(walletOff)).toBe(contentsKey(BK));
  });
  it('CHANGES when what is ordered or its price changes (lines, coupon, grand total)', () => {
    const moreQty: typeof BK = { ...BK, lines: [{ pid: 11, qty: 3 }, { pid: 7, qty: 1 }] };
    const diffCoupon: typeof BK = { ...BK, couponId: '9999' };
    const diffTotal: typeof BK = { ...BK, serverGrandTotal: 901 };
    expect(contentsKey(moreQty)).not.toBe(contentsKey(BK));
    expect(contentsKey(diffCoupon)).not.toBe(contentsKey(BK));
    expect(contentsKey(diffTotal)).not.toBe(contentsKey(BK));
    // a coupon present vs absent must also differ (built via the input type to allow null)
    expect(contentsKey({ lines: BK.lines, couponId: null, serverGrandTotal: BK.serverGrandTotal }))
      .not.toBe(contentsKey(BK));
  });
  it('differs from the full basketKey fingerprint (it is a distinct, coarser key)', () => {
    expect(contentsKey(BK)).not.toBe(hashKey(basketKey(BK)));
  });
});

describe('newOrderRef', () => {
  it('is web-namespaced, idempotency-regex-safe, and unique', () => {
    const ref = newOrderRef();
    expect(ref.startsWith('web1-')).toBe(true);
    expect(/^[A-Za-z0-9._:-]{8,64}$/.test(ref)).toBe(true);
    expect(newOrderRef()).not.toBe(newOrderRef());
  });
});

describe('F1 — secret fail-closed (dev fallback ONLY in local development)', () => {
  it('signs and round-trips with a real secret (any NODE_ENV)', () => {
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1' }, UID);
    expect(readIdentity(UID)?.orderId).toBe('O1');
  });

  // Non-development environments MUST fail closed without a real secret: production, staging, unset.
  for (const env of ['production', 'staging', 'UNSET'] as const) {
    it(`${env} NODE_ENV + missing secret → fails closed (not signed, not trusted, flagged)`, () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.stubEnv('NODE_ENV', env === 'UNSET' ? '' : env);
      config.authCookieSecret = '';
      expect(secretMisconfigured()).toBe(true);
      writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1' }, UID);
      expect(jar.has('akt_checkout_identity')).toBe(false); // not signed
      expect(readIdentity(UID)).toBeNull();                 // not trusted
    });
  }

  it('PRODUCTION + the dev fallback VALUE → still fails closed', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('NODE_ENV', 'production');
    config.authCookieSecret = 'dev-only-insecure-secret';
    expect(secretMisconfigured()).toBe(true);
  });

  it('PRODUCTION + too-short secret → fails closed', () => {
    vi.stubEnv('NODE_ENV', 'production');
    config.authCookieSecret = 'short';
    expect(secretMisconfigured()).toBe(true);
  });

  it('PRODUCTION + a valid secret → usable (not misconfigured)', () => {
    vi.stubEnv('NODE_ENV', 'production');
    config.authCookieSecret = 'z'.repeat(32);
    expect(secretMisconfigured()).toBe(false);
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1' }, UID);
    expect(readIdentity(UID)?.orderId).toBe('O1');
  });

  it('local DEVELOPMENT + no secret → usable via the explicit dev fallback', () => {
    vi.stubEnv('NODE_ENV', 'development');
    config.authCookieSecret = '';
    expect(secretMisconfigured()).toBe(false);
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1' }, UID);
    expect(readIdentity(UID)?.orderId).toBe('O1');
  });

  it('a cookie signed under one secret is NOT trusted under another (no insecure-signature fallback)', () => {
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1' }, UID);
    config.authCookieSecret = 'y'.repeat(32); // rotate
    expect(readIdentity(UID)).toBeNull();
  });
});

describe('F7 — clearIdentity deletes with the root path (real Set-Cookie options)', () => {
  it('emits a deletion with path "/", maxAge 0 and httpOnly, and actually clears it', () => {
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1' }, UID);
    setLog.last = null;
    clearIdentity();
    // Read via a cast: the mock reassigns setLog.last inside clearIdentity(), which TS flow-analysis
    // cannot see after the explicit `= null` above.
    const d = setLog.last as unknown as { name: string; value: string; opts: Record<string, unknown> };
    expect(d.name).toBe('akt_checkout_identity');
    expect(d.value).toBe('');
    expect(d.opts.path).toBe('/');        // matches the write path → clears the root cookie
    expect(d.opts.maxAge).toBe(0);         // immediate expiry
    expect(d.opts.httpOnly).toBe(true);
    expect(readIdentity(UID)).toBeNull();
  });
});

describe('F7 — expiry + session binding + tamper', () => {
  it('rejects an expired identity even if the cookie is replayed', () => {
    const t0 = 1_000_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(t0);
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1' }, UID);
    vi.spyOn(Date, 'now').mockReturnValue(t0 + 2 * 60 * 60 * 1000 + 1); // just past the 2h expiry
    expect(readIdentity(UID)).toBeNull();
  });
  it('binds to the user: a different uid is rejected, the right one passes, no-uid read is unbound', () => {
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1' }, UID);
    expect(readIdentity('999')).toBeNull();
    expect(readIdentity(UID)?.orderId).toBe('O1');
    expect(readIdentity()?.orderId).toBe('O1');
  });
  it('rejects a tampered payload (constant-time signature check)', () => {
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'MINE' }, UID);
    const [, mac] = jar.get('akt_checkout_identity')!.split('.');
    const forged = Buffer.from(JSON.stringify({ key: 'k', ref: 'web1-x-abc', orderId: 'VICTIM', uid: UID, exp: Date.now() + 1e6 }), 'utf8').toString('base64url');
    jar.set('akt_checkout_identity', `${forged}.${mac}`);
    expect(readIdentity(UID)).toBeNull();
  });
  it('clears the identity', () => {
    writeIdentity({ key: 'k', ref: 'r12345678' }, UID);
    clearIdentity();
    expect(readIdentity(UID)).toBeNull();
  });
  it('does NOT persist a payment_session_id (F2): no session id field is written', () => {
    // Even if a caller passed one, the type has no field; assert the stored payload has none.
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1', walletAmount: 500, orderAmount: 400 }, UID);
    const payload = Buffer.from(jar.get('akt_checkout_identity')!.split('.')[0], 'base64url').toString('utf8');
    expect(payload).not.toMatch(/session/i);
  });
});

describe('AKT-SELRESTORE — raw addressId + shippingId are recorded for on-entry restore', () => {
  it('round-trips the raw selection unchanged (both are read back)', () => {
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1', addressId: '59301', shippingId: 'standard:Delhivery' }, UID);
    const id = readIdentity(UID)!;
    expect(id.addressId).toBe('59301');
    expect(id.shippingId).toBe('standard:Delhivery');
  });
  it('are RECORD-ONLY: they do not enter the hashed key, so two refs with different stored ids key identically', () => {
    // basketKey (the hashed key) already encodes address/shipping via its own inputs; the raw fields
    // are a separate record and must never alter the fingerprint.
    const a = resolveIdentity(BK, UID).identity.key;
    const b = resolveIdentity(BK, UID).identity.key;
    expect(a).toBe(b);
    // and writing raw ids does not change what the key is compared against on resolve:
    writeIdentity({ ...resolveIdentity(BK, UID).identity, orderId: 'O1', wallet: true, walletAmount: 500, addressId: '59301', shippingId: 'standard:Delhivery' }, UID);
    expect(resolveIdentity({ ...BK, useWallet: false }, UID).sameBasket).toBe(true);
  });
  it('a legacy cookie without the fields reads them back as undefined (restore falls back to defaults)', () => {
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1' }, UID);
    const id = readIdentity(UID)!;
    expect(id.addressId).toBeUndefined();
    expect(id.shippingId).toBeUndefined();
  });
});

describe('AKT-GSTCALLER — raw GST invoice + caller are recorded for the resume prefill', () => {
  it('round-trips the GST company/number and the agent id unchanged (all read back)', () => {
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1', gstCompany: 'Acme Pvt Ltd', gstNumber: '07AACCA1234A1Z5', agentId: 'agent-42' }, UID);
    const id = readIdentity(UID)!;
    expect(id.gstCompany).toBe('Acme Pvt Ltd');
    expect(id.gstNumber).toBe('07AACCA1234A1Z5');
    expect(id.agentId).toBe('agent-42');
  });
  it('are RECORD-ONLY: GST and caller never enter the hashed key, so changing them keeps the same basket', () => {
    // GST and the caller change neither what is ordered nor its price, exactly like addressId/shippingId
    // above — they must not re-key the basket or the resumed order would be needlessly demoted.
    writeIdentity({ ...resolveIdentity(BK, UID).identity, orderId: 'O1', wallet: true, gstCompany: 'Acme', gstNumber: '07AACCA1234A1Z5', agentId: 'agent-42' }, UID);
    const r = resolveIdentity(BK, UID); // the live read carries NO gst/agent, yet the basket is unchanged
    expect(r.sameBasket).toBe(true);
    expect(r.identity.orderId).toBe('O1');
  });
  it('a legacy cookie without the fields reads them back as undefined (GST/caller start empty on resume)', () => {
    writeIdentity({ key: 'k', ref: 'web1-x-abc', orderId: 'O1' }, UID);
    const id = readIdentity(UID)!;
    expect(id.gstCompany).toBeUndefined();
    expect(id.gstNumber).toBeUndefined();
    expect(id.agentId).toBeUndefined();
  });
});

describe('F5 — AKT-WRESUME: resolveIdentity', () => {
  it('REUSES a wallet-funded order even when the live toggle reads OFF (does not invalidate)', () => {
    writeIdentity({ ...resolveIdentity(BK, UID).identity, orderId: 'O1', wallet: true, walletAmount: 500, orderAmount: 400 }, UID);
    // Same basket, but the UI toggle now appears disabled:
    const r = resolveIdentity({ ...BK, useWallet: false }, UID);
    expect(r.sameBasket).toBe(true);
    expect(r.identity.orderId).toBe('O1');
    expect(r.identity.walletAmount).toBe(500); // committed allocation available for restoration
  });
  it('MINTS fresh on a genuinely changed basket (qty, address, shipping, coupon, price)', () => {
    const seed = () => writeIdentity({ ...resolveIdentity(BK, UID).identity, orderId: 'O1', wallet: true, walletAmount: 500 }, UID);
    for (const change of [
      { lines: [{ pid: 11, qty: 3 }, { pid: 7, qty: 1 }] },
      { addressId: '59999' },
      { shippingId: 'fast:Borzo' },
      { couponId: null },
      { serverGrandTotal: 1000 },
    ]) {
      jar.clear(); seed();
      const r = resolveIdentity({ ...BK, ...change }, UID);
      expect(r.sameBasket).toBe(false);
      expect(r.identity.orderId).toBeUndefined();
    }
  });
  it('MINTS fresh on a terminal identity (does not resume a dead order)', () => {
    writeIdentity({ ...resolveIdentity(BK, UID).identity, orderId: 'O1', wallet: true, terminal: true }, UID);
    expect(resolveIdentity(BK, UID).sameBasket).toBe(false);
  });
  it('MINTS fresh for a DIFFERENT user (identity is user-bound)', () => {
    writeIdentity({ ...resolveIdentity(BK, UID).identity, orderId: 'O1', wallet: true }, UID);
    expect(resolveIdentity(BK, 'otheruser').sameBasket).toBe(false);
  });
  it('a wallet-OFF order stays same-basket when the toggle flips on (one-directional; allocation not forced)', () => {
    writeIdentity({ ...resolveIdentity({ ...BK, useWallet: false }, UID).identity, orderId: 'O1', wallet: false }, UID);
    const r = resolveIdentity({ ...BK, useWallet: true }, UID);
    expect(r.sameBasket).toBe(true);        // note persists (AKT-WRESUME comparison uses stored wallet)
    expect(r.identity.walletAmount).toBeUndefined(); // but no allocation is force-restored
  });
});

/**
 * B2 — "Continue payment" must NOT create a duplicate order (2026-12-24). The form CTA resumes via the
 * place route's same-ref idempotency (sessions are in-memory only, F2, so there is nothing else to re-open
 * from a cold form). The one way that produced duplicates: the resume re-applies the committed wallet, and
 * an order TERMINATED by a Back/close (B1) can no longer be matched → a fresh client_order_ref is minted.
 * These lock the contract: a resumable (non-terminal) order with the wallet re-applied keeps its ref, and
 * the ONLY thing that forces a fresh ref is the order having been made terminal — which the B1 fix prevents
 * on a mere close/return. See lib/__tests__/payment-flow.test.ts (reconcileOnClose) for the B1 side.
 */
describe('B2 — Continue payment reuses the SAME order/ref (no duplicate on resume)', () => {
  it('a resumable (ACTIVE) order with the wallet RE-APPLIED on resume keeps its ref → NO new order', () => {
    // Original order placed wallet-OFF (payable ₹900); on resume loadSummary re-applies the committed wallet.
    const original = { ...resolveIdentity({ ...BK, useWallet: false }, UID).identity, orderId: 'O1', wallet: false };
    writeIdentity(original, UID);
    const resumed = resolveIdentity({ ...BK, useWallet: true }, UID); // the CTA re-places with the live (re-applied) toggle
    expect(resumed.sameBasket).toBe(true);
    expect(resumed.identity.ref).toBe(original.ref);   // SAME client_order_ref → backend returns the same order
    expect(resumed.identity.orderId).toBe('O1');       // resumes O1, never mints O2
  });

  it('a fresh ref is minted ONLY when the order was made terminal (the old B1 terminate-on-close)', () => {
    const original = { ...resolveIdentity(BK, UID).identity, orderId: 'O1', wallet: true, terminal: true };
    writeIdentity(original, UID);
    const resumed = resolveIdentity(BK, UID);
    expect(resumed.sameBasket).toBe(false);
    expect(resumed.identity.ref).not.toBe(original.ref); // a terminated order cannot be resumed → duplicate
    // The B1 fix (reconcileOnClose) keeps a closed-but-payable order ACTIVE, so this terminal→mint path is
    // not reached by a plain Back/close, which is what eliminated the duplicate orders in practice.
  });
});
