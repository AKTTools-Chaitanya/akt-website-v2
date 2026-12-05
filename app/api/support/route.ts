import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { getSupportInbox, SupportUnavailableError } from '@/lib/support-api';

/**
 * GET /api/support → the token owner's support inbox (api-support-requests): requests (up to 20 most
 * recent) + the server-owned categories + groups. Token-bound and server-scoped — the browser never
 * sends identity. The request detail reads from this same inbox by ref (no per-ticket endpoint).
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });
  try {
    const { requests, categories, groups } = await getSupportInbox(session.token);
    return NextResponse.json({ ok: true, data: { requests, categories, groups } }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof SupportUnavailableError) return NextResponse.json({ ok: false, code: 'support_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[support]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'support_unavailable', message: 'Support is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}
