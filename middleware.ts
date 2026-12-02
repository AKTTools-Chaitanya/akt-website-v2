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

/**
 * ED-1: a bare "browse" hit on /search (no query, no brand/category/in-stock refinement, incl.
 * `?sort=`-only legacy links) can never return products — the shared search endpoint has no
 * unfiltered placeholder search. Redirect it to the category directory HERE, in middleware, so the
 * response is a real server 307 (visible to crawlers and no-JS clients). A page-level redirect would
 * stream a 200 loading shell first (search has a loading.tsx Suspense boundary) and only redirect
 * client-side — fine for users, wrong for SEO.
 */
function emptySearchBrowse(req: NextRequest): boolean {
  if (req.nextUrl.pathname !== '/search' || req.method !== 'GET') return false;
  const sp = req.nextUrl.searchParams;
  const nonEmpty = (k: string) => (sp.get(k) ?? '').trim() !== '';
  return !nonEmpty('q') && !nonEmpty('brand') && !nonEmpty('category') && sp.get('instock') !== '1';
}

export function middleware(req: NextRequest) {
  if (emptySearchBrowse(req)) {
    const url = req.nextUrl.clone();
    url.pathname = '/categories';
    url.search = '';
    return NextResponse.redirect(url, 307);
  }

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
  matcher: ['/api/:path*', '/search'],
};
