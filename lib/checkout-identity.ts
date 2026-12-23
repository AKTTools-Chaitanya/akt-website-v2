import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { config } from './config';

/**
 * The website's CHECKOUT IDENTITY — the server-side mirror of the New App's checkoutIdentity.ts
 * (Phase 5A.2 restoration model). It is the `client_order_ref` that belongs to a BASKET (not a
 * screen visit), plus the durable facts a resumed checkout prices from.
 *
 * WHY. api-submit-checkout already refuses a second order for a repeated `client_order_ref`
 * (AKT-APPIDEM) and hands back the existing order + its ORIGINAL Cashfree session. So the ref must
 * be stable per basket. On return, the same basket reuses the same order, its wallet HOLD and its
 * coupon reservation — no sweeper wait, no manual reapplication.
 *
 * SECURITY (Phase 5B Group 1):
 *   - F1: the signing key must be a REAL secret. In production a missing/empty/default secret FAILS
 *     CLOSED — nothing is signed and no identity is trusted (the ownership gate denies rather than
 *     trusting a forgeable cookie). The dev-only fallback is NEVER used in production.
 *   - F2: the Cashfree `payment_session_id` is NOT persisted here (matching the New App, which keeps
 *     it in-memory only). It is re-fetched from the backend on resume (Group 2).
 *   - F7: the signed payload carries an `exp` and a `uid` binding. An expired or wrong-user cookie is
 *     rejected even if replayed. Integrity (signature) and authentication (the session) stay
 *     SEPARATE — a valid signature is never treated as proof the user is authenticated.
 *   - F10: the basket key is stored as a stable SHA-256 hash, so the cookie cannot grow with cart
 *     size. Identical baskets hash identically; any relevant change changes the hash.
 *
 * This cookie is httpOnly and holds no payment secret (ids, amounts, a key hash).
 */

const COOKIE = 'akt_checkout_identity';
const MAX_AGE_SECONDS = 2 * 60 * 60; // a checkout session; the order outlives it and is re-read on resume
const MAX_AGE_MS = MAX_AGE_SECONDS * 1000;
const REF_PREFIX = 'web1'; // website-distinct namespace; accepted by app_order_idempotency /^[A-Za-z0-9._:-]{8,64}$/
const DEV_FALLBACK = 'dev-only-insecure-secret'; // used ONLY outside production, and explicitly
const MIN_SECRET_LEN = 16;

export interface CheckoutIdentity {
  /** basketKey fingerprint: SHA-256 of the canonical basket key (F10). A basket change changes it. */
  key: string;
  /** client_order_ref, one per basket. */
  ref: string;
  /** the AKT order id created under this ref (set after submit). */
  orderId?: string;
  /** wallet SELECTION this ref was submitted with. */
  wallet?: boolean;
  /** wallet ALLOCATION this order reserved (rupees), derived from the SERVER order_amount (AKT-CFAMT). */
  walletAmount?: number;
  /**
   * AKT-SELRESTORE — the RAW delivery address id and courier option id submitted under this ref.
   *
   * RECORD-ONLY, exactly like the New App's `billing`/`gst`: these never enter the hashed `key`
   * (the key already encodes them through basketKey, one-way, so they cannot be read back from it).
   * They exist so a remounted web Checkout can RE-PRESENT the same basket on return from the Cashfree
   * redirect. The New App keeps address + courier in memory across the UPI round-trip (its native
   * screen never unmounts), so its basketKey still matches on return and the wallet stays applied.
   * The web page remounts and reverts to the DEFAULT address + default courier, so the key no longer
   * matches and the committed wallet is dropped. Restoring these on entry reconstructs the exact
   * selection the New App never loses — a UI-selection restore only; it changes no amount, order or
   * hold. Absent on any identity written before this release (restore then falls back to defaults).
   */
  addressId?: string;
  shippingId?: string | null;
  /**
   * AKT-GSTCALLER — the GST invoice + caller/agent this ref was submitted with, so a remounted Checkout
   * re-shows them on resume (the New App records `gst`/`billing` on its own checkout identity). RECORD-ONLY,
   * exactly like `addressId`/`shippingId`: GST and the caller change neither what is ordered nor its price,
   * so they NEVER enter the hashed `key` and change no amount, order or hold. Absent on identities written
   * before this release — the GST/caller sections then simply start empty on resume (the prior behaviour).
   */
  gstCompany?: string;
  gstNumber?: string;
  agentId?: string;
  /**
   * AKT-BILLRESTORE — the separate billing/second address id this order was placed with, so a remounted
   * Checkout re-shows it on return (DEFECT B). RECORD-ONLY exactly like `addressId`/`agentId`: billing is
   * invoice-only, changes neither what is ordered nor its price, so it NEVER enters the hashed `key` and
   * changes no amount/order/hold. Stored only when a GENUINE separate billing was submitted (different from
   * the delivery address). Absent on identities written before this release — billing then starts "same as
   * delivery" on resume (the prior behaviour).
   */
  billingAddressId?: string | null;
  /**
   * AKT-WALLETHOLD: the ORDER'S CONTENTS fingerprint (lines + coupon + price; NOT address/courier/wallet),
   * so a resumed checkout can re-display the HELD committed wallet even when the delivery selection did not
   * re-resolve byte-identically across the UPI round-trip. Record-only; never enters the hashed `key`, is
   * never used for minting, and changes no amount/order/hold. Absent on identities written before this
   * release (then the wallet restores through the full-basket path only, i.e. the pre-fix behaviour).
   */
  contentsKey?: string;
  /** the backend-authoritative Cashfree payable for this order (rupees) — server order_amount. */
  orderAmount?: number;
  /** set only on a CONFIRMED terminal verdict (Group 2); a terminal order fails same-basket restoration. */
  terminal?: boolean;
  /** F7: the authenticated user this identity is bound to. */
  uid?: string;
  /** F7: signed expiry (epoch ms). */
  exp?: number;
}

export interface BasketKeyInput {
  lines: Array<{ pid: number | string; qty: number }>;
  addressId: string;
  shippingId: string | null; // the selected courier option id, or null
  useWallet: boolean;
  couponId: string | null;   // used_coupon_id, or null
  serverGrandTotal: number;  // the server's grand total (rupees) — a price change re-keys
}

/**
 * The canonical basket string: sorted lines, address, delivery option, wallet-as-a-boolean, coupon
 * identity, and the server's grand total. GST and billing are EXCLUDED (they change neither what is
 * ordered nor its price). Hashed before storage (F10); exported raw for testing/derivation.
 */
export function basketKey(i: BasketKeyInput): string {
  const lines = [...i.lines].map((l) => `${l.pid}:${l.qty}`).sort().join(',');
  return [
    `l=${lines}`,
    `a=${i.addressId}`,
    `s=${i.shippingId ?? ''}`,
    `w=${i.useWallet ? 1 : 0}`,
    `c=${i.couponId ?? ''}`,
    `t=${i.serverGrandTotal}`,
  ].join('|');
}

/** F10: a stable, collision-resistant fingerprint of the canonical basket key. */
export function hashKey(canonical: string): string {
  return createHash('sha256').update(canonical).digest('base64url');
}

/**
 * AKT-WALLETHOLD — the ORDER'S CONTENTS fingerprint: what is ordered (lines) + the coupon + the price,
 * and DELIBERATELY nothing about the delivery selection (address, courier) or the wallet toggle.
 *
 * The committed wallet is HELD against the order on the backend regardless of which delivery address or
 * courier is shown, and `serverGrandTotal` already EXCLUDES shipping — so a resumed order's held wallet
 * must not be dropped from view just because the delivery selection failed to re-resolve byte-identically
 * across the UPI round-trip (a page reload re-resolves the courier id, which is pincode/tier-dependent,
 * and may re-select a different address). The full `basketKey` (which includes address + courier) still
 * governs order minting/idempotency UNCHANGED; this coarser key is used ONLY to decide whether the
 * same cart is being resumed, so the held wallet can be RE-DISPLAYED. It changes no hold, order or amount.
 */
export function contentsKey(i: Pick<BasketKeyInput, 'lines' | 'couponId' | 'serverGrandTotal'>): string {
  const lines = [...i.lines].map((l) => `${l.pid}:${l.qty}`).sort().join(',');
  return hashKey([`l=${lines}`, `c=${i.couponId ?? ''}`, `t=${i.serverGrandTotal}`].join('|'));
}

/** A website-distinct, idempotency-regex-safe ref: web1-<base36 time>-<rand>. */
export function newOrderRef(): string {
  return `${REF_PREFIX}-${Date.now().toString(36)}-${randomBytes(5).toString('hex')}`;
}

/* ----------------------------------------------------------------------------- the signing secret */

/**
 * F1: the effective signing secret, or null when none is safe to use. A real secret must be present
 * AND not the dev fallback AND long enough. Outside production the explicit dev fallback is allowed
 * so local/staging dev keeps working; in production, null means FAIL CLOSED.
 */
function effectiveSecret(): string | null {
  const s = (config.authCookieSecret ?? '').trim();
  if (s && s !== DEV_FALLBACK && s.length >= MIN_SECRET_LEN) return s; // a real secret — any environment
  // The explicit dev fallback is permitted ONLY in genuine local development (`next dev` →
  // NODE_ENV='development'). Production, staging, test, an UNSET NODE_ENV, or any other value fails
  // closed (null) without a real secret — a non-development deployment can never silently sign with
  // the public fallback. (Staging + prod containers run NODE_ENV=production; see the staging audit.)
  if (process.env.NODE_ENV === 'development') return DEV_FALLBACK;
  return null;
}

/**
 * True when checkout-identity signing cannot be done safely — no real secret AND not genuine local
 * development (so: production, staging, an unset/unexpected NODE_ENV, …). Checkout placement gates
 * on this and fails closed; `effectiveSecret()` returns null in exactly these cases.
 */
export function secretMisconfigured(): boolean {
  return effectiveSecret() === null;
}

let warnedMissingSecret = false;
function warnMissingSecretOnce(): void {
  if (warnedMissingSecret) return;
  warnedMissingSecret = true;
  // Never log the secret itself — only that it is missing/invalid.
  console.error(
    '[checkout-identity] FATAL CONFIG: AUTH_COOKIE_SECRET is missing, empty, the dev fallback, or shorter than ' +
      `${MIN_SECRET_LEN} chars outside local development (NODE_ENV!='development'). Checkout identity is ` +
      'DISABLED (fail-closed): order placement is refused and resume/ownership are unavailable until a real secret is set.',
  );
}

/* ----------------------------------------------------------------------------- signed cookie I/O */

function sign(payload: string, key: string): string {
  return createHmac('sha256', key).update(payload).digest('base64url');
}

function encode(id: CheckoutIdentity): string | null {
  const key = effectiveSecret();
  if (!key) return null; // fail closed — do not sign with an unsafe key
  const payload = Buffer.from(JSON.stringify(id), 'utf8').toString('base64url');
  return `${payload}.${sign(payload, key)}`;
}

function decode(cookieValue: string, now: number): CheckoutIdentity | null {
  const key = effectiveSecret();
  if (!key) return null; // fail closed — never trust a cookie we cannot safely verify
  const dot = cookieValue.lastIndexOf('.');
  if (dot <= 0) return null;
  const payload = cookieValue.slice(0, dot);
  const mac = cookieValue.slice(dot + 1);
  const expected = sign(payload, key);
  try {
    const a = Buffer.from(mac);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null; // constant-time
  } catch {
    return null;
  }
  let obj: unknown;
  try {
    obj = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object') return null;
  const o = obj as Record<string, unknown>;
  if (typeof o.key !== 'string' || typeof o.ref !== 'string') return null;
  // F7: reject expired, and reject any legacy cookie with no expiry (do not trust an unbounded one).
  if (typeof o.exp !== 'number' || o.exp <= now) return null;
  return o as unknown as CheckoutIdentity;
}

/**
 * Read the signed checkout identity for this session, or null (absent / tampered / expired /
 * unsigned-env / wrong user). When `expectedUid` is given, the identity must be bound to that user.
 */
export function readIdentity(expectedUid?: string): CheckoutIdentity | null {
  const raw = cookies().get(COOKIE)?.value;
  const id = raw ? decode(raw, Date.now()) : null;
  if (!id) return null;
  if (expectedUid !== undefined && id.uid !== expectedUid) return null; // F7: session binding
  return id;
}

/**
 * Persist the identity (signed, httpOnly) bound to `uid`, with a fresh expiry. Fails closed when no
 * real secret is configured in production (logs a clear config error, writes nothing).
 */
export function writeIdentity(id: CheckoutIdentity, uid: string): void {
  const value = encode({ ...id, uid, exp: Date.now() + MAX_AGE_MS });
  if (!value) {
    warnMissingSecretOnce();
    return; // fail closed
  }
  cookies().set(COOKIE, value, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  });
}

/**
 * AKT-TERMUI (New-App parity) — FLAG the stored identity terminal after a BACKEND-AUTHORITATIVE
 * verdict that the order can never be paid. The New App's `markIdentityTerminal`
 * (features/checkout/CheckoutContext.tsx) with the same three narrowing guards:
 *   - an identity must exist and be bound to this user;
 *   - the verdict's orderId must equal the stored `orderId` — so a late reply about a REPLACED order
 *     can never condemn its replacement;
 *   - already-terminal is a no-op (idempotent).
 *
 * It FLAGS, it does not clear: clearing would mint a fresh ref on the next Pay and (via the backend's
 * idempotency) risk a second order. Flagging is enough — `resolveIdentity` below already mints a fresh
 * ref for a terminal identity, so the next same-basket checkout starts a brand-new, payable order.
 *
 * CALLERS (both server-side, ownership-gated, backend-authoritative — never a client claim):
 *   - /api/payment/status, when the gateway order status is TERMINATED or EXPIRED (the New App's
 *     `gatewayTerminal`/`gatewayUnpayable`);
 *   - /api/checkout/dropped, when the drop endpoint's own independent re-read returns `order_terminal`.
 * PAID is NEVER passed here (a paid order is not terminal), so a PAID order is never flagged.
 *
 * Returns true iff it flagged (an identity existed, matched, and was not already terminal).
 */
export function markIdentityTerminal(orderId: string, uid: string): boolean {
  const existing = readIdentity(uid);
  if (!existing || existing.orderId !== orderId || existing.terminal === true) return false;
  writeIdentity({ ...existing, terminal: true }, uid);
  return true;
}

export function clearIdentity(): void {
  // F7: delete with an EXPLICIT path '/' matching writeIdentity, so the browser clears the
  // root-scoped cookie. A pathless `cookies().delete(name)` defaults to the request directory (e.g.
  // /api/auth on logout) and would leave the '/'-scoped cookie in place. Mirrors the write's
  // httpOnly/secure/sameSite; the guest `akt_device` cookie is untouched.
  cookies().set(COOKIE, '', {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

/**
 * Resolve the ref + restoration facts for the CURRENT basket, bound to `uid`.
 *
 * F5 / AKT-WRESUME: the MATCH is computed with the STORED wallet selection when an outstanding order
 * exists, so a resumed order is not invalidated just because the live UI toggle reads differently.
 * A fresh ref is MINTED with the LIVE toggle (AKT-KEYSYNC: the stored key and the stored wallet are
 * built from the same allocation). A changed basket, a terminal order, or a wrong-user/expired
 * identity all mint fresh.
 */
export function resolveIdentity(input: BasketKeyInput, uid: string): { identity: CheckoutIdentity; sameBasket: boolean } {
  const existing = readIdentity(uid);
  const useWalletForKey = existing?.orderId && existing.wallet !== undefined ? existing.wallet : input.useWallet;
  const matchKey = hashKey(basketKey({ ...input, useWallet: useWalletForKey }));
  if (existing && existing.key === matchKey && existing.terminal !== true) {
    return { identity: existing, sameBasket: true };
  }
  const mintKey = hashKey(basketKey({ ...input, useWallet: input.useWallet }));
  return { identity: { key: mintKey, ref: newOrderRef() }, sameBasket: false };
}
