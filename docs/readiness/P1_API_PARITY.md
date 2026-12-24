# P1 — AKT Website V2: Complete API Parity Audit

**Phase:** P1 — API Parity (read-only; **no code changed**).
**Date:** 2026-12-20.
**Method:** two inventories from P0 (App ~53 endpoints; Website 42 BFF routes + SSR reads) + two parallel contract-diff sweeps that traced each shared endpoint from the helper **through to the actual value passed by the caller/route** (money-critical; everything else + coverage).
**Reference:** New App branch `integration/cfupiweb-v54` @ `4e94067`.

---

## Headline verdict

**API parity is strong and architecturally compliant.** Both clients call the **same shared react-api** with the same transport (urlencoded POST, raw `Authorization: <token>`, IDOR identity bound to token). **No class-D (new business API). No committed local authoritative value. No HIGH-risk divergence.** The browser never prices an order; the backend's `order_amount` is always the charge.

- **1 MED** behavioural gap (payment-status verdict depth — a declined card reads as *resumable* on web).
- **~6 LOW / feature-parity** items (collection-page depth, PDP `slim` payload, deletion-status poll, dead guard-less helpers, submit timeout, dropped-txn semantics).
- The two most alarming-looking items — coupon `total_value` and submit `total` — are **verified parity** once the caller is followed (stale param *names* in the App, correct *values*).

---

## 1. Parity matrix

Legend — **Contract**: ✅ compatible / ✅* compatible-with-note. **Dup logic**: No / *Display-only* (E, never overrides backend). **Result**: PASS / PASS* (note) / GAP / APP-ONLY.

### Auth & OTP
| Feature | App endpoint | Website route | Backend endpoint | Contract | Dup logic | Result |
|---|---|---|---|---|---|---|
| Send OTP | api-mobile-login | /api/auth/send-otp | api-mobile-login | ✅ | No | PASS |
| Resend OTP | api-resend-otp | /api/auth/resend-otp | api-resend-otp | ✅ | No | PASS |
| Verify OTP | api-verify-otp | /api/auth/verify-otp | api-verify-otp | ✅ | No | PASS |
| Email completion | api-verify-email-phone-otp | /api/auth/complete-email | api-verify-email-phone-otp | ✅ | No | PASS |
| Profile / session probe | api-get-profile | /api/auth/session | api-get-profile | ✅ (uid='0' placeholder, token-bound) | No | PASS |
| Logout | api-logout | /api/auth/logout | api-logout | ✅ | No | PASS |

### Cart
| Cart read | api-get-cart | /api/cart | api-get-cart (+api-view-checkout reservation flag) | ✅ | *Display* (₹→paise, cart_hash) | PASS |
| Add line | api-add-to-cart | /api/cart/items | api-add-to-cart | ✅ | No | PASS |
| Change qty | api-update-cart-item | /api/cart/items/[pid] | api-update-cart-item (type add\|minus) | ✅ (web maps abs-qty→delta) | No | PASS |
| Remove line | api-remove-cart-item | /api/cart/items/[pid] DELETE | api-remove-cart-item | ✅ | No | PASS |
| Clear cart | — (App removes line-by-line) | /api/cart/clear | api-clear-cart-items | n/a | No | WEB-ONLY (safe) |

### Catalog / Search / Home
| Home | api-app-home | SSR lib/home.ts | api-app-home | ✅ (web also reads api-categories-relationship for slug maps) | No | PASS |
| PDP | api-product-detail | SSR lib/api.ts/product-detail.ts | api-product-detail | ✅* (web omits `related_view:'slim'`) | No | PASS* |
| Products by ids | api-products (type=ids) | /api/products/by-ids | api-products | ✅ (both re-impose order + id allowlist) | No | PASS |
| Computed collections | api-products (hot/new/deals…) | SSR lib/collections.ts | api-products / api-app-home | ✅* depth differs | No | GAP (depth) |
| Search | api-app-search (search) | SSR lib/app-search.ts | api-app-search | ✅ identical param builder | No | PASS |
| Suggest | api-app-search (suggest) | /api/search/suggest | api-app-search | ✅ | No | PASS |
| Categories | api-categories | SSR lib/catalog.ts | api-categories | ✅ | No | PASS |
| Category tree | — (App uses own store) | SSR lib/catalog.ts | api-categories-relationship | n/a | No | WEB-ONLY (safe) |
| Subcat images | api-category-subcategories | SSR lib/catalog.ts | api-category-subcategories | ✅ (purpose differs) | No | PASS |
| Brands | api-brands | SSR lib/catalog.ts | api-brands | ✅ | No | PASS |

### Checkout / Pricing / Shipping / Address / GST / Agents
| Checkout snapshot | api-view-checkout | /api/checkout/summary + others | api-view-checkout | ✅ (uid='0', token-bound) | *Display* (grand composed from server figs) | PASS |
| Place order | api-submit-checkout | /api/checkout/place | api-submit-checkout | ✅ (posts server `grandTotal`; charge = backend `order_amount`) | *Display* (local grand = est/clamp only) | PASS |
| Courier charges | api-show-courier-charges | /api/delivery/options, summary | api-show-courier-charges | ✅ | No | PASS |
| Addresses CRUD | api-user-addresses/add/update/delete/default | /api/addresses[/id][/default] | same | ✅ | No | PASS |
| GST get/save | api-get-gst-details / api-save-gst-details | /api/account/gst | same | ✅ | No | PASS |
| Agents | api-agent-lists | /api/agents | api-agent-lists | ✅ (PII stripped) | No | PASS |

### Coupons & Wallet
| Coupon list | api-coupon-codes | /api/coupons | api-coupon-codes | ✅ | *Display* (expiry filter dup) | PASS |
| Apply coupon | api-apply-coupon | /api/cart/coupon POST | api-apply-coupon | ✅ (both post `total_value`=round(taxable+gst)) | No | PASS |
| Remove coupon | api-remove-coupon | /api/cart/coupon DELETE | api-remove-coupon | ✅ (web falls back to applied id) | No | PASS |
| Wallet balance | api-view-checkout (wallet_amount) | /api/wallet/balance | api-view-checkout | ✅ (hold-aware, never summed in browser) | No | PASS |
| Wallet history | api-user-wallets | /api/wallet/history | api-user-wallets | ✅ | No | PASS |
| Wallet top-up | api-add-wallet | /api/wallet/topup | api-add-wallet | ✅ | No | PASS |
| Top-up status | api-cashfree-payment-status (wallet) | /api/wallet/topup/status | api-cashfree-payment-status | ✅ | No | PASS |

### Payment (Cashfree)
| Order payment status | api-cashfree-payment-status (order) | /api/payment/status | api-cashfree-payment-status | ✅* **verdict depth differs** | No | **PASS\* (MED)** |
| Dropped/failed txn | api-dropped-cashfree-transactions | /api/checkout/dropped | api-dropped-cashfree-transactions | ✅* (web always `RECONCILE`) | No | PASS* |

### Orders / Post-purchase
| Order list | api-my-orders | /api/orders | api-my-orders | ✅ | No | PASS |
| Order detail | api-view-order | /api/orders/[id] | api-view-order | ✅ (web ignores `resume_*`) | No | PASS* |
| Invoice | api-view-order-invoice | lib/orders-api getInvoiceHtml | api-view-order-invoice | ✅ (html only, not guessable URL) | No | PASS |
| Track | api-track-order | /api/orders/[id]/track | api-track-order | ✅ | No | PASS |
| Buy-again | api-app-buy-again | /api/buy-again | api-app-buy-again | ✅ | No | PASS |
| Reorder | api-reorder | /api/orders/reorder | api-reorder | ✅ (web drops `restore_context`) | No | PASS* |

### Wishlist / Support / Account-deletion
| Wishlist get/add/delete | api-get/add/delete-wishlist | /api/wishlist[/items][/pid] | same | ✅ (double-nested parse) | No | PASS |
| Support inbox/create/follow/reopen | api-support-requests/customer-support/follow-up/reopen | /api/support[/ref] | same | ✅ (multipart photos; no identity sent) | No | PASS |
| Deletion request/confirm | api-request/confirm-account-deletion | /api/account/deletion/request,confirm | same | ✅ | No | PASS |
| Deletion status poll | api-account-deletion-status | — none | api-account-deletion-status | n/a | No | GAP (not built) |

### App-only (no website surface — by design)
| Push register | api-store-token | — | api-store-token | APP-ONLY (FCM) |
| Payment diagnostics | api-app-diag | — | api-app-diag | APP-ONLY (RN telemetry) |
| Restock notify | api-stock-notify-me | — | api-stock-notify-me | APP-ONLY today (web restock not built) |

**Classification tally:** every website route = **B (BFF proxy)**; 0×A, 0×D; the only **E** is *display-only* (coupon-expiry filter, grand composition) and never overrides the backend. **Zero duplicated commerce authority.**

---

## 2. Findings register (for correction phases)

| ID | Sev | Finding | Evidence | Consequence | Resolve in |
|---|---|---|---|---|---|
| P1-1 | **MED** | Website payment-status verdict is **order-level only** — reads `order_reponse.order_status`, never `payment_state`/`attempt_live`, never sends `check_attempt`. | App `src/api/legacy/checkout.ts:444-466`, `services/checkout.ts:153`; Web `lib/checkout-api.ts:426-440`, `app/api/payment/status/route.ts` | A **declined** card (order stays ACTIVE, `payment_state=failed`) shows on web as **pending/resumable**, not "failed — retry". Conservative (no false failure; same `payment_session_id` ⇒ Cashfree won't double-charge), but worse UX. Documented Phase-5B deferral. | P4/P5 (payment UX) |
| P1-2 | LOW | Web collection pages render only the **home-rail slice** (no page-2 / "see all"); App paginates hot/new/deals with an allowlist guard. | Web `app/collections/[slug]/page.tsx:28-30`, `lib/collections.ts`; App `product.ts:38,149-176` | Web collection depth < App; curated subset only. | P4/UI |
| P1-3 | LOW | Dead `lib/api.ts` helpers `getProducts`(type passthrough)/`getHome` have **no callers** AND lack the App's `COLLECTION_TYPES` allowlist guard. | Web `lib/api.ts:73,85`; `api-global-search` allowlist entry also uncalled (`api.ts:27`) | Latent fail-open "whole-catalogue on unknown type" risk **if ever wired**. Safe today (dead). | Cleanup PR |
| P1-4 | LOW | PDP omits `related_view:'slim'` → web fetches the fat related payload. | App `product.ts:61-64`; Web `lib/api.ts:80` | Bytes/perf only, no behavioural diff. | P6/perf |
| P1-5 | LOW | No `api-account-deletion-status` route on web. | App `account.ts:177`; web request+confirm only | Web confirm response already carries terminal state, so poll is low-value — note for Play/GDPR-flow parity. | P-later (account) |
| P1-6 | LOW | `api-submit-checkout` has **no client timeout** on web (App caps 40 s). | App `checkout.ts:386`; Web `lib/checkout-api.ts` | On a slow backend the place request can hang longer before the client gives up. | P6/robustness |
| P1-7 | INFO | Web always sends `RECONCILE` on dropped-txn (App asserts USERDROPPED/FAILED when it has proof). | Web `lib/checkout-api.ts:461-469` (AKT-UPIBACK) | Deliberate & safer on web (Web SDK can't tell a true dismissal from a UPI round-trip); leans on backend re-read. | None (by design) |

**Website-only routes reviewed — both safe:** `api-clear-cart-items` (/api/cart/clear — legitimate SELECT-then-DELETE, replaces retired `storefront_v2 /v2/cart/clear`, no money logic) and `api-categories-relationship` (SSR mega-menu tree + id→slug).

---

## 3. Coverage gaps (App endpoints with no website equivalent)

| Endpoint | Class | Note |
|---|---|---|
| api-store-token | (a) intentionally app-only | Native FCM push; web has no push surface. No action. |
| api-app-diag | (a) intentionally app-only | RN payment telemetry; web uses server logging. No action. |
| api-stock-notify-me | (a)/(b) app-only today | "Notify when back in stock" only on app PDP; web (email) not built → feature-parity gap if web PDP must match. |
| api-account-deletion-status | (b) not-yet-built | Low value on web (confirm carries terminal state); note for Play/GDPR parity. |
| api-products (computed-collection depth) | (b)/(c) partial | See P1-2. |

---

## 4. Exit criterion & next phase

**P1 exit criterion — met:** every customer-facing commerce operation has a **verified, documented backend source of truth** (react-api), contract-compatible with the App, with no duplicated business logic. The findings above are UX/feature-parity items (one MED, rest LOW), not architecture breaches.

**Still requires the live server (carried from P0):** OQ-1 (how react-api tags a website order's `platform`/`mobile_app_order`, gating the `Home.php:593` txn-id back-fill) and OQ-2 (the `app_wallet_hold` worker) — both are **P2** and must be read from the live react-api, not the stale snapshot.

**Next (P2):** scheduler/sweeper/worker operational audit + website-order lifecycle compatibility — resolve OQ-1/OQ-2/OQ-3 against the live backend (read-only over SSH).
