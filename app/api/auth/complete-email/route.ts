import { NextResponse } from 'next/server';
import { completeEmail } from '@/lib/auth-api';
import { setAuthToken } from '@/lib/auth';
import { getOrCreateDeviceId } from '@/lib/device';
import { parse, completeEmailBody } from '@/lib/validate';

/**
 * POST { phone, email } → shared react-api `api-verify-email-phone-otp`. The email-gate completion
 * for a new customer: no OTP code (the backend remembers the prior verify). On success we store the
 * RAW token and the backend migrates the guest cart using the same device_id.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: Request) {
  const v = parse(completeEmailBody, await req.json().catch(() => ({})));
  if (!v.ok) return v.response;

  const deviceId = getOrCreateDeviceId();
  const r = await completeEmail(v.value.phone, v.value.email, deviceId);

  if (r.kind === 'signed_in') {
    setAuthToken(r.token);
    return NextResponse.json({ ok: true, user: r.user }, { status: 200, headers: NO_STORE });
  }
  return NextResponse.json(
    { ok: false, message: r.kind === 'failed' ? r.message : 'Could not complete sign-in. Please try again.' },
    { status: 400, headers: NO_STORE },
  );
}
