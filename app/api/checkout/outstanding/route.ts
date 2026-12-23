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
 *   - Gated on `orderId` set AND not `terminal`: a terminal order must NOT be re-presented as
 *     resumable (its ref is retired on the next place), so we return null and the page starts fresh.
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
  // No identity, no order under it yet, or a terminal order → nothing to restore (start fresh).
  if (!id || !id.orderId || id.terminal === true) {
    return NextResponse.json({ ok: true, data: null }, { headers: NO_STORE });
  }
  return NextResponse.json(
    {
      ok: true,
      data: {
        order_id: id.orderId,
        address_id: id.addressId ?? null,
        shipping_id: id.shippingId ?? null,
        wallet: id.wallet === true,
        // AKT-GSTCALLER: the GST invoice + caller this order was placed with, re-shown on resume so the
        // resumed checkout matches what the customer submitted. Record-only; both sections stay editable.
        gst_company: id.gstCompany ?? null,
        gst_number: id.gstNumber ?? null,
        agent_id: id.agentId ?? null,
      },
    },
    { headers: NO_STORE },
  );
}
