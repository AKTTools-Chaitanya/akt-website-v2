import { NextResponse } from 'next/server';
import { listAddresses, setDefaultAddress, AddressUnavailableError } from '@/lib/addresses-api';
import { validatedSession } from '@/lib/session';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

const unauth = () => NextResponse.json({ ok: false, code: 'unauthorized' }, { status: 401, headers: NO_STORE });

/** POST /api/addresses/[id]/default → make this address the default (api-update-default-address), then re-list. */
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const session = await validatedSession();
  if (!session) return unauth();
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ ok: false, code: 'invalid_input', message: 'Invalid address.' }, { status: 422, headers: NO_STORE });
  try {
    const r = await setDefaultAddress(session.token, session.user.id, id);
    if (!r.ok) return NextResponse.json({ ok: false, code: 'error', message: r.message || 'Could not set the default address.' }, { status: 400, headers: NO_STORE });
    const addresses = await listAddresses(session.token, session.user.id);
    return NextResponse.json({ ok: true, data: { addresses } }, { status: 200, headers: NO_STORE });
  } catch (e) {
    const code = e instanceof AddressUnavailableError ? 'address_unavailable' : 'error';
    return NextResponse.json({ ok: false, code, message: 'Your addresses are temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
