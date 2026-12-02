import { NextResponse, type NextRequest } from 'next/server';
import { appSuggest } from '@/lib/app-search';

/**
 * Thin website BFF for autocomplete — the ONE place a browser-specific concern justifies a route:
 * it proxies the shared `api-app-search?mode=suggest` so the search index/keys never reach the
 * browser, and returns only public catalogue terms (never any customer/account data), briefly
 * cacheable at the edge.
 */
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q') ?? '';
  const suggestions = await appSuggest(q);
  return NextResponse.json(
    { suggestions },
    { headers: { 'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=120' } },
  );
}
