import { NextResponse } from 'next/server';
import { requestOtp } from '@/lib/auth-api';
import { parse, sendOtpBody } from '@/lib/validate';

/**
 * POST { phone } → shared react-api `api-mobile-login` sends the OTP. The backend owns all OTP
 * security (rate limit, 30s cooldown, expiry, attempt cap, single-use) — we add none here.
 * Enumeration-safe: we never reveal whether the phone maps to an account, and never echo an OTP.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: Request) {
  const v = parse(sendOtpBody, await req.json().catch(() => ({})));
  if (!v.ok) return v.response;

  const r = await requestOtp(v.value.phone);
  if (!r.ok) {
    // Surfaces the backend's own throttle message ("Please wait N seconds…") and the seconds it demands
    // (retryAfterSec) — so the client countdown reflects the server, not an assumed value. No identity leak.
    return NextResponse.json(
      { ok: false, message: r.message || 'Could not send OTP. Please try again.', ...(r.retryAfterSec != null ? { retryAfterSec: r.retryAfterSec } : {}) },
      { status: r.networkError ? 502 : 400, headers: NO_STORE },
    );
  }
  // resendAfterSec drives the client's resend countdown (L2) — derived from the backend's cooldown rules.
  return NextResponse.json({ ok: true, resendAfterSec: r.resendAfterSec, whatsapp: r.whatsapp }, { status: 200, headers: NO_STORE });
}
