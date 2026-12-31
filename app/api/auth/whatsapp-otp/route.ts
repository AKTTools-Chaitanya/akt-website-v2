import { NextResponse } from 'next/server';
import { sendOtpOnWhatsApp } from '@/lib/auth-api';
import { parse, sendOtpBody } from '@/lib/validate';

/**
 * POST { phone } → `api-otp-whatsapp`: sends the CURRENT code on WhatsApp too. Only a customer's tap calls this.
 * The backend owns every limit. The reply is one word, and never says whether the number has an account.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: Request) {
  const v = parse(sendOtpBody, await req.json().catch(() => ({})));
  if (!v.ok) return v.response;
  // nginx sets x-real-ip itself, so a visitor cannot choose it
  const result = await sendOtpOnWhatsApp(v.value.phone, req.headers.get('x-real-ip'));
  return NextResponse.json({ ok: result === 'sent', result }, { headers: NO_STORE });
}
