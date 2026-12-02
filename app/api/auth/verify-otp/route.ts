import { NextResponse } from 'next/server';
import { verifyOtp } from '@/lib/auth-api';
import { setAuthToken } from '@/lib/auth';
import { getOrCreateDeviceId } from '@/lib/device';
import { parse, verifyOtpBody } from '@/lib/validate';

/**
 * POST { phone, otp } → shared react-api `api-verify-otp`.
 *
 * The backend validates the OTP (single-use, expiring, attempt-capped) and either returns the
 * `app_access_token` — which we store RAW in the httpOnly cookie — or asks for an email
 * ("Please fill the email.", a NEW customer), which we pass back as `email_required` (not an error).
 *
 * We send the SAME `device_id` the guest cart uses, so the backend natively migrates the guest cart
 * (user_session → email) at login. The device id is never regenerated here.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: Request) {
  const raw = await req.json().catch(() => ({}));
  const v = parse(verifyOtpBody, { phone: raw?.phone, otp: raw?.otp ?? raw?.otp_code });
  if (!v.ok) return v.response;

  const deviceId = getOrCreateDeviceId();
  const r = await verifyOtp(v.value.phone, v.value.otp, deviceId);

  if (r.kind === 'signed_in') {
    setAuthToken(r.token); // RAW app_access_token → httpOnly cookie; never reaches browser JS
    return NextResponse.json({ ok: true, user: r.user }, { status: 200, headers: NO_STORE });
  }
  if (r.kind === 'email_required') {
    // Not a failure — a new customer must add an email to finish. No cookie is set yet.
    return NextResponse.json({ ok: true, email_required: true }, { status: 200, headers: NO_STORE });
  }
  return NextResponse.json({ ok: false, message: r.message }, { status: 401, headers: NO_STORE });
}
