# AKT Tools V2 — Website vs New App Feature-Parity Audit + Login UX Discovery

**Status:** Discovery only — no code, backend, API, schema, deploy or merge changes were made.
**Author:** Claude (Opus 4.8), on request.
**Date:** 2026-12-06 (revised 2026-12-06 after review).

> This report classifies every customer-facing feature of the AKT V2 **website** against the
> **New App** (the functional source of truth), audits the website's existing **login/OTP** flow
> (functional *and* visual), and proposes a premium two-panel sign-in modal. Everything was verified
> against actual source and tests, not route existence. A companion interactive mockup accompanies
> this document (see §7).

---

## 1. Baselines (exact SHAs / image identity)

| Thing | Identity |
|---|---|
| Website — `origin/main` audited | `56478346156c1bbf7aff57d7339019fa3eb3f3e9` (`5647834`) |
| Website — deployed staging image | `ghcr … sha-5647834` @ digest `sha256:0e2331b4c7aea57b15d37b6d971a41a604ece424aefbb6af3325637dde2ccf46` |
| Website staging URL | `https://v2.mrtechnobaba.co.in` |
| New App — reference commit | `4f408f7d68eb28730fbdd5f21af292da5732d4b6` (`4f408f7`), branch `release/akt-v53-five-workstreams` |
| Shared backend (react-api) | staging `mrtechnobaba.co.in` · prod `akinfotools.com` (CI3 PHP; HTTP-200-always + `status` boolean envelope) |

Code gates on website `main`: tsc 0, vitest 372/34, `next build` clean (per prior session validation).

---

## 2. Feature-parity matrix (A–G)

Legend — **Complete** (behaviour matches) · **Partial** (present, narrower) · **Different** (works, different shape) · **Missing** · **N/A** (not applicable to web) · **Verify** (needs confirmation).

### A. Authentication & session

| Feature | New App ref | Website ref | Verdict | Notes |
|---|---|---|---|---|
| Phone → OTP → email sign-in | `features/auth/screens/{Login,Otp,Email}.tsx` | `components/LoginModal.tsx` + `lib/auth-api.ts` | **Complete / Different presentation** | Same 3-step flow and same endpoints (`api-mobile-login`, `api-verify-otp`, `api-verify-email-phone-otp`, `api-resend-otp`). Website is a single-column sheet; New App is 3 full screens with an illustration. The redesign (§5–§7) targets this. |
| Raw-token header contract | `api/legacy/auth.ts` | `lib/auth-api.ts` | **Complete** | `Authorization: <raw token>`, **no** `Bearer`. Token never reaches browser JS; stored httpOnly (`lib/auth.ts`). |
| Server-authoritative identity (AKT-IDOR) | backend | `lib/session.ts` `validatedSession()` | **Complete** | Identity resolved from the token via `api-get-profile`; browser `user_id` never trusted. |
| 6-cell OTP input | `design-system/primitives` `OtpInput` | single text field w/ letter-spacing | **Partial** | Website uses one `<input>`; New App uses discrete cells. Cosmetic + minor UX. |
| SMS OTP autofill | `otp/useSmsRetriever.ts` (Android SMS Retriever) | none | **N/A → opportunity** | Native Retriever is Android-only; the **web** equivalent is the WebOTP API + `autocomplete="one-time-code"`, not implemented. Low-cost win. |
| "Account deleted" sign-in notice | `LoginScreen` `signedOutReason==='deleted'` | none | **Missing** | After deletion, signing in with the same number creates a new empty account; the website doesn't explain this. |
| Session-expired reason banner | `LoginScreen` `signedOutReason==='expired'` | none | **Missing** | New App tells the user "signed in on another device". |
| Email-gate resume | `LoginScreen` AKT-EMAILRESUME | none | **Different** | New customer who abandons the email step is sent straight back to it within the server window; the website restarts from phone. |
| Resend cooldown source | server `resendAfterSec` | hardcoded 30 s client | **Different** | Website guesses 30 s; backend is still authoritative, so no correctness risk, just drift. |
| Dev/staging one-tap sign-in | — | `dev-login` (flag-gated) | **Website extra** | `NEXT_PUBLIC_AKT_DEV_LOGIN` + server gate. Fine. |

### B. Home & navigation

| Feature | New App | Website | Verdict |
|---|---|---|---|
| Sectioned home from `api-app-home` | `features/home/HomeScreen.tsx` + `sections/*` | `app/page.tsx` → `lib/home.ts` `getHomeView()` + `components/HomeSections.tsx` | **Complete** — same single config/API drives content & order; website adds only SEO/UX chrome (search-first hero, newsletter, SEO links). |
| Buy-again / Order-again | `home/BuyAgainScreen.tsx`, `sections/BuyAgainSection` | `components/BuyAgain.tsx` + `/api/buy-again` | **Complete** (signed-in only). |
| Recently viewed | `sections/RecentlyViewedSection` | `components/RecentlyViewed.tsx` | **Complete**. |
| Section kinds (announcement, back-in-stock, promo, hot-selling, mosaic) | `sections/*` | `lib/home.ts` `classify()` | **Verify** — confirm every `HomeSectionKind` the backend can emit is rendered (esp. announcement / back-in-stock). |
| Top nav / bottom nav / category mega-nav | native tabs | `SmartTopNav`, `BottomNav`, `CategoryNav` | **Complete** (responsive). |

### C. Product discovery

| Feature | New App | Website | Verdict |
|---|---|---|---|
| Category / subcategory browse | `catalog/{Categories,CategoryBrowse}Screen.tsx` | `CategoryNav`, `CategoriesBrowse`, `SubcategoryRail`, `app/categories`, `app/product-category/[...slug]` | **Complete** (G3.2 shipped). |
| Brands | `catalog/BrandsScreen.tsx` | `BrandRibbon/BrandStores/BrandStrip`, `app/brands` | **Complete**. |
| Collections | `catalog/CollectionScreen.tsx` | `app/collections/[slug]` + `lib/collections.ts` | **Complete** (mapped to `api-app-home` section keys). |
| Listing + filters/sort | `catalog/ListingScreen.tsx` | `CatalogView` + `FilterBar`/`FilterSheet` | **Complete** (filters move into a sheet on mobile). |
| Product detail | `catalog/ProductScreen.tsx` | `app/product/details/[slug]` | **Complete** (PDP redesign shipped in PR #2). |
| Search + suggest | `search/SearchScreen.tsx` | `app/search`, `lib/{search,app-search}.ts`, `/api/search/suggest` | **Complete**. |
| Sub-subcategory filtering | parent-scoped | parent-scoped (breadcrumbs + canonical URL only) | **Different (known backend gap)** — honest: the website renders 3rd-level breadcrumbs/URLs but does **not** simulate a filter the backend can't apply (`sscat_id` param not shipped). Matches New App behaviour. |

### D. Cart & checkout

| Feature | New App | Website | Verdict |
|---|---|---|---|
| Cart (dual-keyed, server-authoritative) | `features/cart/*` | `lib/cart.tsx` (mode loading/guest/server) | **Complete**. |
| Coupons | cart coupon flow | `/api/cart/coupon`, `lib/checkout-api.ts` (CPNBASIS) | **Complete** (server-authoritative; coupon basis = pre-coupon basket). |
| Checkout money (taxable/GST/shipping/total) | `cart` breakup | `lib/checkout-api.ts` `summary` | **Complete** — GST-inclusive, never taxable+GST on top; totals come from the server. |
| Wallet at checkout (hold-aware) | checkout wallet | `use_wallet` + `lib/wallet-*` | **Complete**. |
| Delivery options | `checkout/DeliveryScreen` | `/api/delivery/options` | **Complete**. |
| Payment (Cashfree) | native SDK | `lib/cashfree-web.ts` (Web SDK) | **Complete / Different** — web uses the Cashfree Web SDK; server-side order creation identical. |
| **Saved GST profile** | `api/services/gst.ts` `getSaved()/save()` | per-order fields only (`app/checkout/page.tsx` `gstCompany/gstNumber`) | **Partial** — the New App stores a reusable GST profile and prefills it; the website re-enters `company_name`+`GSTIN` **every checkout**. B2B repeat buyers retype. No `api-app-gst` client on the website. |

### E. Post-order commerce

| Feature | New App | Website | Verdict |
|---|---|---|---|
| Orders list | `orders/OrdersScreen.tsx` | `app/account/orders` + `lib/orders-api.ts` | **Complete**. |
| Order detail | `orders/OrderDetailScreen.tsx` | `app/account/orders/[id]` + `OrderDetailView` | **Complete**. |
| Order tracking | `orders/OrderTrackScreen.tsx` | `OrderTracking`/`OrderTimeline`, `/api/orders/[id]/track` | **Complete**. |
| GST invoice | invoice view | `app/account/orders/[id]/invoice` (`api-view-order-invoice`, authed HTML, paid-only, sandboxed iframe) | **Complete** — never uses the guessable public `order_invoice_url`. |
| Reorder | reorder | `/api/orders/reorder` | **Complete**. |

### F. Customer account

| Feature | New App | Website | Verdict |
|---|---|---|---|
| Account hub | native | `app/account` + `AccountSidebar` | **Complete**. |
| Addresses (CRUD + default + pincode) | `account/{Addresses,AddressForm}` | `app/account/addresses`, `/api/addresses/*` | **Complete**. |
| Wallet (balance/history/top-up) | `account/WalletScreen` | `app/account/wallet`, `lib/wallet-*` | **Complete** (hold-aware ₹0). |
| Wishlist | `wishlist/WishlistScreen` | `app/account/wishlist`, `WishlistButton` | **Complete**. |
| Help & Support (list/detail/create/follow-up/reopen) | `support/*` | `app/account/support/**` (G3.6 Ph1–3) | **Complete**. |
| Account deletion — request + OTP + typed DELETE (Ph1–2) | `account/DeleteAccountScreen` | `app/account/delete` (G3.7 Ph1–2) | **Partial** — Phase 1 (request/explain) and Phase 2 (OTP + typed DELETE) are complete and **deployed**. **Phase 3 (post-deletion session teardown + completion screen) is not authorized or implemented** — tracked as a separate workstream, not part of the login work. |
| Profile view | profile | via `validatedSession().user` | **Complete** (read). |
| Profile **edit** | — | — | **N/A** — no backend endpoint exists in either app. |

### G. Other customer-facing

| Feature | New App | Website | Verdict |
|---|---|---|---|
| Push / in-app notifications | `api/services/notifications.ts` (FCM device registration + target routing) | none | **N/A (native)** — FCM device push is a native-app concern. A web-push equivalent would be a **new feature**, not parity. Not recommended as parity scope. |
| Landing / guest session screen | `session/LandingScreen.tsx` | website home `/` + guest cart mode | **Complete (different shape)**. |
| Static/legal pages | — | about, contact, privacy, return, shipping-payment, terms | **Website superset** (SEO). |

---

## 3. Missing / partial functionality (the actionable gaps)

Ranked. P0 = release-blocking; none here are. Most are P2–P3 polish.

1. **Saved GST profile at checkout** — *Partial, P2.* Website re-enters GSTIN each order; New App persists it (`api-app-gst` `getSaved/save`). Impact: friction for B2B repeat buyers. Action: add a BFF `GET/POST /api/account/gst` over `api-app-gst`, prefill the checkout GST fields, optionally expose in the account hub. **Backend already exists** — frontend-only.
2. **Login "account deleted" + "session expired" messaging** — *Missing, P2.* The website modal shows neither reason. Action: surface `signedOutReason` in `LoginModal` (the states already exist server-side; the New App copy is a drop-in).
3. **Email-gate resume** — *Different, P3.* A new customer who abandons the email step restarts from phone on the web. Action: mirror AKT-EMAILRESUME (resume to the email step inside the server window).
4. **6-cell OTP input + WebOTP autofill** — *Partial, P3.* Discrete cells + `autocomplete="one-time-code"`/WebOTP would match the New App's zero-tap feel. Web-only mechanism; purely additive.
5. **Home section-kind coverage** — *Verify, P3.* Confirm `lib/home.ts` renders every `HomeSectionKind` the backend can emit (announcement / back-in-stock in particular).
6. **Resend cooldown from server** — *Different, P3.* Use the backend's `resendAfterSec` instead of a hardcoded 30 s.

7. **Account deletion — Phase 3** (post-deletion session teardown + completion screen) — *Partial, separate tranche.* Ph1 (request) and Ph2 (OTP + typed DELETE) are deployed; Ph3 is **not authorized or implemented**. Tracked on its own, independent of the login and GST work below.

No **Missing** feature is a functional hole in commerce (browse → cart → checkout → pay → track → invoice → support → delete are all Complete). The gaps are account-convenience and login polish.

---

## 4. API reuse & architecture audit

**Confirmed healthy:**

- **One backend, reused.** Every website client (`lib/*-api.ts`) calls the shared New-App react-api. No `storefront_v2`; `lib/auth.ts` even purges a stale `storefront_v2` cookie.
- **No duplicated business logic.** Money (taxable/GST/shipping/coupon/total) is read from the server (`checkout-api.ts`, `orders-api.ts`); the client only adds already-server-computed lines for display. Coupon basis follows AKT-CPNBASIS.
- **Server-authoritative identity.** `validatedSession()` resolves the owner from the token; `user_id` on the wire is a placeholder (AKT-IDOR). Browser-supplied ids are never trusted.
- **Consistent token forwarding.** Single header contract in `lib/auth-api.ts` (`Authorization: <raw token>`, no Bearer); BFF routes never build auth requests themselves.
- **BFF boundary + CSRF.** All `/api/*` are route handlers; `middleware.ts` enforces same-origin on mutating methods. Tokens stay httpOnly server-side.
- **PHP envelope quirks handled.** `status:false` = "no rows" (not failure); empty PHP assoc array encodes as `[]` (handled, e.g. `normaliseDeletionDetails`).
- **Read-only guard.** `lib/auth-api.ts` refuses writes when `API_READ_ONLY` is on (prod safety).

**Gap:** the only New-App service with no website client is **notifications** (native FCM) — intentionally out of scope — and the **saved-GST** half of `api-app-gst` (see §3.1).

**Verdict:** architecture is sound and faithful to the "one backend, website = presentation" principle. No architectural remediation required.

---

## 5. Login / OTP UX audit (functional + visual)

### Functional (website today — `components/LoginModal.tsx`)
- 3 steps: phone → OTP → (email for new customers) → session; on success the BFF sets the httpOnly cookie and `useCart().refresh()` flips to server mode (merged cart). Solid.
- Validation: `^[6-9]\d{9}$` phone, `^\d{4,8}$` OTP, standard email regex. Errors surface the backend message where given.
- Resend: client 30 s cooldown (backend authoritative).
- **Gaps:** no discrete OTP cells, no WebOTP autofill, no deleted/expired reason copy, no email-gate resume (see §3).

### Visual (website today)
- A `Sheet` (bottom-sheet on mobile / centered panel) with `p-6`, a close ✕, an `h2` title, a muted subline, one field, a full-width red CTA, and small helper links. Tokens: `brand`, `ink`, `surface-border`.
- **No illustration, no brand panel, no two-panel desktop treatment.** On a wide desktop it's a small centered box — functional but not premium, and visually thinner than the New App's auth screens (illustration + brand mark + quiet reassurance line).

### New App login (the bar to match — `features/auth/*`)
- `AuthHeader` (centered AKT mark + optional back), an approved **illustration** (`auth-otp.webp`), `AuthTitle` (Lato 900), `OtpInput` cells, SMS Retriever autofill, server-driven resend countdown, deleted/expired notices, email-gate resume. Quiet, brand-as-only-accent aesthetic.

---

## 6. Login reference image asset

- **Exact path:** `assets/auth-otp.webp` (New App repo, `@4f408f7`; blob `6ab0c451…`).
- **Format / size:** WebP, **1568 × 1003** (≈1.563:1), transparent background, **158 KB**.
- **Content:** a flat vector illustration — a large phone showing the **AKT** red wordmark and a red SMS bubble with a 4-dot code, a smiling customer holding her phone, a potted plant, and a red security-shield check. AKT red (`#E3170D`) throughout.
- **Usage in the New App:** `LoginScreen.tsx` renders it via `expo-image`, width-capped (`min(width-40, 260)`) and height-derived from the 1568:1003 ratio, centered, above the title. The cap is a keyboard-fit constraint on mobile, not a visual ceiling.
- **Brand mark:** `assets/akt-mark.png` (410 × 205 RGBA PNG, 46 KB) — the centered header mark.
- **Suitability for the website:** **Excellent, reuse as-is.** Transparent background drops onto any panel colour; 1568 px wide is sharp on desktop; it is AKT's own asset (no third-party/Zepto content); and it already encodes the OTP story. It is the natural hero for the proposed left brand panel. The desktop has far more room than the mobile keyboard budget, so it can render larger than the app's 260 px cap.

---

## 7. Proposed login modal — three states (design spec)

A **two-panel desktop modal**, AKT-branded, layout inspired by the attached Zepto references (split brand/illustration panel + clean form) but using **only AKT assets, palette and type** (no Zepto logos/text/illustrations/branding).

**Interactive mockup (all three states + desktop/mobile frame toggle):** published as the "AKT Login Redesign" artifact — https://claude.ai/artifact/Vsv1fbHV4KV9KM89trzxX8

### Shared frame
- **Dimensions:** modal max-width **860 px**, two columns `minmax(0,1fr) / minmax(0,1.05fr)` (form panel slightly wider), radius **20 px**, over a `scrim` (`rgba(17,17,17,.55)`). Close ✕ top-right.
- **Left brand panel:** ground = radial wash from white → `--akt-red-soft (#FDECEA)`; AKT mark top-left; `auth-otp.webp` centered (max-width ~300 px, native ratio); a 900-weight pitch line (AKT red on one word only); three reassurance bullets (no password / secure / GST invoices).
- **Right form panel:** 34 px padding; eyebrow (AKT red, uppercase, tracked) → `title` (Lato 900, 24/1.15, -0.5 ls) → `lede` (13.5 px, `--ink-2`) → field(s) → 52 px red CTA → reassurance line.
- **Palette (from New App tokens):** `--akt-red #E3170D`, `--akt-red-press #C21309`, `--akt-red-soft #FDECEA`, `--akt-red-outline #ED6D67`, `--surface #F5F2EF`, `--border #EDE7E2`, `--ink #111`, `--ink-2 #5B5B5B`, `--ink-muted #8A8F98`, `--success #15803D`. **Type:** Lato 400/700/900.
- **Spacing:** 8-pt scale (4/8/12/16/20/24). Controls 52 px tall, radius 12 px. Focus = `--akt-red-outline` border + 3 px `--akt-red-soft` ring.

### State 1 — Initial (phone)
Eyebrow "Welcome" · title "Sign in or create your account" · lede "We'll send a one-time code… New here? Signing in creates your account." · `+91` prefix field (focused) · **Send OTP** CTA with arrow · lock-icon reassurance ("Your number is used only to sign you in and to send order updates.").

### State 2 — OTP
Eyebrow "Verify" · title "Enter the 6-digit code" · lede "Sent by SMS to +91 … · Change number" · **six discrete cells** (filled cells get a white fill + red outline; active cell shows a blinking caret) · **autofill hint** with a pulsing dot ("Waiting for the SMS — the code fills in automatically.") · **Verify** CTA · resend row ("Resend available in 24 s" + disabled link until countdown ends). WebOTP (`autocomplete="one-time-code"`) wired to fill the cells.

### State 3 — Success
Green success check (pop-in) · eyebrow "Signed in" · title "You're all set" · lede "Welcome back — your cart and saved details are ready." · a small identity card (avatar initial + name + masked phone) · **Continue to cart** CTA · a "Taking you back to your cart…" line with a spinner (auto-dismiss + `refresh()`).

### Responsive (three tiers)
- **≥ 1024 px (desktop):** the full **two-panel** modal — brand/illustration panel + form panel, max-width 860 px.
- **768–1023 px (tablet):** a **compact / single-panel fallback**. The brand panel collapses; the AKT mark moves inline above the form and the `auth-otp.webp` illustration renders smaller (a slim banner) or is dropped where height is tight, chosen by available space. Single column, max-width ~460 px.
- **< 768 px (mobile):** the **existing single-column sheet** is preserved unchanged — AKT mark inline, one column, max-width ~380 px. (Dedicated mobile verification happens in a later pass.)
- Keyboard-safe at every tier: inline CTA (never a pinned footer behind the IME), mirroring the New App's reasoning.

### Accessibility / keyboard
- `role="dialog"` + `aria-modal` + `aria-labelledby` (reuse the existing `Sheet` primitive: focus-trap, focus-restore, scroll-lock, Esc-to-close, inert-when-closed).
- Every field labelled; OTP cells in an `aria-label`ed group with a live region for errors; countdown in `aria-live="polite"`.
- `prefers-reduced-motion` disables the caret blink, pulse, pop and spinner.
- Visible focus ring on all controls; CTA reachable by keyboard in every state.

---

## 8. Prioritised implementation roadmap (ordered, by category, with deps)

> Each item is **frontend-only** and reuses existing production APIs. Nothing below changes backend/PHP/DB/flags. Each would follow the established gate→PR→staging-deploy→validate contract, one tranche per PR, gated on approval.

The three login stages (**L1 → L2 → L3**) are authorized and built **separately**, in order. Each preserves the existing New App auth APIs and the auth contract exactly — **no new PHP endpoints, no duplicated business logic, no change to `Authorization: <raw token>`**. The three states (mobile-number entry · OTP verification · login-success) land across the stages as below.

**L1 — Two-panel shell + the three states + success handoff** *(do first; self-contained; presentation + flow).*
- Refactor `LoginModal` onto the §7 layout on the existing `Sheet`; bundle `auth-otp.webp` + `akt-mark.png` into the website's public assets (AKT-owned).
- Responsive per §7: full two-panel at ≥ 1024 px; compact/single-panel at 768–1023 px; the existing single-column sheet below 768 px (unchanged).
- The **three distinct states** wired on the existing flow: (1) mobile-number entry, (2) OTP verification, (3) **login-success confirmation**.
- **Cart synchronization after successful login** — keep the current `useCart().refresh()` (guest → server, backend-merged cart) and show it completing inside the success state.
- **A clear success state before returning the customer to their original browsing context** — confirm sign-in (identity + "cart ready"), then return to wherever sign-in was triggered (cart, checkout, wishlist, PDP), not a blanket redirect.
- *Dep:* none. *Risk:* low (flow unchanged; endpoints untouched).

**L2 — OTP input + autofill + backend-driven resend.**
- **Six-cell OTP input** (discrete cells) replacing the single field.
- **WebOTP autofill as progressive enhancement** (`autocomplete="one-time-code"` + the WebOTP API where supported) — never required; the manual field always works.
- **Backend-driven resend countdown** — use the server's `resendAfterSec` instead of the hardcoded 30 s (backend remains authoritative).
- *Dep:* L1.

**L3 — Reason messaging + email-gate resume.**
- **Account-deleted** and **session-expired** messages (surface `signedOutReason`; copy mirrors the New App).
- **Email-gate resume** — a new customer who abandons the email step resumes straight to it within the server's window (mirrors AKT-EMAILRESUME).
- *Dep:* L1.

**Next workstream after login (separate, not bundled):**
- **G1 — Saved GST profile.** BFF `GET/POST /api/account/gst` over the existing `api-app-gst`; prefill checkout GST; optional account-hub card. *Dep:* none. *Backend exists.* Sequenced **after** L1–L3.

**Hygiene (independent):**
- **H1 — Home section-kind coverage.** Confirm/complete rendering of every `HomeSectionKind` (announcement, back-in-stock). *Dep:* none.
- **Account deletion Phase 3** (post-deletion session teardown + completion screen) remains an **unauthorized, separate tranche** — not part of login or GST.

**Explicitly out of scope (not parity):** web push notifications (native-only concern), profile edit (no backend), sub-subcategory filtering (blocked on the backend `sscat_id` param — tracked separately).

**Mobile:** this audit is desktop-first by instruction. The proposed login collapses cleanly to the existing single-column sheet on mobile; no fixed-width/desktop-only assumptions are introduced. A separate mobile pass is **not** started here. Mobile items parked for later: re-confirm the 320 px global 2 px bottom-nav overflow (pre-existing, not login-specific); validate the new login at 320/375/390.

---

## 9. Risks, dependencies, open questions

**Risks (all low):**
- Login redesign touches a high-traffic, auth-critical component. Mitigate by keeping the flow/endpoints byte-identical and changing only presentation + additive UX (the §7 mockup is already behaviour-free).
- WebOTP support is browser/OS-dependent; treat it as progressive enhancement over the manual field, never a requirement.

**Dependencies:**
- L1 needs the two AKT image assets copied into the website repo's public assets (they are AKT-owned; no licensing issue).
- G1 needs `api-app-gst` to accept the website's token (same contract as the New App) — to be confirmed against staging before building.

**Open questions for the product owner:**
1. Should the **saved GST profile** (G1) also appear as an editable card in the account hub, or only prefill at checkout?
2. Desktop login: full two-panel modal at **≥ 768 px**, or reserve the brand panel for **≥ 1024 px**?
3. Is **WebOTP autofill** wanted now (L2) or deferred?
4. Confirm the backend can emit **announcement / back-in-stock** home sections to the website (H1) — if never, drop H1.

---

## 10. Evidence references

**Website (`@5647834`)**
- Login: `components/LoginModal.tsx`, `lib/auth-modal.tsx`, `lib/auth-api.ts`, `lib/auth.ts`, `lib/session.ts`
- Home: `app/page.tsx`, `lib/home.ts`, `components/HomeSections.tsx`, `lib/collections.ts`
- Discovery: `components/{CategoryNav,CategoriesBrowse,SubcategoryRail,FilterBar,FilterSheet,BrandRibbon,BrandStores,BrandStrip,RecentlyViewed,WishlistButton}.tsx`; `app/{categories,brands,collections/[slug],product-category/[...slug],product/details/[slug],search}`
- Cart/checkout: `lib/{cart.tsx,cart-types.ts,checkout-api.ts,checkout-identity.ts,cashfree-web.ts,wallet-client.ts,wallet-domain.ts}`, `app/checkout/page.tsx`
- Orders/invoice: `lib/orders-api.ts`, `app/account/orders/**` (incl. `[id]/invoice/page.tsx`, `components/account/InvoiceFrame.tsx`)
- Account: `app/account/**`, `lib/{addresses-api,support-*,account-deletion-*}.ts`
- Architecture: `middleware.ts`, `lib/config.ts`

**New App (`@4f408f7`)**
- Auth: `src/features/auth/screens/{Login,Otp,Email}Screen.tsx`, `src/features/auth/components/AuthChrome.tsx`, `src/features/auth/hooks/useAuthFlow.ts`, `src/features/auth/otp/useSmsRetriever.ts`, `src/api/{services,legacy,domain}/auth.ts`
- Home: `src/features/home/HomeScreen.tsx`, `src/features/home/sections/*`
- Services (parity check): `src/api/services/{account,auth,cart,catalog,checkout,gst,home,notifications,orders,product,search,support,wallet,wishlist}.ts`
- Tokens: `src/design-system/tokens/index.ts`
- Reference assets: `assets/auth-otp.webp` (1568×1003), `assets/akt-mark.png` (410×205)

**Deliverables of this task**
- This report.
- Interactive login mockup (3 states): https://claude.ai/artifact/Vsv1fbHV4KV9KM89trzxX8

---

*Discovery complete. No source, backend, API, schema, flag, branch, deploy or merge change was made. Awaiting review and approval before any implementation.*
