import { NextResponse } from 'next/server';
import { resolvePincode, AddressUnavailableError } from '@/lib/addresses-api';
import { z } from 'zod';
import { parse } from '@/lib/validate';

/**
 * POST { pincode } → { state, city } via the shared `api-show-states` (New-App parity: the form
 * derives and locks the state/city from the pincode and blocks an unrecognised one). Public (the
 * endpoint is auth:false in the New App); still same-origin via middleware CSRF.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };
const body = z.object({ pincode: z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode.') });

export async function POST(req: Request) {
  const v = parse(body, await req.json().catch(() => ({})));
  if (!v.ok) return v.response;
  try {
    const hit = await resolvePincode(v.value.pincode);
    if (!hit) {
      return NextResponse.json({ ok: true, recognised: false }, { status: 200, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true, recognised: true, state: hit.state, city: hit.city }, { status: 200, headers: NO_STORE });
  } catch (e) {
    const code = e instanceof AddressUnavailableError ? 'unavailable' : 'error';
    return NextResponse.json({ ok: false, code, message: 'Could not check this pincode.' }, { status: 502, headers: NO_STORE });
  }
}
