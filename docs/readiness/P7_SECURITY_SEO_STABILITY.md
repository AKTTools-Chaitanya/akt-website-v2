# P7 — AKT Website V2: Security / SEO / Stability Pass

**Phase:** P7 — CSRF + auth guards, signed-identity fail-closed, read-only guard, secret/PII leakage, headers/CSP; canonical / robots / sitemap / JSON-LD / noindex; Consent Mode v2 and purchase-gate stability.
**Date:** 2026-12-20.
**Method:** code audit of the guards/config/SEO/consent source **plus** live verification on `https://v2.mrtechnobaba.co.in` (response headers, robots.txt, sitemap.xml, per-page meta, JSON-LD, dataLayer consent state, PII scan).

---

## Headline

**Strong posture, no HIGH defects.** The money-safety, IDOR, fail-closed-identity and consent models are deliberate and verified both in code and live. The one release-gate item is **P7-1 (MED): the self-signed-TLS flag is not production-gated.** The rest are LOW/INFO hardening items. Live checks confirmed staging is correctly non-indexable, JSON-LD carries no fabricated reviews, security headers are present, consent defaults to denied, and no PII/secret leaks to the client.

---

## Security

| ID | Sev | Area | Result |
|---|---|---|---|
| **P7-1** | **MED** | TLS to backend | `lib/config.ts:4-6` — `API_ALLOW_SELF_SIGNED==='true'` sets `NODE_TLS_REJECT_UNAUTHORIZED='0'` **process-wide** (every outbound fetch), gated only by env convention, **not tied to `NODE_ENV`**. A prod deploy that carries the flag silently drops all TLS validation. **Fix (release gate): ignore the flag when `NODE_ENV==='production'`.** |
| S-2 | PASS | CSRF | `middleware.ts:38-53` — all mutating methods (POST/PUT/PATCH/DELETE) require Origin/Referer host == request host; **missing Origin AND Referer → 403 (fail-closed)**; matcher covers `/api/:path*`; layered on httpOnly+SameSite=lax. **Live:** cross-origin write guard confirmed by `middleware.test.ts`. |
| S-3 | PASS | Auth / IDOR | `validatedSession()` resolves the httpOnly token to a backend-verified owner (network fault ≠ expiry). Payment-status/orders/wallet/place routes return 401 unauthenticated and **scope to the token owner**, never a browser-supplied id; payment-status adds a 403 ownership gate on the signed identity. |
| S-4 | PASS | Signed identity | `lib/checkout-identity.ts` — F1 fail-closed (real secret ≥16 chars; dev-fallback only when `NODE_ENV==='development'`; else null → place route 503); constant-time `timingSafeEqual`; rejects `exp<=now` **and any cookie with no numeric exp**; uid-bound; basket SHA-256 hashed; `payment_session_id` never persisted (F2). |
| S-5 | PASS | Cookie flags | Every auth/identity/device cookie: `httpOnly + secure + sameSite=lax + path=/ + maxAge` (`auth.ts`, `checkout-identity.ts`, `device.ts`); `secure` server-derived, never from `X-Forwarded-Proto`. The one non-httpOnly cookie (`setAuthNotice`) carries only a UI message reason — no identity/token (INFO). |
| S-6 | PASS | Read-only guard | `checkout-api.ts:62-66` — `API_READ_ONLY` blocks POST writes (submit/apply-coupon/remove/drop/add-wallet) while allowing the three read-despite-POST endpoints. |
| S-7 | PASS | Secret / PII | No `console.*` logging of token/email/phone/otp anywhere; react-api token sent as **raw `Authorization`** (no Bearer), lives only in the httpOnly cookie, never `NEXT_PUBLIC`. Analytics push product data only. **Live scan** of dataLayer + HTML: no payment_session_id, token, test email or phone. |
| S-8 | PASS | dev-login | `app/api/auth/dev-login/route.ts` triple-gated (`AKT_DEV_LOGIN==='1'` + staging API host + prod backend has no test-OTP); 404 when disabled. |
| S-9 | PASS (mod) | Headers / CSP | **Live-confirmed:** CSP, HSTS (`max-age=31536000; includeSubDomains`), `X-Content-Type-Options`, `X-Frame-Options`, `Permissions-Policy` (`geolocation=(), camera=(), microphone=()`), `Referrer-Policy`, no `x-powered-by`. LOW: CSP uses `script-src/style-src 'unsafe-inline'` (nonce hardening deferred); HSTS has no `preload`. |
| **P7-3** | **LOW** | Header duplication | **Live finding (infra, not in repo):** `X-Frame-Options: DENY, SAMEORIGIN`, `Referrer-Policy` (two values), `X-Content-Type-Options: nosniff, nosniff` — the Next.js app **and** the nginx proxy both set these, producing doubled/contradictory headers. Effect is benign (browsers take the restrictive value) but the XFO contradiction is untidy. **Fix: set security headers in one place** (drop them from nginx or from `next.config`). |

**Clarification (corrects earlier phases' phrasing):** `payment_session_id` **is** intentionally returned to the browser (`place/route.ts:183`, `wallet/topup/route.ts:26`) because the **Cashfree Web SDK runs client-side and needs it** to open checkout. It is *not* the Cashfree secret (API keys stay backend-only), is never persisted (F2) and never logged — so this is correct architecture, **not a leak**. (Earlier docs said it is "never surfaced"; precisely, the *secret/session* is never persisted or logged, but the session id is handed to the Web SDK by design.)

## SEO

| ID | Sev | Area | Result |
|---|---|---|---|
| SEO-1 | PASS | Indexing gate | `app/robots.ts` — staging (`indexable=false`) → `Disallow: /`; prod allows `/`, disallows `/cart /checkout /account /wishlist /api/ ?sort= ?page=`, AI crawlers explicitly allowed, sitemap+host declared. Driven by `NEXT_PUBLIC_INDEXABLE` (also global `<meta robots>`). **Live:** staging served `robots.txt: Disallow: /`, `meta robots: noindex, nofollow`, and `x-robots-tag: noindex, nofollow` (triple protection). |
| SEO-3 | PASS | JSON-LD | **Live:** category emits Organization/WebSite/Store/**BreadcrumbList/ItemList**; PDP emits **Product + Offer** (price/currency/availability/seller). **No fabricated reviews** — `aggregateRating` only when `rating>0 && reviews>0`; ₹0 offers suppressed; shipping/returns omitted rather than invented. |
| — | PASS | Canonical | **Live:** the short URL `/product-category/multimeters` canonicalises to the full hierarchical path `/product-category/mobile-repairing-tools/multimeters`; category refinements (brand/instock/sort/page>1) → `noindex`; PDP canonical via `buildMetadata`; search `index:false, follow:true`. Valid **sitemap.xml (109 URLs)** with lastmod/changefreq/priority. |
| **P7-2** | **LOW/MED** | noindex on gated routes | `app/checkout`, `app/cart`, `app/account` (+ `orders/addresses/buy-again/delete`) are `'use client'` → **cannot export `metadata`**, so they carry **no `noindex` meta** and rely solely on robots.txt `Disallow`. A Disallow'd URL can still be URL-indexed if externally linked. **Fix:** add `robots:{index:false,follow:false}` to a **server** `app/account/layout.tsx` and wrap checkout/cart in a server segment exporting noindex. |

## Stability

| ID | Sev | Area | Result |
|---|---|---|---|
| ST-1 | PASS | Consent Mode v2 | `gtm.ts` — analytics and the three ad signals update **independently**; never auto-granted. **Live-confirmed:** dataLayer `consent default` = **all four denied** (`analytics_storage/ad_storage/ad_user_data/ad_personalization`), updating to granted only after consent. |
| ST-2 | PASS | Purchase gate | `analytics.ts:47-49` — purchase fires **only** when `ok && data.paid`, and `data.paid` is set strictly from backend `order_status==='PAID'` (never SDK callback/redirect); deduped per `transaction_id` (localStorage + in-memory). |
| ST-3 | PASS (INFO) | Offline ≠ empty | `states.tsx` `OfflineState` encodes "absence of data = paused, not empty"; used on order-detail/wallet. **INFO:** not universal across every list surface (cart/search/category use their own error states) — audit each to branch offline-before-empty. |

---

## Findings summary (actionable)

1. **P7-1 (MED, release gate):** hard-gate `API_ALLOW_SELF_SIGNED` to `NODE_ENV!=='production'` so a misconfig can't disable process-wide TLS in prod.
2. **P7-2 (LOW/MED):** add server-side `noindex` to the account tree + checkout/cart (don't rely on robots.txt `Disallow` alone).
3. **P7-3 (LOW):** de-duplicate security headers between the Next.js app and nginx (resolve the `X-Frame-Options: DENY, SAMEORIGIN` contradiction).
4. **P7-4 (LOW):** track the deferred CSP nonce hardening (replace `'unsafe-inline'`); consider HSTS `preload`.
5. **INFO:** `setAuthNotice` cookie intentionally non-httpOnly (UI message only); `OfflineState` coverage not universal.

No HIGH-severity defect. All core guards (CSRF, IDOR, identity fail-closed, cookie flags, read-only, consent, purchase-gate) PASS in both code and live checks.

---

## Exit criterion & next phase

**P7 exit criterion — met:** security, SEO and stability verified across code and the running site; the single release-gate item (P7-1 TLS) is identified with a one-line fix; everything else is LOW/INFO hardening.

**Next (P8):** Independent QA / production-readiness gate — consolidate P0–P7, drive the one path no automated suite covers (a real Cashfree-**sandbox** payment to PAID on staging, resolving P3-3), confirm the carried fixes list, and produce the go/no-go with the gating items (P7-1 TLS, P3-2 resume coverage, P6-1 320px, the UI-polish batch) called out.
