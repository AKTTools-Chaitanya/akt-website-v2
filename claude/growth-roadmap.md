# AKT Website V2 — Digital Growth Roadmap (Canonical Handover)

> **Single source of truth** for AKT's SEO / Google Search / digital-growth / AI-visibility work on **Website V2** (`website_v2`, the thin-BFF Next.js storefront over the shared New-App `react-api`). We are **pausing this workstream to build Group 2 — Cashfree Payment Integration**, then resuming from here without repeating the research/audits.
>
> **Status labels:** `COMPLETED` · `IMPLEMENTED — VERIFICATION PENDING` · `PENDING` · `BLOCKED` · `NOT STARTED`.
> **Evidence discipline:** production metrics are labelled with their date and source and are **NOT current**; staging observations are labelled separately; facts and recommendations are separated; nothing is fabricated.

**As of:** 2026-12-02 · **main HEAD:** `5822033` (Phase 5 Batch 3, PR #11) · **Deployed staging:** `4e16498` at https://v2.mrtechnobaba.co.in (non-indexable) · **Production website:** `mrtechnobaba.co.in` / `akinfotools.com` — untouched throughout.

---

## 0. Growth strategy & effort allocation (agreed)
- **80%** — SEO, Google Search, digital growth, AI visibility.
- **15%** — website optimisation & CRO.
- **5%** — security & maintenance.
- **Objective:** qualified traffic → customer acquisition → conversion → **revenue**. NOT page-count / content volume for its own sake.

### KPIs & review cadence (recommended; baselines dated in §2/§7)
| KPI | Source | Baseline (dated) | Review |
|---|---|---|---|
| Organic clicks / impressions / CTR / avg position | GSC (prod) | 27,675 / 641,410 / 4.31% / 5.8 — **2026-11-29** | Weekly once V2 indexable; monthly trend |
| Non-brand organic share | GSC | brand-dominated (2026-11-29) | Monthly |
| Session→order conversion | store DB | 2.78% — **2026-12-01** | Weekly |
| Checkout completion (paid ÷ (paid+failed)) | store DB | ≈44% (177 paid vs 187 failed) — **2026-12-01** | Weekly (Group 2) |
| GA4 ecommerce funnel (view_item→purchase) | GA4 | **unavailable** (connector) / V2 events unverified in GA4 | After GA4 verification |
| Core Web Vitals (field) | CrUX/PSI | **unavailable** (staging noindex) | After production launch |
| Merchant Center approved vs rejected | Merchant | 9,843 active / 40 rejected — **2026-12-02** | Weekly |

---

## 1. SEO & Technical SEO — COMPLETED (Phases 1–5), deployed to staging
All V2-isolated; production preserved; staging non-indexable. URL structure is **identical to production** (`/product/details/…`, `/product-category/…`) so cutover preserves SEO equity.

| Area | Status | Where |
|---|---|---|
| **ED-1 discovery fix** — `/categories` directory + `/collections/{best-sellers,new-arrivals,deals}` from `api-app-home`; empty-`/search` 307→`/categories` via middleware | COMPLETED | PR #6 `4607aae`; `app/categories`, `app/collections/[slug]`, `lib/collections.ts`, `middleware.ts`, `lib/query.ts` (`isEmptyBrowse`) |
| **Homepage SEO** — self-canonical, descriptive brand title ("AKTTOOLS — Mobile & Laptop Repair Tools & Genuine Spare Parts"), OG/Twitter; factual intro + popular-category & popular-brand internal links | COMPLETED | PR #9 `8d2fbc2` (metadata) + PR #10/#11 (`components/HomeIntro.tsx`) |
| **7 priority-page metadata (CTR)** — homepage, Flash-F64 PDP, donor-/scrap-motherboard, mobile-repairing-tools, mobile-motherboard, smd-rework; fixed double-brand/double-space/mislabel titles | COMPLETED | PR #10 `dd9e226`; `lib/seo-overrides.ts`, `lib/catalog.ts` (fallback fix) |
| **Top-15 brand descriptions** (mechanic, 2uul-brand, sunshine, relife, maant, jtx, amaoe, oss-team, liulon-brand, quick, ifixes, maxx-pamma, sugon, qianli, rf4) — factual, from real products; pages had NO CMS description | COMPLETED | PR #11 `5822033`; `lib/seo-overrides.ts` |
| **3 subcategory descriptions** (power-ic [1,235 products], others-professional-tools, speaker-jali) — the only top subcats lacking CMS `seo_description`; others left untouched | COMPLETED | PR #11; `lib/seo-overrides.ts` |
| **Internal links** — homepage→categories+brands; `/categories` directory→all categories+brands; category/brand pages→products+facets (real SSR HTML) | COMPLETED | HomeIntro, `app/categories`, CatalogView |
| **Canonical handling** — clean self-canonical on every page; category/brand refinements consolidate to the clean URL; `metadataBase` from `NEXT_PUBLIC_SITE_URL` | COMPLETED | `lib/seo.ts buildMetadata`, category/PDP `generateMetadata` |
| **Robots / noindex** — env-gated (`config.indexable = NEXT_PUBLIC_INDEXABLE==='true'`): staging `Disallow:/`; prod allows + disallows cart/checkout/account/wishlist/api/`?sort=`/`?page=`; refined listings noindex,follow | COMPLETED | `app/robots.ts`; `lib/config.ts` |
| **Sitemap** — dynamic `sitemap.xml`: home + `/categories` + 6 info pages + ~37 categories + brands + 7,828 products; **noindex `/search` excluded** | COMPLETED | PR #9/#4; `app/sitemap.ts` |
| **Structured data** — PDP: Product + Offer (real INR price/availability, brand, specs; **no AggregateRating** — no review data); category/brand/subcat: **BreadcrumbList + ItemList**; global Organization + WebSite(SearchAction) + Store; Merchant `feed.xml` | COMPLETED | `lib/seo.ts` (`productSchema`, `breadcrumbSchema`, `itemListSchema`, org/website/store), `app/feed.xml` |
| **Business info / policy pages** — About, Contact, Privacy, Returns & Refunds, Shipping & Payment, Terms (server-rendered, canonical, cross-linked) | COMPLETED (content owner-confirm pending — §4 flags) | PR #8 `0965c44`; `app/{about-us,contact-us,privacy-policy,return-policy,shipping-payment-policy,terms-conditions}`, `components/LegalLayout.tsx`, `lib/legal.ts` |
| **SSR & crawler accessibility** | COMPLETED/VERIFIED | product/category names + descriptions + ItemList in server HTML (verified live) |
| **AI crawler allow-list** | COMPLETED | `app/robots.ts` (prod): GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot, Claude-Web, Google-Extended |

**Remaining technical-SEO limitations:** `llms.txt` not added (no demonstrated benefit; Google ignores it); OG `type=product` emitted as `website` (Next typing); brand/subcat descriptions are **V2 overrides — interim**, the durable fix is CMS `seo_description` (see §8); trailing-dash slugs (`donor-motherboard-`, `scrap-motherboard-`) preserved (do not change). **Production env vars (`NEXT_PUBLIC_INDEXABLE=true`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_GTM_ID`) MUST be set at the production build or the site ships noindex / staging-pointing canonicals (P0 launch gate).**

---

## 2. Google Search Console — production baseline (PRESERVED; NOT current)
**Source:** akt-advisor `get_seo` (site `https://akinfotools.com/`). **Baseline date: 2026-11-29.** Window: **last-7d vs prior-7d (connector only exposes 7-day).**
- **Totals:** clicks **27,675** (+2.3%) · impressions **641,410** · CTR **4.31%** (+0.05pp) · **avg position 5.8 (slipped from 5.2).**
- **Brand vs non-brand:** brand dominates — top queries `akinfotools, akt tools, ak info, akinfo, akt` at pos 1–1.6. **Non-brand opportunity:** product-intent queries growing (`2uul hot go` +113, `lanrui w10 multimeter probe` +45).
- **Priority pages (impr / clicks / CTR / pos):** `/` 22,061 / 5,321 / 24.1% / **9.0**; `flash-f64` PDP 7,897 / 258 / 3.3% / 4.5; `donor-motherboard-` 7,394 / 323 / 4.4% / 6.4; `mobile-repairing-tools` 6,590 / 362 / 5.5% / 6.5; `mobile-motherboard` 5,976 / 382 / 6.4% / 4.6; `scrap-motherboard-` 6,097 / 496 / 8.1% / 5.0; `smd-rework-station` 5,826 / 198 / 3.4% / 7.6.
- **Declining queries:** `ak info tools` −482, `akinfotools. com` −145, `akinfo` −107, `akt tools` −91, `f64 box price` −31. **Growing:** `akinfotools` +446, `ak info` +285, `2uul hot go` +113, `hot go 2uul` +64, `lanrui w10 multimeter probe` +45.
- **Cannibalisation:** **no page-level cannibalisation** — brand query-variant shifts resolve to the **same homepage** (`ak info tools` −482 vs `akinfotools` +446 ≈ net flat).
- **CTR issues:** homepage (pos 9 across 22k impr), flash-f64 (3.3% at pos 4.5), smd-rework (3.4% at 7.6) — addressed by Batch 2 metadata (deployed staging; effect measurable only on production once indexable).
- **Connector limitation:** only 7-day windows. **PENDING:** 28/90-day analysis + per-page query breakdowns require direct GSC access (owner).

---

## 3. Google Analytics / GA4 & Consent
| Item | Status | Detail |
|---|---|---|
| 7 ecommerce events (view_item, select_item, add_to_cart, remove_from_cart, view_cart, begin_checkout, search) | **IMPLEMENTED — VERIFICATION PENDING** | All 7 **live-verified in the dataLayer on staging** with correct GA4 payloads (value = Σ price×qty, shipping/tax separate, INR, no PII). PR #7/#10. `lib/gtm.ts`, `lib/analytics.ts`, `components/{ViewItemTracker,SelectItemLink,PurchaseTracker}.tsx` + wired into PDP/cart/drawer/checkout/search |
| **purchase** (8th event) | **LIVE — fires on backend PAID** | Group 2 landed the payment leg (PR #13). Verified end-to-end in the Cashfree **sandbox** E2E: fires **once** per backend-PAID order, deduped; value = item-total (excl shipping); `coupon` field set. Still gated **only** on `/api/payment/status` PAID; never on SDK/redirect/ACTIVE/PENDING/USER_DROPPED/TERMINATED/EXPIRED. **Wallet-only gap FIXED (2026-12-03, PR `fix/v2-wallet-only-completion`, unmerged):** a fully wallet-funded order (grand ≤ balance, no Cashfree leg) now fires `purchase` once via `confirmedPaid` on the backend's placement-time PAID (`payment_type:'Wallet'`), since `/api/payment/status` can't resolve a gateway-less order; still deduped by order id. Live-verified (order `…236548`, value 998, 1 event). |
| Consent Mode v2 | COMPLETED/VERIFIED (staging) | Default-**denied** before GTM (`Analytics.tsx` beforeInteractive, `ads_data_redaction`+`url_passthrough`); banner **Decline / Analytics only / Accept all**; "Analytics only" grants analytics, keeps ads **denied** (verified); choice persisted + re-applied; footer "Cookie settings" re-opens. `components/ConsentBanner.tsx`, `CookieSettingsButton.tsx` |
| Dedup | COMPLETED | fire-once guards (rerender/refresh/navigation); purchase deduped by transaction id (localStorage) |
| GTM container | — | **`GTM-W7P4G5S`** (set on staging); GA4 lives inside the container (no hardcoded `G-…` in code — no duplicate tags) |
| **GA4-property receipt (end-to-end)** | **NOT VERIFIED** | The in-app browser logs only same-origin requests, so the GA4 collect hit is not observable client-side. **We do NOT claim end-to-end GA4 delivery.** |

**Owner actions to close GA4 verification (BLOCKED on access):**
1. In GTM `GTM-W7P4G5S` (Preview): confirm a **GA4 Configuration tag** + **GA4 Event tags** triggered by Custom-Event triggers on the 7 events (and purchase later), with the **`ecommerce` dataLayer** mapped; share the **GA4 Measurement ID (G-…)**.
2. In **GA4 → DebugView / Realtime**: confirm each event + parameters arrive.

---

## 4. Google Ads & Merchant Center
### Merchant Center — PRESERVED (production, feed id `724780913`, **2026-12-02**)
- active **9,843** · pending 2 · **disapproved 40** · total 9,885. (Was 46 at the 2026-12-02 audit start; evolved to 40.)
- **Rejection breakdown:** Promotional overlay on image **18** · Mismatched product availability **8** · Invalid sales price **6** · Product page unavailable **6** · Pending online store check **2**.
- **Corrections (owner / feed — NOT modified here):** overlays → clean product images (image source); availability → generate feed availability from live stock (V2 `feed.xml` already does; the production legacy feed may be stale); invalid sale price → fix `pro_discounted_price`/`pro_actual_price` for the 6; page-unavailable → drop discontinued items from the feed; pending → clears itself.
- **Limitation:** per-product IDs/URLs for each rejection require the **Merchant Center UI** (`merchants.google.com/mc/items/disapproved`) — not exposed by the connector.

### Google Ads — EVIDENCE GAP (document, not invent)
- Observed on staging: a **Google Ads conversion/remarketing tag fires via GTM post-consent** (`doubleclick.net/.../viewthroughconversion/11174787965`). This confirms the GTM container carries Google Ads tags; it is **not** campaign evidence.
- **No Google Ads account access / campaign, budget, bid, conversion or ROAS data is available via the connectors.** No campaign findings, baselines or optimisation observations can be stated. **PENDING owner access.** No campaigns/budgets/bids were modified.

---

## 5. AI search visibility
- **COMPLETED:** AI-crawler allow-list in `app/robots.ts` (prod) — GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot, Claude-Web, Google-Extended; **SSR verified** (content in server HTML); **structured data strengthened** (Product/Offer/Breadcrumb/ItemList/Organization/WebSite) — the signals AI answer-engines use.
- **Observation:** staging is noindex with no traffic, so **no AI-citation measurement is possible yet**; `llms.txt` intentionally omitted (no demonstrated benefit).
- **Important:** **crawler access does NOT guarantee AI citations/recommendations.** AI visibility is a function of content quality, structured data, brand authority and query fit — to be measured on production.
- **PENDING (future):** once production is indexable, measure brand mentions/citations in ChatGPT/Perplexity/AI Overviews; strengthen category/brand/PDP descriptive content (the ItemList + factual descriptions help); consider passage-level citability on key PDPs.

---

## 6. Instagram & social marketing — NO WORK DONE / NO DATA (documented gap)
- **No Instagram or social-channel work has been performed in this program**, and **no connected social data is available** via the tools. The project `config.org.sameAs` lists `facebook.com/akinfotools`, `instagram.com/akinfotools`, `youtube.com/@akinfotools` — **flagged "AKT to confirm"** (unverified profile URLs used only for Organization `sameAs` schema).
- **No campaign performance, account findings, creative or social→site conversion data exists** — none is invented.
- **PENDING / NOT STARTED (recommendations):** verify the official social handles; add social profile links/schema once confirmed; set up social→site UTM tracking in GA4 (after GA4 verification); evaluate Instagram Shopping/feed alignment with Merchant data; content calendar tied to top categories/brands. Treat all of this as **future recommendations**, not completed work.

---

## 7. Website performance & CRO
### Performance (V2 staging — LAB only; field data unavailable)
- **CLS = 0** (consistent across runs) · **LCP ≈ 1.3 s** (one finalized lab reading) · **TTFB 127–330 ms** (varies) · **FCP 216 ms–1.4 s** (pane-dependent) · homepage **JS ≈ 115–141 KB** (br) · images via `/_next/image` · `next/font` · brotli.
- **INP not measured** (needs field/interaction data). **PageSpeed Insights: HTTP 429** (shared-key quota) repeatedly; staging has **no CrUX field data** (noindex, no traffic). **No authoritative Lighthouse/field CWV is claimed.** **PENDING:** run PSI/Lighthouse + CrUX on **production** after launch.
- UX: homepage/category/PDP/mobile verified — responsive, 16px gutters, **no horizontal overflow at 375px**; consent banner non-blocking.

### CRO / checkout funnel (PRODUCTION store DB — the biggest lever)
- **2026-12-01:** 177 paid orders, ₹454,265, AOV ₹2,566, CVR 2.78%, **187 failed**. **30-day (to 2026-12-01):** ~150–180 paid/day vs **164–271 failed/day**; **6,671 failed**, nominal "lost value" **₹3.52 crore** — an **upper bound** (New App mints an order ref per Pay tap ≈16% duplicate fan-out, and counts `USER_DROPPED`/abandoned-before-attempt as "failed").
- **The dominant drop-off is begin_checkout / payment-initiation → PAID**, not discovery or cart. This is **production New-App** behaviour; **V2 has no payment leg yet** — Group 2 must get idempotency, PAID-gating and recovery right.
- **Known bottleneck:** payment completion. **PENDING:** the full GA4 ecommerce funnel (step conversion rates, device/landing/source) needs GA4 property access.

---

## 8. Pending-work register (consolidated)
| Priority | Workstream | Pending activity | Status | Dependency | Next action |
|---|---|---|---|---|---|
| **P0** | Analytics | **GA4 end-to-end verification** (tags/triggers/property/DebugView) | BLOCKED | GTM `GTM-W7P4G5S` + GA4 property access | Owner grants access; confirm GA4 Ecommerce tags + DebugView (§3) |
| **P0** | Revenue/Payments | **Payment leg (Group 2 — Cashfree)** — the biggest revenue lever | **DONE — PR #13 merged (`cd1ca79`)** | New-App payment rules | Core sandbox E2E PASS (SUCCESS→PAID, FAILED/USER_DROPPED fail-safe, idempotent retry, late SUCCESS, dedup); **coupon lifecycle verified** (RESERVE→CONSUME once on PAID, not on failure); **wallet lifecycle now VERIFIED genuinely** (2026-12-02: real Cashfree-sandbox top-ups; partial wallet+coupon SUCCESS HOLD→SETTLE & RESERVE→CONSUME once; FAILED settles/consumes nothing; resume/late-SUCCESS no-dup; reconciliation exact, balance ₹103) — see `docs/testing/G2.2_WALLET_COUPON_LIFECYCLE_E2E.md`. **Wallet-only completion fix DONE** (2026-12-03, branch `fix/v2-wallet-only-completion`, PR open, **not merged**): `payment_type:'Wallet'` ⇒ paid screen + cart clear + GA4 purchase once + no 2nd order; live-verified end-to-end (order `…236548`), 207 tests pass. **Sheet-close recovery FIXED** (2026-12-03, branch `fix/v2-checkout-recovery`, separate PR, **not merged**): Back / UPI-Back / confirmed-FAILED no longer stick on "Opening secure payment…" — `launchCashfreeCheckout` races `checkout()` vs a DOM close-detector (`#cashfree-modal-container` removal), a StrictMode-safe `aliveRef`, a focus/visibility re-verify for external-tab returns, and a "Finish your payment / Continue payment ₹X" recovery screen that resumes the SAME order+session (idempotency; no duplicate). Live-verified: Back→resume→late-SUCCESS (`…279276`, purchase ×1, coupon consumed once), FAILED→ACTIVE recovery (`…280281`), refresh→same-order resume; 207 tests pass. Traceability matrix + evidence: `docs/testing/G2.2_WALLET_COUPON_LIFECYCLE_E2E.md`. Remaining: no proactive resume banner on a fresh re-entry (needs a My-Orders/outstanding surface). Follow-ups → G2.3/G2.4 (resume/My-Orders UI / order history / BASKETTERM / RECONCILE). |
| **P0** | Launch config | Set prod `NEXT_PUBLIC_INDEXABLE=true` / `NEXT_PUBLIC_SITE_URL` / `NEXT_PUBLIC_GTM_ID` | PENDING | Production build/env | Verify built robots.txt=allow + canonicals=prod domain before first indexable deploy |
| **P1** | UX / UI | **G3.1 complete website UI/UX audit — DONE** (2026-12-03, audited main `864cada`; report `docs/testing/G3.1_WEBSITE_UIUX_AUDIT_2026-12-03.md`). Full route/template/viewport (320–1920)/navigation/interaction/console-network-a11y-perf sweep. **24 findings: 0 P0/P1, 14 P2, 10 P3**; navigation+history + core commerce interactions PASS. **Audit-only — no code/CSS/backend/config changed, nothing merged/deployed.** | **AUDIT COMPLETE — implementation PENDING approval (now folded into G3 below)** | Owner approval | UI-refinement fixes (filters drawer D-03, checkout stacking/hang D-09/D-07, PDP returns D-14, sign-in sheet D-02/D-05, branded 404 D-01, shadow tokens D-01b, a11y/polish) now sequence **inside the expanded G3** (Phase A groundwork + Phase A discovery). Catalog-data items (D-16, incl. the `comming-soon` category) escalate to CMS owner. |
| **P1** | Discovery + Account | **G3 EXPANDED (2026-12-03): product discovery, category architecture & My Account gap analysis — DONE.** Scope corrected: G3 is no longer UI-polish only. Report `docs/architecture/G3_PRODUCT_DISCOVERY_AND_ACCOUNT_GAP_ANALYSIS.md` (inspected V2 `864cada`, New App `15925c5`, legacy `akinfotools.com`). **Findings:** backend taxonomy is **3-level (12 cat / 64 subcat / 130 subsubcat)**; V2 already resolves it + renders breadcrumbs but has **no browse UI** (no mega-menu/subcategory rail) and **over-broad sub-subcategory PLPs** (one real backend dep: add `sscat_id` to `api-app-search`, behind a flag, index already supports it). My-Account **gaps in V2:** wallet (balance/history/top-up), orders (list/detail/tracking/invoice/reorder), support/complaints, account deletion, fuller hub — all reuse **existing production `react-api`** (auth + addresses already done; refunds & profile-edit have **no backend**). **Discovery/architecture only — NO code/CSS/backend/PHP changed, no new endpoints, nothing merged/deployed.** | **ARCHITECTURE COMPLETE — implementation PENDING approval** | Owner approval; one backend dep (`sscat_id`) under `migration/CLAUDE.md` deploy contract | Owner approves phased build: **A** category mega-menu/drill-down + mobile filter sheet (+ **Phase 0** backend `sscat_id`), **B** wallet, **C** orders, **D** support, **E** deletion/hub. Reuse shared APIs only; preserve all checkout/payment/wallet/coupon invariants. |
| **P1** | Merchant | **40 rejection corrections** (overlay 18 / availability 8 / sale-price 6 / page-unavailable 6) | PENDING | Merchant UI + image/feed/data | Owner pulls item IDs; fix per §4 (no live-feed change by us) |
| **P1** | SEO content | **CMS `seo_description` backfill** for the 15 brands + 3 subcats; then **retire V2 overrides** per page | PENDING | Backend/CMS (owner) | Backfill CMS; remove the corresponding `lib/seo-overrides.ts` entries |
| **P1** | SEO data | **28/90-day GSC analysis** + per-page query breakdowns | PENDING | Direct GSC access | Owner exports deeper windows |
| **P1** | Ads | **Google Ads review & optimisation** (campaigns/budget/ROAS) | BLOCKED | Google Ads account access | Owner grants access; then audit |
| **P2** | Performance | **Production Core Web Vitals** (PSI/Lighthouse/CrUX) | PENDING | Production launch (indexable) | Measure after launch; fix any LCP/INP regressions |
| **P2** | AI visibility | Measure AI citations; strengthen descriptive content | PENDING | Production indexable | Post-launch AI-engine checks |
| **P2** | Social | **Instagram/social** setup, UTM tracking, content | NOT STARTED | Confirmed handles + GA4 verification | Verify handles; add schema + UTM |
| **P3** | SEO ops | **Ongoing SEO monitoring & performance reviews** | PENDING | Production live | Weekly GSC/CVR, monthly trend (KPIs §0) |

---

## 9. Project history & implementation references
### Phase status (SEO/Growth track)
| Phase | PR | main commit | What | Status |
|---|---|---|---|---|
| 1 — ED-1 discovery | #6 | `4607aae` | /categories + /collections; empty-search redirect | COMPLETED |
| 2 — GA4 + Consent | #7 | `6fed330` | 7 events + Consent Mode v2 (corrected `f9fa4ef`) | IMPLEMENTED — GA4 receipt pending |
| 3 — Info pages | #8 | `0965c44` | 6 policy pages + wishlist cleanup | COMPLETED (content owner-confirm) |
| 4 — SEO structured data | #9 | `8d2fbc2` | category Breadcrumb+ItemList+OG; homepage canonical; sitemap | COMPLETED |
| 5 Batch 1 — Growth audit | — | — | GSC/GA4/Merchant/store-DB audit | COMPLETED (`PHASE5_GROWTH_AUDIT.md`) |
| 5 Batch 2 — CTR metadata | #10 | `dd9e226` | 7 priority pages + homepage intro/links; GA4 verification (partial) | COMPLETED (metadata) |
| 5 Batch 3 — Brand/subcat | #11 | `5822033` | 15 brand + 3 subcat descriptions; homepage brand links | COMPLETED |

### Key staging revisions (immutable GHCR images `ghcr.io/akttools-chaitanya/akt-website-v2:sha-…`)
`4f6b192` (foundation) → `8bddc00` (ED-1) → `60f8e69`/`4e58a7d` (GA4) → `f9fa4ef` (GA4 corrections) → `56eab78` (info pages) → `c3a2740` (SEO Phase 4) → `58877d1` (Batch 2) → **`4e16498` (Batch 3 — current)**. Rollback tags preserved on the VPS (`…:rollback-<sha>`).

### Deployment mechanism (established)
CI (`.github/workflows/deploy.yml`) builds the immutable image on push-to-main **or `workflow_dispatch`**; the deploy job fails by design (missing VPS SSH secrets). **Manual deploy** (ssh `akt`, `/opt/akt-website-v2`): pull `:sha-…` → tag `:latest` → `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --no-deps --force-recreate web`. **Preserve `aktv2-meili`** (`--no-deps`). Verify via the image `org.opencontainers.image.revision` label.

### Key source files / mechanisms
`lib/seo.ts` (buildMetadata + schema builders), `lib/seo-overrides.ts` (path-keyed title/description overrides — **V2-isolated, interim**), `lib/legal.ts` (verified business facts + flags), `lib/analytics.ts` + `lib/gtm.ts` (GA4 + consent), `lib/catalog.ts`/`lib/app-search.ts`/`lib/home.ts` (catalogue/search/home via shared APIs), `app/robots.ts`, `app/sitemap.ts`, `app/feed.xml`, `app/product-category/[...slug]`, `app/product/details/[slug]`, `app/categories`, `app/collections/[slug]`, the 6 info pages, `components/{ConsentBanner,CookieSettingsButton,HomeIntro,LegalLayout,ViewItemTracker,PurchaseTracker,SelectItemLink,JsonLd}.tsx`.

### Detailed reports (in `docs/architecture/`, internal — not committed to the repo)
`PHASE5_GROWTH_AUDIT.md`, `PHASE5_BATCH2_SEO_GA4_REPORT.md`, `PHASE5_BATCH3_SEO_REPORT.md`, `website-v2-seo-performance-ai-audit-2026-12-02.md`, `ed-1-empty-browse-investigation-…`, `phase-1-ed1-…`, `phase-2-ga4-…`, `phase-3-info-pages-…`, `phase-4-seo-…`. (The `phase-5a*/5b*` and `phase-c/d/e` reports are the **payment/commerce (Group 2) track**, separate from this growth roadmap.)

### Important decisions
- V2 preserves production URL/slug structure → SEO equity carries at cutover.
- Brand/subcat descriptions done as **V2 overrides** (fast, isolated) with a documented path to CMS backfill — never fabricated.
- **No AggregateRating** emitted (no real review data) — avoids spam-policy risk.
- Purchase **only** on backend-confirmed PAID — never browser events.
- Staging intentionally noindex; production indexing is env-gated.

### Known limitations / unresolved
GSC 7-day only; GA4 ecommerce funnel + property not accessible; PSI 429 + no CrUX; Merchant per-product IDs need UI; Google Ads + social accounts not accessible; business-page content needs owner confirmation (address store 110005 vs registered 110060; support email; return window; shipping charges/timelines); purchase event dormant until the payment leg.

---

## 10. Resuming after Group 2
When Cashfree Payment Integration is complete & validated: (1) wire & verify the **purchase** event (it's ready); (2) close **GA4 end-to-end verification** (owner access); (3) set production env gates and launch indexable; (4) measure production CWV + the real GA4 funnel; (5) work the **P1** backlog (Merchant fixes, CMS backfill, deeper GSC, Ads); (6) start AI-visibility and social tracks. This document is the single source of truth — **resume here without repeating the audits.**
