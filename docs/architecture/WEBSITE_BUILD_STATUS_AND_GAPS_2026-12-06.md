# AKT Tools — New Website: Complete Build Status & Gap Audit

**Date:** 2026-12-06 · **Branch:** `main` @ `eff46a9` · **Staging:** https://v2.mrtechnobaba.co.in (image `sha-eff46a9`)
**Reference:** New App `release/akt-v53-five-workstreams` @ `4f408f7` (functional source of truth)
**Backend:** shared production react-api (staging `mrtechnobaba.co.in` / prod `akinfotools.com`) — reused, no new endpoints.

> Companion to `WEBSITE_VS_NEW_APP_FEATURE_PARITY_AUDIT.md` (the discovery audit). This is the **current
> shipped status**: what is done, what is partial, what is missing, and whether anything blocks launch.

---

## 1. Verdict

**The full commerce journey is built, live on staging, and matches the New App:** browse → search →
product → cart → coupon → checkout → pay (Cashfree) → order tracking → GST invoice → reorder, plus the
complete account area (orders, addresses, wallet, wishlist, help & support, account deletion) and OTP
sign-in (now redesigned). **No customer-facing commerce capability is missing.**

What remains is **polish and two convenience features** (login L2/L3, saved GST profile), one **unbuilt
deletion phase**, and **infrastructure** (CI auto-deploy) — none of which block the core experience.
Details below.

---

## 2. Feature-by-feature status (vs New App)

Legend: ✅ Done · 🟡 Partial · ⬜ Missing/not built · ➖ N/A to web

### A. Authentication & session
| Feature | Status | Notes |
|---|---|---|
| Phone → OTP → email sign-in (shared APIs, raw-token, httpOnly) | ✅ | Functionally complete since launch. |
| Server-authoritative identity (AKT-IDOR), cart sync on login | ✅ | `validatedSession()`; `useCart().refresh()`. |
| **Login redesign L1** — two-panel desktop modal + tablet/mobile tiers + success state | ✅ | Shipped (PR #32), live on staging. |
| **Direct checkout login** (no intermediate sign-in page) | ✅ | Shipped (PR #32). |
| Login L2 — six-cell OTP, WebOTP autofill, backend-driven resend countdown | ⬜ | Planned next tranche. Polish, not blocking. |
| Login L3 — account-deleted / session-expired messaging, email-gate resume | ⬜ | Planned. Polish, not blocking. |

### B. Home & navigation
| Feature | Status | Notes |
|---|---|---|
| Sectioned home from shared `api-app-home` (hero, categories, brands, shelves) | ✅ | Same config/data as the New App. |
| Buy-again / Order-again, Recently viewed | ✅ | Signed-in. |
| Category mega-nav, top nav, bottom nav (responsive) | ✅ | |
| Every `HomeSectionKind` rendered (announcement, back-in-stock) | 🟡 | Verify the two rarer kinds are handled. Low risk. |

### C. Product discovery
| Feature | Status | Notes |
|---|---|---|
| Category / subcategory browse, brands, collections | ✅ | Full taxonomy. |
| Listing + filters/sort (filter sheet on mobile) | ✅ | |
| Product detail (PDP) | ✅ | |
| Search + suggestions | ✅ | |
| Sub-subcategory **filtering** | 🟡 | Breadcrumbs/URLs correct; 3rd-level filter blocked on backend `sscat_id` param (not simulated — matches New App). |

### D. Cart & checkout
| Feature | Status | Notes |
|---|---|---|
| Cart (server-authoritative), coupons, wallet, delivery options | ✅ | |
| Checkout money (taxable/GST/shipping/total) server-computed | ✅ | |
| Payment via Cashfree Web SDK | ✅ | Server-side order creation identical. |
| GST invoice at checkout (per-order entry) | ✅ | |
| **Saved GST profile** (persist + prefill, New App `api-app-gst`) | 🟡/⬜ | Website re-enters GSTIN each order; no saved profile. Backend exists → **frontend-only** (workstream G1). |

### E. Post-order commerce
| Feature | Status | Notes |
|---|---|---|
| Orders list, order detail, order tracking | ✅ | |
| GST invoice (authenticated, paid-only, sandboxed) | ✅ | |
| Reorder | ✅ | |

### F. Customer account
| Feature | Status | Notes |
|---|---|---|
| Account hub, addresses (CRUD+default+pincode), wallet, wishlist | ✅ | |
| Help & Support (list/detail/create/follow-up/reopen) | ✅ | G3.6 Phases 1–3. |
| Account deletion — request + OTP + typed DELETE | ✅ | G3.7 Phases 1–2. |
| Account deletion **Phase 3** — post-deletion session teardown + completion screen | ⬜ | Not authorized/built. Separate tranche. |
| Profile **view** | ✅ | From validated session. |
| Profile **edit** | ➖ | No backend endpoint in either app. |

### G. Other
| Feature | Status | Notes |
|---|---|---|
| Static/legal pages (about, contact, privacy, returns, shipping, terms) | ✅ | Website superset (SEO). |
| Push / in-app notifications | ➖ | New App uses native FCM device push — not a web parity item; web-push would be a new feature. |

---

## 3. What is left (actionable, prioritised)

| # | Item | Type | Priority | Blocks launch? |
|---|---|---|---|---|
| 1 | **CI auto-deploy fix** (set `VPS_*` secrets; prefer a dedicated least-privilege key) | Infra | **P0 before prod** | Not staging; **required before prod** |
| 2 | Login **L2** (6-cell OTP, WebOTP, backend resend countdown) | Frontend | P3 polish | No |
| 3 | Login **L3** (deleted/expired messaging, email-gate resume) | Frontend | P3 polish | No |
| 4 | **Saved GST profile** (G1) — BFF over existing `api-app-gst` + prefill | Frontend | P2 | No |
| 5 | Account deletion **Phase 3** (session teardown + completion screen) | Frontend | P2 | No |
| 6 | Home **section-kind** coverage check (announcement / back-in-stock) | Verify | P3 | No |
| 7 | Sub-subcategory **filtering** | Backend (`sscat_id`) | P2 | No |
| 8 | Dedicated **mobile** browser verification pass | QA | P2 | No |

**Explicitly out of scope / not parity:** web push notifications (native-only), profile edit (no backend).

---

## 4. Architecture health (unchanged — sound)
One shared backend reused; no `storefront_v2`; no duplicated business logic; server-authoritative money
and identity; single raw-token header contract; BFF boundary + same-origin CSRF; read-only prod guard.
No architectural remediation needed.

---

## 5. Launch-readiness summary
- **Staging:** everything above marked ✅ is live and verified on `https://v2.mrtechnobaba.co.in`.
- **Blocking before production:** only **#1 (CI auto-deploy / deploy key hygiene)** is a true pre-prod
  requirement. Everything else is enhancement or a separate, independently-shippable tranche.
- **Nothing in the core customer journey is missing.**
