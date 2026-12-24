# P10 — Website V2 Closure & Final Production Gate

**Date:** 2026-12-20
**Purpose:** Close the owner's 7-item post-P9 mandate. Every item is reported **PASS / FAIL / BLOCKED / NOT TESTED** with evidence, and §8 is the single consolidated gate with every item explicitly closed or clearly outstanding.
**This document executes nothing in production.** No prod deploy, DNS/proxy, image build, backend/flag/Cashfree change. Go-live remains gated on explicit human approval under `migration/CLAUDE.md`.

Scope note: V2 is a **stateless BFF** over the shared New-App `react-api`. Commerce authority (PAID/terminal status, wallet HOLD/SETTLE/RELEASE, coupon reservation) stays entirely in the backend. Nothing in this closure changed backend logic, API contracts, scheduler config, or production data.

---

## 1. Staging SHA reconciliation — **PASS**

**Question:** reconcile P0's reported staging SHA (`2bf8e47`) against the earlier deployment record (`4258aed`).

**Established (evidence):**
- **Current staging = git `2bf8e47` on branch `main`.** Proven by the running container's `org.opencontainers.image.revision` label, not by inference.
- Live image is tagged **`:latest`** (`sha256:ff406106…`).
- **`4258aed` is an older *ancestor* of `2bf8e47`** (PR #39, Dec 7; ~123 commits behind), i.e. a superseded prior deploy — **not a divergent branch.** `sha-45624f6` (PR #22, Dec 5) is likewise a clean ancestor. History is linear; P0's SHA is correct.

**Process caveats (not defects, but rollback hazards — carried to §7/§8):**
1. The live image carries only the mutable **`:latest`** tag; there is **no immutable `sha-2bf8e47`** tag and it is not digest-pinned.
2. The on-box `docker-compose.deploy.yml` is **stale at `sha-b048e3b`** (~46 commits behind). Running the documented rollback *as-is* would silently revert staging to a Dec-11 build. **Repin before relying on rollback.**

---

## 2. P7-1 — production-gate `API_ALLOW_SELF_SIGNED` — **PASS** (isolated PR #50)

**Fix:** `lib/config.ts` now routes the decision through a pure, exported `selfSignedTlsDecision(env)`:
- Not requested → TLS verification **ON**.
- Requested **and** `NODE_ENV==='production'` → **IGNORED**, TLS stays **ON**, `console.error` emitted. TLS can no longer be disabled process-wide by a misconfigured prod deploy.
- Requested in non-prod → honoured (dev convenience preserved).

**Evidence:** `lib/__tests__/config-tls-guard.test.ts` — 5 tests incl. import-time bootstrap (prod+flag ⇒ `NODE_TLS_REJECT_UNAUTHORIZED` undefined; dev+flag ⇒ `'0'`). `typecheck` clean. **PR #50 open, bound, mergeable — not merged.**

---

## 3. P3-2 — resume/restore regression coverage — **PASS** (isolated PR #51)

The New App resumes via an Outcome-A/Outcome-B **reorder** flow (`restoreCart` / `restoreStock` / `unifiedContinue`). **V2 uses a different, backend-idempotency model** (`resolveIdentity` + `basketKey`): the same basket reuses the same `client_order_ref` → same order, wallet HOLD and **coupon reservation**. Coverage was closed both ways:

- **`lib/restore-plan.ts`** — faithful **pure** port of the New App source of truth (`restorePlan.ts` + the `useOrders.ts` classifiers), ready for Phase-C wiring; no screen calls it yet:
  - `planRestoration` / `restorationNotice` / `nothingRestorableMessage` (**restoreStock**) — predicts the post-reconciliation cart so an all-out-of-stock order **never posts** to `api-reorder` (which would DELETE the cart and put nothing back).
  - `isUnconfirmedRestore` (TIMEOUT/NETWORK ⇒ outcome unknown) + `isCartUntouchedRefusal` (REORDER_IN_PROGRESS / CART_SCOPE_INVALID, by `serverCode`) — the **restoreCart** safety boundary.
- **`restore-plan.test.ts`** — canonical restoreStock matrix + classification table.
- **`resume-restore-parity.test.ts`** — maps the canonical invariants onto V2's real `resolveIdentity`: **coupon reservation preserved** (same basket+coupon reuses the order, app applies/removes nothing; coupon swap/removal mints fresh), **restoreCart** multiset-match (add/remove/qty ⇒ fresh), **unifiedContinue** (U1/U2 resume-vs-fresh + terminal/wrong-user guards).

**Evidence:** `typecheck` clean; full suite **783 passing (+28)**, no regression. **PR #51 open — not merged.**
**Outstanding (fast-follow, not blocking):** the Outcome-B reorder orchestration + stateful retry latch, and feeding `resumeEligibility`/declined-card from a live `api-view-order`, are the **Phase-C** build item (documented in `lib/restore-plan.ts`, `lib/resume.ts`).

---

## 4. Route-by-route UI & browser interaction audit — **PASS** (1 marketing finding)

Live on `v2.mrtechnobaba.co.in`, **desktop (1280) and mobile (375)**. This supersedes treating P5/P6 as the acceptance audit.

| Interaction | Desktop | Mobile | Evidence |
|---|---|---|---|
| Initial page render | PASS | PASS | Home `domInteractive` 106ms / load 120ms; H1 present; **no horizontal overflow** |
| Main menu / nav | PASS | PASS | Desktop header link row + Shop-by-Category grid; mobile drawer (Account/Home/All Categories/Shop by Brand/Wishlist/Support) + bottom tab bar |
| Category switching | PASS | PASS | `/categories` (24 links) → `/product-category/power-supply` SSR, canonical = full hierarchical path |
| Page jumping (deep link) | PASS | — | Deep category SSR renders directly, H1 + 24 products, no overflow |
| Scroll restoration | PASS | PASS | Listing scrolled → PDP (opens at 0) → Back restores **exactly** (desktop y=1600, mobile y=1400) |
| Browser Back / Forward | PASS | PASS | Back returns to listing+scroll; Forward returns to PDP URL |
| Product listings | PASS | PASS | 24 products, grid intact, no overflow |
| Cart | PASS | PASS | `/cart` renders, "2 items · 6 pieces", ₹1,134, no overflow |
| Checkout | PASS | PASS | `/checkout` renders (signed in), address/delivery/price panel; mobile pay-bar |

**Finding — UI-AUDIT-1 (MED, marketing; not commerce):** On **every** route the console shows the GTM-fired **Google Ads conversion/remarketing pixel blocked by CSP** — `googleads.g.doubleclick.net/pagead/viewthroughconversion/…` violates `script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://sdk.cashfree.com`. In production this **breaks Google Ads conversion tracking + remarketing**. Fix: add `https://googleads.g.doubleclick.net https://www.googleadservices.com` (and typically `https://www.google.com`) to `script-src`. Extends the P7-4 CSP item.
**Carried (known):** P6-1 — listing layout overflow at the 320px floor (open redesign PR #44 addresses it).

---

## 5. Cashfree sandbox payment-to-PAID + controlled staging reconcile — **BLOCKED**

**What was verified (PASS sub-steps, with evidence):**
- Checkout → **order placement works**: delivery selectable (Borzo ₹99), grand total ₹1,233, "Place order" mints an order.
- **Cashfree SDK opens correctly in SANDBOX** — `sdk.cashfree.com/js/v3/…/ping_atom.html?context=**sandbox**`, modal shows AKINFO TOOLS PRIVATE LIMITED, **₹1,233**, phone +91 9693127455. Config is sandbox as expected (staging image).
- **Terminal/closed handling works**: when a payment window lapses, V2 marks the order **closed/terminal** — "This order is no longer open for payment. If you were charged, it will be reconciled automatically." (order `2074841797768561`). Next checkout mints a **fresh** order (terminal→fresh).
- **Cart preservation works**: after a terminal order the cart is intact (2 items · 6 pieces) — the idempotency-ref model does not consume the cart.

**Why PAID could not be reached (the blocker):** no completion path is available to an automated agent within the safety rules:
- **Net Banking** (the only credential-free sandbox path) returns **"Session Expired"** reproducibly at "Proceed to Pay" — captured twice (Request IDs `CH-20261220-174035-T3O9SD`, `CH-20261220-181150-XJT670`), including on a deliberately fast (~15 s) run, so it is **not** a latency artifact.
- **UPI** is **scan-QR only** (5-min window, needs an external UPI app) — no typeable "Pay by UPI ID" field.
- **Card** would require **entering a card number**, which remains **prohibited for an automated agent even under explicit authorization**; this step must be performed by a human.
- **Wallets** require third-party wallet auth.

**Result:** payment-to-PAID is **BLOCKED**, not FAIL — the backend PAID path was never exercised. **A test that was not executed is BLOCKED.**
**Plausible root-cause to investigate (flag):** the reproducible premature "Session Expired" is consistent with the **AKT five-clock timezone hazard** (PHP CLI runs Europe/Berlin): a Cashfree `order_expiry_time` computed on a skewed clock would expire the session almost immediately. Worth confirming against the backend order-creation payload before go-live, since it would also affect production net-banking.
**To complete (human):** a human finishes one order on staging via a **Cashfree sandbox test card** on the Card screen (or scans the QR with a sandbox UPI app); then the controlled staging reconcile (manual, because staging lacks the cron — production has it) flips it to PAID and the mapping can be verified. This is runbook `P8_PAYMENT_PAID_MANUAL_QA.md` / gate **G2**.

---

## 6. P9 decisions resolved — blocker vs fast-follow

| Decision | Recommendation | Rationale |
|---|---|---|
| **P1-1** declined-card reads resumable | **Fast-follow (NOT a blocker)** | `classifyOrderOutcome` (payment-flow.ts) is order-level: a declined card correctly leaves the order **ACTIVE/resumable** — commerce-safe (no double-charge, no stuck order), and the **Cashfree SDK shows the decline in-sheet**. A distinct V2 "declined — retry" state needs the backend to expose **attempt-level** status (a contract change); defer with resume Phase C. |
| **P3-2** resume test coverage | **Resolved (this session, PR #51)**; residual Phase-C wiring is **fast-follow** | Pure restore logic ported + parity tests added. The resume-from-Orders browser flow is the documented Phase-C build item, not a test gap. |
| **P7-2** server-side noindex on gated routes | **Fast-follow (NOT a blocker)** | On prod, `app/robots.ts` already **disallows** `/cart /checkout /account /wishlist`, and account sub-pages (support/wallet/wishlist) carry `robots:{index:false}`. Gap: `/cart`, `/checkout`, and `/account` root/`layout.tsx` lack a per-route `noindex`. These are auth/session-gated with no inbound links, so leak risk is minimal. **Trivial 3-line hardening** (add `robots:{index:false,follow:false}` to `app/account/layout.tsx` + `app/cart/page.tsx` + `app/checkout/page.tsx`) — recommend bundling into the next PR. |

**No P9 decision is launch-blocking.**

---

## 7. Production environment config + rollback — **PASS (enforcement) / GAPs (plumbing)** — *not deployed*

**Independently verified PASS:**
- **F1 fail-closed** identity secret (`checkout-identity.ts:101-110`) — a missing/short `AUTH_COOKIE_SECRET` refuses to sign rather than minting a forgeable identity.
- **Read-only write-guards** PASS; **Cashfree safe default** PASS; **cookie `Secure`** defaults on (unset `COOKIE_SECURE`).
- **Rollback design sound**: V2 is a stateless BFF with **no DB/ORM/migration** in-repo — rollback is a **traffic flip / SHA-pin bump + `up -d --no-deps --force-recreate web`**, instant and rebuild-free; legacy stays warm. Rotating the identity secret only costs a fresh basket identity (safe).

**GAPs to close before cutover (plumbing, not architecture):**
1. **No production compose file exists**; `docker-compose.prod.yml:5` pins **`:latest`**, not a SHA.
2. The **SHA-pin override is server-only / not version-controlled** — and, per §1, the on-box copy is **stale**. Back it up outside the web root and repin.
3. **No production build-args path** — `NEXT_PUBLIC_*` are build-time inlined, so a **fresh prod image** must be built with `INDEXABLE=true`, `CASHFREE_MODE=production`, prod site URL + GTM (staging image **cannot** be promoted).
4. **No prod host/domain** stood up; **CI auto-deploy is broken** (VPS secrets unset) and in any case uses `--remove-orphans` (forbidden on the shared box). Use the **manual `--no-deps`** procedure only; never run `reindex.mjs` (shared Meilisearch).

---

## 8. Consolidated final gate

| Gate / item | Status | Blocking? | Note |
|---|---|---|---|
| **Item 1** staging SHA reconciliation | **PASS** | — | `2bf8e47`@`main`; rollback repin needed (§1) |
| **Item 2 / G1** P7-1 TLS prod-gate | **PASS** | was blocking | PR #50 (not merged) |
| **Item 3 / P3-2** resume/restore coverage | **PASS** | — | PR #51 (not merged); Phase-C wiring fast-follow |
| **Item 4** route-by-route UI audit | **PASS** | — | 1 marketing finding (CSP/Ads); P6-1 carried |
| **Item 5 / G2** payment-to-PAID | **BLOCKED** | **YES** | needs human card/QR + staging reconcile (§5) |
| **Item 6** P9 decisions (P1-1/P3-2/P7-2) | **RESOLVED** | — | all fast-follow; none launch-blocking |
| **Item 7** prod config + rollback | **PASS / GAPs** | **YES (build-out)** | enforcement verified; prod env not built (§7) |
| Architecture / commerce authority (P0–P8) | **PASS** | — | no HIGH defect; stateless reversible BFF |

**Overall: CONDITIONAL GO — not yet shippable.** Two things still gate production, both expected and neither architectural:
1. **G2 payment-to-PAID** — BLOCKED pending one human-completed sandbox order + controlled staging reconcile (and worth checking the timezone/`order_expiry` hypothesis from §5).
2. **Production environment build-out** — the prod image, runtime env, host/domain, SHA-pinned compose + rollback repin (§7) must be created; they are gated, not built.

Once G2 reads PASS and the §7 build-out is green, the staging → canary → 100% sequence (P9 §4) proceeds **only on explicit human approval**, executed by a human under the deploy contract.

**Not launch-blocking (fast-follow polish):** UI-AUDIT-1 (CSP/Ads), P7-2 noindex hardening, P1-1 declined-card UX, P6-1 (320px), P7-3/4, P8-1 (no `next lint` config), resume Phase-C wiring.

### Open PRs from this closure (neither merged)
- **PR #50** — `fix(config): production-gate API_ALLOW_SELF_SIGNED (P7-1)`
- **PR #51** — `test(resume): close New App resume/restore parity coverage (P3-2)`
