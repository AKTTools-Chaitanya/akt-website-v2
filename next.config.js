/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Emit a self-contained server bundle (.next/standalone/server.js) for a slim
  // production Docker image / node runtime — mirrors the Institute CRM deploy.
  output: 'standalone',
  experimental: {
    // Keep client-side-visited pages in the Router Cache longer so Back/Forward returns to a listing
    // INSTANTLY from cache — full height already laid out — which is what lets scroll restoration
    // (ScrollRestorer) land on the saved position instead of clamping to 0 while a fresh fetch renders.
    // Catalog pages tolerate a couple of minutes of staleness on a Back; data still refetches on a real
    // forward navigation. (Next 14.2 staleTimes.)
    staleTimes: { dynamic: 180, static: 300 },
  },
  // Product images come from the storefront today and (soon) S3/CDN. Allow those hosts
  // so next/image can optimize them. Add the CDN domain here when images move to S3.
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'akinfotools.com' },
      { protocol: 'https', hostname: 'm.akinfotools.com' },
      { protocol: 'https', hostname: 'mrtechnobaba.co.in' },
      { protocol: 'https', hostname: 'images.akinfotools.com' },
    ],
  },
  // Old external links (pre-V2) that must land on their V2 equivalents. EXACT paths only —
  // e.g. /wishlist redirects but /wishlist/delcart/<id> (a legacy cart action) is left alone.
  // Done here in the app (not nginx) so it ships and rolls back with the build.
  async redirects() {
    return [
      { source: '/wishlist', destination: '/account/wishlist', permanent: true },
      { source: '/signin', destination: '/account', permanent: true },
      { source: '/bumper-deals', destination: '/collections/deals', permanent: true },
      // AI guides from the previous site (June 2026), replaced by the live /llms.txt.
      ...['ai', 'llms-full', 'llms-products', 'llms-categories', 'llms-brands'].map((f) => ({ source: `/${f}.txt`, destination: '/llms.txt', permanent: true })),
      // Category pages renamed or removed before V2 that customers still open (24-26 Dec 2026 logs).
      { source: '/product-category/akt-spare-parts', destination: '/product-category/mobile-spare-parts', permanent: true },
      { source: '/product-category/akt-spare-parts/lcd-main', destination: '/product-category/mobile-spare-parts', permanent: true },
      { source: '/product-category/akt-spare-parts/mic', destination: '/product-category/mobile-spare-parts', permanent: true },
      { source: '/product-category/akt-spare-parts/charging-connectors', destination: '/product-category/mobile-spare-parts', permanent: true },
      { source: '/product-category/akt-spare-parts/volumepower-flex', destination: '/product-category/mobile-spare-parts/power-volume-flex-switch', permanent: true },
      { source: '/product-category/akt-spare-parts/volume-flex', destination: '/product-category/mobile-spare-parts/power-volume-flex-switch', permanent: true },
      { source: '/product-category/akt-spare-parts/mobile-speaker', destination: '/product-category/mobile-spare-parts/ringer-and-speakers', permanent: true },
      { source: '/product-category/professional-tools', destination: '/product-category/mobile-repairing-tools', permanent: true },
      { source: '/product-category/stencils-ic/stencils', destination: '/product-category/stencils-ic', permanent: true },
      { source: '/product-category/stencils-ic/all-ic', destination: '/product-category/stencils-ic', permanent: true },
      { source: '/product-category/stencil-ic/all-ic', destination: '/product-category/stencils-ic', permanent: true },
      { source: '/product-category/stencils-ic/mobile-scrap-motherboard', destination: '/product-category/mobile-motherboard', permanent: true },
      { source: '/product-category/popular-brands', destination: '/brands', permanent: true },
      { source: '/product-category/popular-brands/-sold-out', destination: '/brands', permanent: true },
      { source: '/product-category/popular-brands/amaoe-stencil', destination: '/product-category/stencils-ic/amaoe-stencil', permanent: true },
      { source: '/product-category/mobile-accessories/chargers', destination: '/product-category/mobile-accessories', permanent: true },
      { source: '/product-category/motherboard-', destination: '/product-category/mobile-motherboard', permanent: true },
    ];
  },
  // Serve the AKT brand mark at the conventional /favicon.ico path (browsers and crawlers
  // request it directly). Without this the path 404s; the app also links the same asset via
  // metadata (app/layout.tsx `icons`). A rewrite keeps the /favicon.ico URL serving the image.
  async rewrites() {
    return [{ source: '/favicon.ico', destination: '/akt-logo-mark.png' }];
  },
  // Baseline security headers on every response. CSP is intentionally moderate (GTM +
  // inline styles/scripts the app already uses) — tightened to nonces in P5.6 hardening.
  async headers() {
    // Next's dev runtime (webpack HMR + react-refresh) evaluates code, so dev needs
    // 'unsafe-eval' or React never hydrates. Production builds never eval — prod CSP unchanged.
    const isDev = process.env.NODE_ENV !== 'production';
    const scriptSrc =
      "script-src 'self' 'unsafe-inline'" +
      (isDev ? " 'unsafe-eval'" : '') +
      // Analytics tag loaders + the Cashfree Web SDK loader (sdk.cashfree.com). GA4 gtag.js is served
      // from www.googletagmanager.com; the Meta Pixel loads fbevents.js from connect.facebook.net. The
      // Cashfree SDK needs three Cashfree hosts across directives: the loader script here, its modal
      // iframe in frame-src, and its hosted checkout form target in form-action (below). GA's beacons go
      // out as img/fetch (covered by img-src/connect-src `https:`); the Meta Pixel ALSO falls back to an
      // iframe + form POST to www.facebook.com on some pages, so www.facebook.com is added to frame-src
      // AND form-action below (img-src/connect-src alone do NOT cover that path). No wildcard.
      ' https://www.googletagmanager.com https://connect.facebook.net https://sdk.cashfree.com';
    const csp = [
      "default-src 'self'",
      "img-src 'self' https: data:",
      scriptSrc,
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "connect-src 'self' https:",
      // Cashfree Web SDK modal iframe (sdk.cashfree.com) + the hosted checkout. PRODUCTION frames the
      // session view at api.cashfree.com; SANDBOX uses sandbox.cashfree.com; payments.cashfree.com serves
      // the subsequent hosted UI. All are required — without the exact host it frames, the SDK is blocked
      // by CSP and the page hangs on "Opening secure payment…" (AKT-CFCSP, 2026-12-25).
      // + www.facebook.com: the Meta Pixel frames an iframe to POST its PageView on some pages (e.g.
      // product pages). Cashfree hosts unchanged.
      "frame-src https://sdk.cashfree.com https://api.cashfree.com https://payments.cashfree.com https://sandbox.cashfree.com https://www.facebook.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      // The SDK posts the checkout form to the Cashfree hosted-session endpoint: api.cashfree.com
      // (/pg/view/sessions/checkout) in PRODUCTION, sandbox.cashfree.com in test; payments.cashfree.com
      // serves the hosted UI it may then submit to. Allow exactly those, keeping 'self' for our forms.
      // + www.facebook.com: the Meta Pixel POSTs its beacon as form data to www.facebook.com/tr on the
      // iframe-fallback path. Cashfree hosts unchanged.
      "form-action 'self' https://api.cashfree.com https://payments.cashfree.com https://sandbox.cashfree.com https://www.facebook.com",
    ].join('; ');
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'geolocation=(), camera=(), microphone=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
