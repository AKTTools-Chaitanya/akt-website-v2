import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { getOrCreateDeviceId } from '@/lib/device';
import { walletBalance, WalletUnavailableError } from '@/lib/wallet-api';
import { toPaise } from '@/lib/checkout-api';

/**
 * Wallet balance (spendable) — reads the HOLD-AWARE `wallet_amount` from api-view-checkout (= the
 * server's akt_app_wallet_available). It is NEVER summed in the browser and NEVER taken from the
 * wallet-history settled total. A zero balance is a real answer, not an error/empty.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const deviceId = getOrCreateDeviceId();
  try {
    const rupees = await walletBalance(session.token, deviceId);
    return NextResponse.json({ ok: true, data: { available_paise: toPaise(rupees) } }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof WalletUnavailableError) return NextResponse.json({ ok: false, code: 'wallet_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[wallet/balance]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'wallet_unavailable', message: 'Your wallet is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
