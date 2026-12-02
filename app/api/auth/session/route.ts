import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';

/**
 * GET /api/auth/session → the authenticated session state for the UI.
 *
 * Identity comes from the SERVER (api-get-profile against the httpOnly token) — never from the
 * browser. Returns only non-sensitive fields (name/email/phone), never the token. A stale cookie is
 * validated-and-cleared inside `validatedSession`, so an auth failure is reported as logged-out,
 * not as a guest "success". Never cached.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const session = await validatedSession();
  return NextResponse.json(
    { ok: true, authenticated: Boolean(session), user: session?.user ?? null },
    { status: 200, headers: NO_STORE },
  );
}
