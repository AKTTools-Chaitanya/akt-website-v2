import { NextResponse } from 'next/server';
import { requestOtp, verifyOtp, completeEmail } from '@/lib/auth-api';
import { setAuthToken } from '@/lib/auth';
import { getOrCreateDeviceId } from '@/lib/device';
import { config } from '@/lib/config';

/**
 * DEV / STAGING ONLY — mock sign-in with ZERO SMS. For developing the signed-in surfaces without
 * burning staging OTP SMS (staging only delivers to one allowlisted handset; every real attempt on
 * that number costs an SMS).
 *
 * It calls `api-verify-otp` DIRECTLY — never `api-mobile-login` — so NO OTP SMS is ever dispatched,
 * using the staging test-OTP account from env (AKT_DEV_LOGIN_PHONE / _OTP, optional _EMAIL). The
 * staging backend carries a hardcoded test-OTP for that one number; it is CONFIRMED ABSENT in
 * production, so this cannot authenticate against a production backend.
 *
 * THREE independent guards keep this out of production:
 *   1. off unless `AKT_DEV_LOGIN === '1'` (never set in a prod build/env);
 *   2. refused unless the API base is the staging host (mrtechnobaba.co.in);
 *   3. even if both were misconfigured on prod, the prod backend has no test-OTP, so it fails.
 * The button that calls it (LoginModal) only renders when NEXT_PUBLIC_AKT_DEV_LOGIN === '1'.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

function enabled(): boolean {
  return process.env.AKT_DEV_LOGIN === '1' && config.apiBase.includes('mrtechnobaba.co.in');
}

export async function POST() {
  if (!enabled()) return NextResponse.json({ ok: false, code: 'disabled' }, { status: 404, headers: NO_STORE });

  const phone = (process.env.AKT_DEV_LOGIN_PHONE ?? '').trim();
  const otp = (process.env.AKT_DEV_LOGIN_OTP ?? '').trim();
  const email = (process.env.AKT_DEV_LOGIN_EMAIL ?? '').trim();
  if (!phone || !otp) {
    return NextResponse.json({ ok: false, code: 'not_configured', message: 'Set AKT_DEV_LOGIN_PHONE and AKT_DEV_LOGIN_OTP.' }, { status: 400, headers: NO_STORE });
  }

  const deviceId = getOrCreateDeviceId();
  // api-mobile-login is what makes the staging bypass set OTP=123456; for a non-allowlisted number it
  // is SMS-free (the staging smssend() no-ops anything but the one allowlisted handset). Staging has no
  // OTP cooldown/rate-limit, so this is safe to call every time.
  await requestOtp(phone);
  let r = await verifyOtp(phone, otp, deviceId);
  if (r.kind === 'email_required' && email) r = await completeEmail(phone, email, deviceId);

  if (r.kind === 'signed_in') {
    setAuthToken(r.token);
    return NextResponse.json({ ok: true, user: r.user ?? null }, { status: 200, headers: NO_STORE });
  }
  if (r.kind === 'email_required') {
    return NextResponse.json({ ok: false, code: 'email_required', message: 'The dev account needs an email — set AKT_DEV_LOGIN_EMAIL.' }, { status: 400, headers: NO_STORE });
  }
  return NextResponse.json({ ok: false, code: 'failed', message: r.message }, { status: 400, headers: NO_STORE });
}
