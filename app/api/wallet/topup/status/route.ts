import { NextRequest, NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { topupStatus, userOwnsWalletOrder, WalletUnavailableError } from '@/lib/wallet-api';
import { classifyTopupState } from '@/lib/wallet-domain';
import { parse, walletStatusBody } from '@/lib/validate';

/**
 * Verify a wallet top-up — the SOLE authority on success. api-cashfree-payment-status is auth-exempt at
 * the backend, so this route gates OWNERSHIP first: the order must appear in THIS token owner's wallet
 * rows (token-scoped, AKT-IDOR), so a browser cannot probe another customer's top-up.
 *
 * Outcome mapping (classifyTopupState): PAID → paid; ''/ACTIVE → pending; anything else → failed. An
 * inconclusive OR unreadable status stays PENDING — a top-up is NEVER reported Failed on an inconclusive
 * verification, and nothing is debited/reversed here.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const parsed = parse(walletStatusBody, await req.json().catch(() => ({})));
  if (!parsed.ok) return parsed.response;
  const orderId = parsed.value.order_id;

  try {
    const owns = await userOwnsWalletOrder(session.token, String(session.user.id), orderId);
    if (!owns) return NextResponse.json({ ok: false, code: 'forbidden', message: 'This top-up is not in your wallet.' }, { status: 403, headers: NO_STORE });

    const { state } = await topupStatus(orderId);
    const outcome = classifyTopupState(state); // 'paid' | 'pending' | 'failed'
    return NextResponse.json({ ok: true, data: { outcome, order_status: state } }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof WalletUnavailableError) {
      // An unreadable status is NOT a failure — report pending so the UI keeps the top-up resumable.
      return NextResponse.json({ ok: true, data: { outcome: 'pending', order_status: '' } }, { headers: NO_STORE });
    }
    console.error('[wallet/topup/status]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: true, data: { outcome: 'pending', order_status: '' } }, { headers: NO_STORE });
  }
}
