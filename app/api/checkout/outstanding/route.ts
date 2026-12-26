import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { readIdentity } from '@/lib/checkout-identity';

/**
 * Outstanding checkout selection — AKT-SELRESTORE.
 *
 * Returns the RAW selection (delivery address id, courier id, wallet) that an OUTSTANDING,
 * non-terminal order was placed with, or null. The web Checkout calls this ONCE on entry so a return
 * from the Cashfree redirect re-presents the SAME basket the order was placed with, instead of
 * reverting to the default address + default courier. That reversion is what breaks same-basket
 * matching in /api/checkout/summary (the basketKey includes address + courier), which then drops the
 * committed wallet. The New App never loses this: its native Checkout screen stays mounted across the
 * UPI round-trip, so its in-memory address/courier still match on return.
 *
 * SAFETY / SCOPE:
 *   - READ-ONLY. It reads the signed, httpOnly identity cookie (bound to this user, F7) and returns
 *     non-secret ids the customer already owns. It creates/releases no hold, places no order, prices
 *     nothing — the summary and place routes remain the sole money authorities.
 *   - DEFECT A (selection restore decoupled from resumability): a TERMINAL order still returns its
 *     SELECTION facts (address, courier, agent, GST, wallet intent, billing) so the customer's choices
 *     repopulate the one Checkout screen — but with `resumable:false` and `order_id:null`, so the page
 *     treats it as a FRESH checkout (no "Continue payment", no session reuse) and the next place mints a
 *     fresh client_order_ref (resolveIdentity already mints fresh for a terminal identity). The terminal
 *     ORDER is never resumed; only the customer's still-valid SELECTIONS are restored. A missing identity
 *     or an identity with no order yet still returns null (nothing to restore).
 *   - `readIdentity(uid)` already rejects an expired, wrong-user, tampered or unsigned-env cookie.
 *   - The client still VALIDATES the returned addressId against the live address book before applying
 *     it (a since-deleted address must not be force-selected); summary independently recomputes the
 *     wallet. This endpoint only hands back what to pre-select.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const id = readIdentity(String(session.user.id));
  // No identity or no order under it yet → nothing to restore (start fresh).
  if (!id || !id.orderId) {
    return NextResponse.json({ ok: true, data: null }, { headers: NO_STORE });
  }
  // DEFECT A: a terminal order's SELECTIONS are still restored, but it is NOT resumable — `order_id` is
  // nulled so the page never shows "Continue payment" or reuses the dead order/session, and the next place
  // mints a fresh client_order_ref (resolveIdentity mints fresh for a terminal identity). A non-terminal
  // order carries its `order_id`, so the page keeps the resumable "Continue payment" behaviour UNCHANGED.
  const resumable = id.terminal !== true;
  return NextResponse.json(
    {
      ok: true,
      data: {
        order_id: resumable ? id.orderId : null,
        resumable,
        address_id: id.addressId ?? null,
        shipping_id: id.shippingId ?? null,
        wallet: id.wallet === true,
        // AKT-GSTCALLER: the GST invoice + caller this order was placed with, re-shown on resume so the
        // resumed checkout matches what the customer submitted. Record-only; both sections stay editable.
        gst_company: id.gstCompany ?? null,
        gst_number: id.gstNumber ?? null,
        agent_id: id.agentId ?? null,
        // AKT-BILLRESTORE (DEFECT B): the separate billing/second address, re-shown on resume. Null unless a
        // genuine separate billing was submitted. Client validates it against the live book before applying.
        billing_address_id: id.billingAddressId ?? null,
      },
    },
    { headers: NO_STORE },
  );
}
