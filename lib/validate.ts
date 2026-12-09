import { z } from 'zod';
import { NextResponse } from 'next/server';

/**
 * One place to validate untrusted input at the BFF boundary. Every /api route that
 * takes a body parses it through a Zod schema here before it reaches the money service —
 * so malformed/hostile input is rejected early with a clean 422, and downstream code
 * receives typed, trusted values.
 *
 * NOTE: this is input-shape validation only. Prices, stock, discounts, wallet and totals
 * are ALWAYS recomputed server-side in storefront_v2 — the BFF never trusts client money.
 */

/** Parse `data` with `schema`. Returns a typed value or a ready-to-return 422 response. */
export function parse<T extends z.ZodTypeAny>(
  schema: T,
  data: unknown
): { ok: true; value: z.infer<T> } | { ok: false; response: NextResponse } {
  const r = schema.safeParse(data);
  if (r.success) return { ok: true, value: r.data };
  const first = r.error.issues[0];
  return {
    ok: false,
    response: NextResponse.json(
      { ok: false, code: 'invalid_input', message: first?.message ?? 'Invalid input', field: first?.path?.join('.') },
      { status: 422 }
    ),
  };
}

/* ------------------------------- shared field schemas ------------------------------- */

export const phoneSchema = z
  .string()
  .transform((s) => s.replace(/\D+/g, ''))
  .refine((s) => /^[6-9]\d{9}$/.test(s.length > 10 ? s.slice(-10) : s), 'Enter a valid 10-digit mobile number.')
  .transform((s) => (s.length > 10 ? s.slice(-10) : s));

export const otpSchema = z.string().regex(/^\d{4,8}$/, 'Enter the OTP sent to your phone.');

export const positiveIntSchema = z.number().int().positive();

/* ------------------------------- route body schemas ------------------------------- */

export const sendOtpBody = z.object({ phone: phoneSchema });
export const verifyOtpBody = z.object({ phone: phoneSchema, otp: otpSchema });

// Email-gate completion (new customer / no email on file). The backend remembers the prior OTP
// verification for a short window, so this step carries no OTP code — only phone + email.
export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.').max(190);
export const completeEmailBody = z.object({ phone: phoneSchema, email: emailSchema });

// Cart (P5.1) — client sends product + qty ONLY; never price.
export const addToCartBody = z.object({
  pid: positiveIntSchema,
  qty: z.number().int().min(1).max(9999),
});
export const updateCartBody = z.object({ qty: z.number().int().min(0).max(9999) });
export const applyCouponBody = z.object({ code: z.string().trim().min(1).max(64) });

// Dropped-transaction (D1): resolve a dropped Cashfree attempt. `order_id` is the AKT order id; the
// BFF additionally gates it against the session's signed checkout identity. V2 only ever sends
// RECONCILE (asserts nothing — the backend re-reads Cashfree), but the full contract is accepted.
export const droppedTxnBody = z.object({
  order_id: z.union([z.string(), z.number()]).transform(String).refine((s) => s.trim().length > 0, 'Missing order id.'),
  status: z.enum(['FAILED', 'USERDROPPED', 'RECONCILE']),
});
export const removeCouponBody = z.object({ used_coupon_id: z.union([z.string(), z.number()]).transform(String).refine((s) => s.length > 0, 'Missing coupon reference.') });

// Place order (P5B). The browser sends a SELECTION only — never a price. `total`/`shippingrate` are
// read back from the server at submit time. `idempotency_key` is advisory; the stable client_order_ref
// (per basket) is the real duplicate guard.
export const placeOrderBody = z.object({
  address_id: z.union([z.string(), z.number()]).transform(String).refine((s) => s.length > 0, 'Select a delivery address.'),
  shipping_method: z.string().trim().min(1).max(64),
  cart_hash: z.string().trim().max(128).optional(),
  use_wallet: z.boolean().optional().default(false),
  idempotency_key: z.string().trim().max(128).optional(),
  gst_number: z.string().trim().max(20).optional(),
  gst_company: z.string().trim().max(190).optional(),
  // The caller (agent) the customer credits for this order, sent as agent_id. Optional and never
  // preselected; omitted = no attribution (agent_id defaults to 0 server-side).
  agent_id: z.union([z.string(), z.number()]).transform(String).optional(),
  // A SAVED address id chosen as the billing address (invoice only), when it differs from delivery.
  // Omitted/empty = bill to the delivery address (the server stores NULL in the _ship columns — the
  // behaviour every order has had). The browser sends an id, never address strings; the route reads
  // the address off the token owner's own book.
  billing_address_id: z.union([z.string(), z.number()]).transform(String).optional(),
});

// Address (P5.3). State is derived server-side from the pincode; the client never sends it.
export const addressBody = z.object({
  name: z.string().trim().min(1).max(255),
  address1: z.string().trim().min(1).max(255),
  address2: z.string().trim().max(255).optional().default(''),
  city: z.string().trim().min(1).max(255),
  pincode: z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode.'),
  is_default: z.boolean().optional(),
  kind: z.string().trim().max(40).optional(), // Home / Shop / Office / Other (app_address_kind)
});

// Wishlist (G3.5). The browser sends only a product id; add/remove key on product_id, token-bound.
export const wishlistAddBody = z.object({ product_id: z.coerce.number().int().positive('Invalid product.') });

// Help & Support — create (G3.6 Phase 2). Multipart text fields (files validated separately). The
// browser never sends identity; subject is the issue label; order_id only when set.
export const supportCreateFields = z.object({
  category: z.string().trim().min(1, 'Choose a support category.').max(64),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1, 'Tell us what happened.').max(5000),
  order_id: z.string().trim().max(64).optional(),
});

// Wallet (G3.4 Step 3). The browser never sends a balance. Top-up amount is whole rupees; the shared
// backend validates only `amount: required`, so the real bounds live in lib/wallet-domain.ts and here
// at the BFF boundary (mirrors TOPUP_MIN/TOPUP_MAX).
export const walletTopupBody = z.object({
  amount: z.coerce.number().int('Enter a whole rupee amount.').min(1, 'Enter at least ₹1.').max(200000, 'You can add up to ₹2,00,000 at a time.'),
});
export const walletStatusBody = z.object({
  order_id: z.union([z.string(), z.number()]).transform(String).refine((s) => s.length > 0, 'Missing top-up reference.'),
});

// Help & Support — follow-up / reopen (G3.6 Phase 3). The ref is in the URL; the body carries only the
// action and the message (identity is derived server-side from the token). 2000-char cap mirrors the
// backend (api-support-follow-up / api-support-reopen).
export const supportMutationBody = z.object({
  action: z.enum(['follow-up', 'reopen']),
  message: z.string().trim().min(1, 'Please add a message.').max(2000, 'Please keep your message under 2000 characters.'),
});

// Account deletion — confirm (G3.7 Phase 2). Body carries ONLY the server reference + the OTP. The
// typed "DELETE" safeguard is client-only and is NEVER sent. Identity is derived from the token.
export const accountDeletionConfirmBody = z.object({
  deletion_ref: z.string().trim().min(1, 'Missing request reference.').max(64),
  otp: otpSchema,
});
