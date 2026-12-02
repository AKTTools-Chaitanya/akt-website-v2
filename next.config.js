/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Emit a self-contained server bundle (.next/standalone/server.js) for a slim
  // production Docker image / node runtime — mirrors the Institute CRM deploy.
  output: 'standalone',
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
  // Baseline security headers on every response. CSP is intentionally moderate (GTM +
  // inline styles/scripts the app already uses) — tightened to nonces in P5.6 hardening.
  async headers() {
    // Next's dev runtime (webpack HMR + react-refresh) evaluates code, so dev needs
    // 'unsafe-eval' or React never hydrates. Production builds never eval — prod CSP unchanged.
    const isDev = process.env.NODE_ENV !== 'production';
    const scriptSrc =
      "script-src 'self' 'unsafe-inline'" +
      (isDev ? " 'unsafe-eval'" : '') +
      // GTM, and the Cashfree Web SDK loader (sdk.cashfree.com) — the hosted checkout runs in its own
      // iframe (frame-src payments/sandbox.cashfree.com) under Cashfree's own CSP, so only the loader
      // host is needed here. No wildcard; all other protections unchanged.
      ' https://www.googletagmanager.com https://sdk.cashfree.com';
    const csp = [
      "default-src 'self'",
      "img-src 'self' https: data:",
      scriptSrc,
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "connect-src 'self' https:",
      "frame-src https://payments.cashfree.com https://sandbox.cashfree.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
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
