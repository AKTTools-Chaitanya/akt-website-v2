// The STAGING api (mrtechnobaba.co.in) uses a SELF-SIGNED TLS cert, which Node's fetch rejects.
// Allow it ONLY when explicitly enabled AND in a non-production build (staging/dev). MUST be
// unset/false in production — akinfotools.com has a valid cert, so prod never needs this.
//
// P7-1 (defense-in-depth): the `NODE_ENV === 'production'` guard is a HARD refusal, not just a
// convention. Even if `API_ALLOW_SELF_SIGNED=true` is mistakenly carried into a production deploy,
// TLS verification is NEVER disabled — a misconfig can't silently drop certificate validation for
// EVERY outbound fetch (the flag sets the process-wide `NODE_TLS_REJECT_UNAUTHORIZED`). The misuse
// is logged loudly (no secret is involved) so ops catches it.
/**
 * Decide whether the self-signed-TLS escape hatch may apply, from the environment. Pure + exported
 * so the policy is unit-testable without import-time side effects. `misconfiguredInProd` is true
 * only when the flag was requested but refused because the build is production.
 */
export function selfSignedTlsDecision(
  env: { API_ALLOW_SELF_SIGNED?: string; NODE_ENV?: string },
): { allow: boolean; misconfiguredInProd: boolean } {
  const requested = env.API_ALLOW_SELF_SIGNED === 'true';
  if (!requested) return { allow: false, misconfiguredInProd: false };
  if (env.NODE_ENV === 'production') return { allow: false, misconfiguredInProd: true };
  return { allow: true, misconfiguredInProd: false };
}

{
  const tls = selfSignedTlsDecision(process.env);
  if (tls.allow) {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  } else if (tls.misconfiguredInProd) {
    console.error(
      '[config] API_ALLOW_SELF_SIGNED is set in a PRODUCTION build — IGNORED; TLS verification stays ON.',
    );
  }
}

/** Central config. All backend calls go to the EXISTING react-api — nothing is reimplemented. */
export const config = {
  /** Existing react-api base (staging while building). */
  apiBase: process.env.API_BASE_URL ?? 'https://mrtechnobaba.co.in',
  /** Canonical public origin of this V2 site. */
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? 'https://v2.mrtechnobaba.co.in',
  // Holds the shared react-api `app_access_token` (Phase 4B.2). Renamed from the old storefront_v2
  // cookie `akt_v2_auth` at the auth cutover — any stale `akt_v2_auth` cookie is simply ignored.
  authCookieName: 'akt_app_token',
  legacyAuthCookieName: 'akt_v2_auth',
  // F1: NO source-visible fallback here. Empty when unset; the signer (lib/checkout-identity.ts)
  // allows an explicit dev-only fallback OUTSIDE production and FAILS CLOSED in production when this
  // is missing/empty/too short — a missing production secret never yields a signed/trusted identity.
  authCookieSecret: process.env.AUTH_COOKIE_SECRET ?? '',
  /**
   * Whether session/device cookies carry `Secure`. Browsers DROP a `Secure` cookie over plain HTTP,
   * which breaks login on a non-HTTPS origin (localhost / LAN dev) — the confirmed 2026-12-01 defect.
   * Default: `Secure` ONLY in a production build (HTTPS staging/prod); OFF in development (HTTP
   * localhost/LAN). A deployment may override explicitly via `COOKIE_SECURE` (trusted SERVER config —
   * NEVER derived from a browser-supplied `X-Forwarded-Proto`). `httpOnly`/`SameSite`/`Path`/expiry
   * are unchanged and independent of this — the auth token is never exposed to JS either way.
   */
  cookieSecure: process.env.COOKIE_SECURE
    ? process.env.COOKIE_SECURE === 'true'
    : process.env.NODE_ENV === 'production',
  /**
   * When true, the API client REFUSES any write endpoint (cart/checkout/auth/address/…) so we
   * can safely point at PROD for read-only catalog development without ever mutating prod data.
   * Turn OFF (use staging) once we build the cart/checkout/account flows.
   */
  readOnly: process.env.API_READ_ONLY === 'true',
  /** Gate indexing/analytics. FALSE on staging (noindex + no tags) → prod SEO never leaks. */
  indexable: process.env.NEXT_PUBLIC_INDEXABLE === 'true',
  /** GTM container id (empty = analytics off, e.g. staging). GA4/Ads/Merchant tags live inside GTM. */
  gtmId: process.env.NEXT_PUBLIC_GTM_ID ?? '',
  /**
   * Cashfree Web SDK mode — selects the SDK environment only. It is NOT a credential: the Cashfree
   * keys live entirely in the shared backend (which mints the payment session); nothing secret is
   * ever exposed to the browser. DEFAULT is `sandbox` (safe — no real money) so staging and any
   * un-configured build can only transact against the sandbox. A production deployment must set
   * `NEXT_PUBLIC_CASHFREE_MODE=production` explicitly; any other/unset value stays `sandbox`.
   */
  cashfreeMode: (process.env.NEXT_PUBLIC_CASHFREE_MODE === 'production' ? 'production' : 'sandbox') as 'production' | 'sandbox',
};

/** Organization/brand identity — powers Organization + LocalBusiness schema, OG, footer. */
export const org = {
  name: 'AKTTOOLS',
  legalName: 'Akinfo Tools Private Limited',
  logo: '/akt-logo.png',
  phone: '+91-96400-57000', // AKT to confirm the canonical support number
  email: 'support@akinfotools.com', // AKT to confirm
  address: { locality: 'Delhi', region: 'DL', country: 'IN' },
  // AKT to confirm exact social profile URLs (drives schema `sameAs` + brand entity signals):
  sameAs: [
    'https://www.facebook.com/akinfotools',
    'https://www.instagram.com/akinfotools',
    'https://www.youtube.com/@akinfotools',
  ],
};

/**
 * "The Bench" homepage settings. These are BUSINESS policy, not product data — AKT confirms the
 * exact values. Kept here so a single edit changes the whole site (no code hunting).
 */
export const bench = {
  dispatchCutoffHour: 16, // 4 PM IST — ships-today cut-off (AKT to confirm)
  dispatchDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], // working days for same-day dispatch
  dispatchCity: 'Delhi',
  lowStockThreshold: 5, // show "N left" urgency at/below this qty
};

/** URL helpers — SAME shapes as the current storefront, so cutover preserves SEO. */
export function productUrl(slug: string) {
  return `/product/details/${slug}`;
}
export function categoryUrl(slug: string) {
  return `/product-category/${slug}`;
}
/**
 * Canonical hierarchical taxonomy URL: `/product-category/<cat>[/<subcat>[/<subsub>]]`. The legacy
 * storefront canonicalises the full path (e.g. `/product-category/mobile-repairing-tools/microscope`),
 * so subcategory/sub-subcategory links must carry the parent slugs for SEO parity at cutover — never
 * a bare subcategory slug. Prefer building these from `resolveListing().crumbs`, which already walks
 * the authoritative tree; this helper is the single place the path shape is defined.
 */
export function taxonomyUrl(...slugs: string[]) {
  return `/product-category/${slugs.filter(Boolean).map((s) => encodeURIComponent(s)).join('/')}`;
}
export function brandUrl(slug: string) {
  return `/product-category/popular-brands/${slug}`;
}
export function searchUrl(q: string) {
  return `/search?q=${encodeURIComponent(q)}`;
}
