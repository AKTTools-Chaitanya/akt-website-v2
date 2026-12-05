import { NextRequest, NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { walletHistory, HISTORY_PAGE_SIZE, WalletUnavailableError } from '@/lib/wallet-api';

/**
 * Wallet transaction history — one page of ledger rows (newest first) from api-user-wallets. Paging is
 * driven by `has_more` ("this page came back full"), not the server's total_pages. Labels/signs are
 * derived server-side from the ledger's OWN columns (lib/wallet-domain). `cashfree_payment_session_id`
 * is never surfaced. This endpoint's own settled total is NOT used as the balance.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const pageRaw = Number(req.nextUrl.searchParams.get('page') ?? '1');
  const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;

  try {
    const { transactions, hasMore } = await walletHistory(session.token, String(session.user.id), page, HISTORY_PAGE_SIZE);
    return NextResponse.json({ ok: true, data: { transactions, has_more: hasMore, page } }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof WalletUnavailableError) return NextResponse.json({ ok: false, code: 'wallet_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[wallet/history]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'wallet_unavailable', message: 'Your wallet history could not be loaded.' }, { status: 502, headers: NO_STORE });
  }
}
