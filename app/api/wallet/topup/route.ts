import { NextRequest, NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { createTopup, WalletUnavailableError } from '@/lib/wallet-api';
import { parse, walletTopupBody } from '@/lib/validate';

/**
 * Start a wallet top-up — api-add-wallet. This writes a status=0 (unsettled) wallet row and mints a
 * Cashfree order; it does NOT debit or credit the wallet (only a verified PAID settles the row). The
 * browser opens the returned payment session with the Cashfree Web SDK, then verifies via
 * /api/wallet/topup/status. The amount is the ONLY input; the backend owns everything else.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in to add money.' }, { status: 401, headers: NO_STORE });

  const parsed = parse(walletTopupBody, await req.json().catch(() => ({})));
  if (!parsed.ok) return parsed.response;

  try {
    const { orderId, paymentSessionId } = await createTopup(session.token, String(session.user.id), parsed.value.amount);
    // The payment_session_id is returned to the browser (it needs it to open the SDK) but never
    // persisted. The top-up is unsettled until /api/wallet/topup/status reports PAID.
    return NextResponse.json({ ok: true, data: { order_id: orderId, payment_session_id: paymentSessionId } }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof WalletUnavailableError) return NextResponse.json({ ok: false, code: 'topup_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[wallet/topup]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'topup_unavailable', message: 'That top-up could not be started. Please try again.' }, { status: 502, headers: NO_STORE });
  }
}
