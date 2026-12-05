import { NextRequest, NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { getOrCreateDeviceId } from '@/lib/device';
import { listAddresses } from '@/lib/addresses-api';
import { viewCheckout, courierCharges, toPaise, CheckoutUnavailableError } from '@/lib/checkout-api';
import type { ShippingOption } from '@/lib/cart-types';

/**
 * Delivery options — api-show-courier-charges for the selected address + the cart weight. The
 * backend owns the rates; changing the address re-runs this (the summary recalculates with the
 * chosen option). The `shippingrate` composite ("<charge>-<courier>") is rebuilt at submit time.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const addressId = (req.nextUrl.searchParams.get('address_id') ?? '').trim();
  if (!addressId) return NextResponse.json({ ok: false, code: 'invalid_input', message: 'Select a delivery address.' }, { status: 422, headers: NO_STORE });

  const deviceId = getOrCreateDeviceId();
  try {
    const [totals, addresses] = await Promise.all([viewCheckout(session.token, deviceId), listAddresses(session.token, session.user.id)]);
    const address = addresses.find((a) => String(a.id) === addressId);
    if (!address) return NextResponse.json({ ok: false, code: 'invalid_input', message: 'That address was not found.' }, { status: 422, headers: NO_STORE });

    const options = await courierCharges({ weightKg: totals.weightKg, pincode: address.pincode, address: address.address1, phone: session.user.phone || '' });
    const mapped: ShippingOption[] = options.map((o) => ({ id: o.id, name: o.courier, rate_paise: toPaise(o.charge), eta: o.eta }));
    return NextResponse.json({ ok: true, data: { options: mapped, serviceable: mapped.length > 0 } }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof CheckoutUnavailableError) return NextResponse.json({ ok: false, code: 'delivery_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[delivery/options]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'delivery_unavailable', message: 'Delivery options are temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
