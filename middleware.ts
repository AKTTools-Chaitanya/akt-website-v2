import { NextRequest, NextResponse } from 'next/server';

/**
 * CSRF defense-in-depth for the BFF.
 *
 * The session cookie is httpOnly + SameSite=lax, which already stops a cross-site fetch
 * from carrying it. On top of that, every state-changing /api/* request must be
 * same-origin: its Origin (or Referer) host has to match the request host, else 403.
 * This blocks forged cross-site POSTs even if a browser quirk leaks the cookie.
 *
 * GETs and non-/api routes pass straight through (no cookie-authenticated side effects).
 */
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function middleware(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith('/api/') && MUTATING.has(req.method)) {
    const host = req.headers.get('host');
    const source = req.headers.get('origin') ?? req.headers.get('referer');

    let ok = false;
    if (source && host) {
      try {
        ok = new URL(source).host === host;
      } catch {
        ok = false;
      }
    }
    if (!ok) {
      return NextResponse.json({ ok: false, code: 'csrf', error: 'Cross-origin request refused.' }, { status: 403 });
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/api/:path*'],
};
