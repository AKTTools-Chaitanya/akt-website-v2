import { NextResponse } from 'next/server';
import { listAddresses, addAddress, AddressUnavailableError } from '@/lib/addresses-api';
import { validatedSession } from '@/lib/session';
import { parse, addressBody } from '@/lib/validate';

/** Address book on the shared New-App react-api. Personalised — never cached. */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

const unauth = () => NextResponse.json({ ok: false, code: 'unauthorized' }, { status: 401, headers: NO_STORE });
function fail(e: unknown) {
  const code = e instanceof AddressUnavailableError ? 'address_unavailable' : 'error';
  return NextResponse.json({ ok: false, code, message: 'Your addresses are temporarily unavailable.' }, { status: 502, headers: NO_STORE });
}

/** GET /api/addresses → the signed-in customer's addresses (api-user-addresses). */
export async function GET() {
  const session = await validatedSession();
  if (!session) return unauth();
  try {
    const addresses = await listAddresses(session.token, session.user.id);
    return NextResponse.json({ ok: true, data: { addresses } }, { status: 200, headers: NO_STORE });
  } catch (e) {
    return fail(e);
  }
}

/** POST /api/addresses → add an address (api-add-address), then re-list (the API returns status only). */
export async function POST(req: Request) {
  const session = await validatedSession();
  if (!session) return unauth();
  const v = parse(addressBody, await req.json().catch(() => ({})));
  if (!v.ok) return v.response;
  try {
    const r = await addAddress(session.token, session.user.id, v.value);
    if (!r.ok) {
      // Surface the backend's own content/validation message (e.g. unrecognised pincode, too-short address).
      return NextResponse.json({ ok: false, code: 'invalid_address', message: r.message || 'Could not save this address.' }, { status: 422, headers: NO_STORE });
    }
    const addresses = await listAddresses(session.token, session.user.id);
    return NextResponse.json({ ok: true, data: { addresses } }, { status: 200, headers: NO_STORE });
  } catch (e) {
    return fail(e);
  }
}
