import { NextResponse } from 'next/server';
import { listAddresses, updateAddress, deleteAddress, AddressUnavailableError } from '@/lib/addresses-api';
import { validatedSession } from '@/lib/session';
import { parse, addressBody } from '@/lib/validate';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

const unauth = () => NextResponse.json({ ok: false, code: 'unauthorized' }, { status: 401, headers: NO_STORE });
function fail(e: unknown) {
  const code = e instanceof AddressUnavailableError ? 'address_unavailable' : 'error';
  return NextResponse.json({ ok: false, code, message: 'Your addresses are temporarily unavailable.' }, { status: 502, headers: NO_STORE });
}
function idOf(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : null;
}

/** PATCH /api/addresses/[id] → edit (api-update-address), then re-list. */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await validatedSession();
  if (!session) return unauth();
  const id = idOf(params.id);
  if (id === null) return NextResponse.json({ ok: false, code: 'invalid_input', message: 'Invalid address.' }, { status: 422, headers: NO_STORE });
  const v = parse(addressBody, await req.json().catch(() => ({})));
  if (!v.ok) return v.response;
  try {
    const r = await updateAddress(session.token, session.user.id, id, v.value);
    if (!r.ok) return NextResponse.json({ ok: false, code: 'invalid_address', message: r.message || 'Could not update this address.' }, { status: 422, headers: NO_STORE });
    const addresses = await listAddresses(session.token, session.user.id);
    return NextResponse.json({ ok: true, data: { addresses } }, { status: 200, headers: NO_STORE });
  } catch (e) {
    return fail(e);
  }
}

/** DELETE /api/addresses/[id] → remove (api-delete-address), then re-list. */
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await validatedSession();
  if (!session) return unauth();
  const id = idOf(params.id);
  if (id === null) return NextResponse.json({ ok: false, code: 'invalid_input', message: 'Invalid address.' }, { status: 422, headers: NO_STORE });
  try {
    const r = await deleteAddress(session.token, session.user.id, id);
    if (!r.ok) return NextResponse.json({ ok: false, code: 'error', message: r.message || 'Could not delete this address.' }, { status: 400, headers: NO_STORE });
    const addresses = await listAddresses(session.token, session.user.id);
    return NextResponse.json({ ok: true, data: { addresses } }, { status: 200, headers: NO_STORE });
  } catch (e) {
    return fail(e);
  }
}
