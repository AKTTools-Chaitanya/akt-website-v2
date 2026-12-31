import { NextResponse } from 'next/server';
import { z } from 'zod';
import { parse } from '@/lib/validate';
import { borzoPromise, checkDelivery, courierWeight, mayAsk, savedAnswer } from '@/lib/delivery-check';

/**
 * POST { pincode, weight } → { ok, result: 'yes' | 'unknown-pincode' | 'none', city?, normal?, borzo? }. No sign-in and no
 * customer details. A failed check answers ok:false, never "no delivery". Same-origin via middleware.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };
const body = z.object({
  pincode: z.string().regex(/^\d{6}$/, 'Please enter all 6 digits.'),
  weight: z.number().finite().min(0).max(2000).catch(0),
});

export async function POST(req: Request) {
  const v = parse(body, await req.json().catch(() => ({})));
  if (!v.ok) return v.response;
  const { pincode } = v.value;
  const kg = courierWeight(v.value.weight);
  // nginx sets x-real-ip itself, so a visitor cannot choose it. "?" keeps it apart from the site total.
  if (!savedAnswer(pincode, kg) && !mayAsk(req.headers.get('x-real-ip') || '?')) {
    return NextResponse.json({ ok: false, code: 'too_many' }, { status: 429, headers: NO_STORE });
  }
  try {
    const answer = await checkDelivery(pincode, kg);
    // The time is worked out now, never saved: an answer from 11:55 must not say "today" at 12:05.
    return NextResponse.json({ ok: true, ...answer, ...(answer.result === 'yes' && { borzo: answer.borzo && borzoPromise(answer.borzo, Date.now()) }) }, { headers: NO_STORE });
  } catch (e) {
    console.error('[delivery/check]', e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false, code: 'unavailable' }, { status: 502, headers: NO_STORE });
  }
}
