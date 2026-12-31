import { NextResponse } from 'next/server';
import { resendOtp } from '@/lib/auth-api';
import { parse, sendOtpBody } from '@/lib/validate';

/** POST { phone } → shared react-api `api-resend-otp`. Same backend throttle/cooldown as send. */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: Request) {
  const v = parse(sendOtpBody, await req.json().catch(() => ({})));
  if (!v.ok) return v.response;

  const r = await resendOtp(v.value.phone);
  if (!r.ok) {
    return NextResponse.json(
      { ok: false, message: r.message || 'Could not resend OTP. Please try again.', ...(r.retryAfterSec != null ? { retryAfterSec: r.retryAfterSec } : {}) },
      { status: r.networkError ? 502 : 400, headers: NO_STORE },
    );
  }
  return NextResponse.json({ ok: true, resendAfterSec: r.resendAfterSec, whatsapp: r.whatsapp }, { status: 200, headers: NO_STORE });
}
