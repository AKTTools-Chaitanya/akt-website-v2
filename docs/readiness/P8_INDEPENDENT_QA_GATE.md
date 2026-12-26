# P8 — AKT Website V2: Independent QA & Production Go/No-Go Gate

**Phase:** P8 — consolidate P0–P7, run the suites independently for fresh evidence, confirm the carried-fix register, and issue the production go/no-go with gating items.
**Date:** 2026-12-20.
**Scope note:** read-only + test execution. **No order was placed** (standing test-account constraint). The one acceptance test that requires placing an order is recorded as **BLOCKED → human manual QA** (per "a test not executed is BLOCKED, not PASS").

---

## Verdict: **CONDITIONAL GO**

The migration is **architecturally compliant and commerce-safe**: every customer-facing operation resolves to the shared production **react-api** as the single source of truth, all 42 BFF routes are proxies with **zero duplicated commerce authority**, no class-D (new business API) and no committed local authoritative value exist, and website orders join the **same backend lifecycle** as App orders (`platform='m'`, `mobile_app_order=1`). Independent QA is green. **No HIGH-severity defect across eight phases.**

Production rollout is gated on **two must-items** (G1 code fix, G2 human payment acceptance test) and should-fix/polish items below. The LOW items are safe to land post-launch.

---

## Independent QA — fresh run (this phase, not inherited)

| Suite | Command | Result |
|---|---|---|
| Typecheck | `tsc --noEmit` | **PASS** (exit 0, clean) — enforced at build (`next.config` has no `ignoreBuildErrors`). |
| Unit/contract | `vitest run` | **PASS** — **755 passed, 4 skipped** across 74 files, 3.5s, **0 failures**. (The `fetch failed: offline/network` lines are the offline/error-path *assertions*, not failures.) |
| Lint | `next lint` | **Not configured** → P8-1. No `eslint`/`eslint-config-next` dependency and no config file; `next lint` prompts for setup (exit 1) and `next build` silently skips linting. **No lint gate exists.** Not a code failure — typecheck + tests carry quality — but there is no style/rule enforcement. |

The vitest suite ports the App's payment classification, poll schedule, amount/wallet/new-ref contracts, resume eligibility, and idempotency (per P3) — all green.

---

## Consolidated findings register (P0 → P7)

**Resolved during the programme:** OQ-1/OQ-2/OQ-3/OQ-5 (P0→P2, website-order lifecycle + wallet-hold worker + storefront_v2 retirement), P3-1 (MOV parity, P4), D-02/D-03/D-04/D-05 (UI sheet + mobile filters, P5/P6).

### Gating items (resolve/track before 100% production)

| Gate | ID | Sev | Item | Action |
|---|---|---|---|---|
| **G1 (must-fix)** | P7-1 | MED | `API_ALLOW_SELF_SIGNED` disables TLS **process-wide** and is not `NODE_ENV`-gated — a prod deploy carrying the flag drops all TLS validation. | One-line code fix: ignore the flag when `NODE_ENV==='production'`. |
| **G2 (must-verify, human)** | P3-3 / P4-2 | MED | **No executed payment-to-PAID test** on either client. Requires **placing a Cashfree-sandbox order** — prohibited for the agent, and **staging lacks the reconciliation cron** (P2-2), so an order would not auto-flip to PAID there. | **Human manual acceptance test** — runbook: [`P8_PAYMENT_PAID_MANUAL_QA.md`](./P8_PAYMENT_PAID_MANUAL_QA.md). Place one sandbox order → controlled staging reconcile → confirm PAID + invoice/shipping/orders_v2 projection. **Decision 2026-12-20: recorded as human manual QA** (agent will not place an order). See §Blocked below. |
| G3 (should-fix) | P1-1 | MED | Payment-status verdict is **order-level only** — a declined card reads as *resumable*, not "failed — retry". Conservative (same `payment_session_id` ⇒ Cashfree won't double-charge); known **Phase-5B** deferral. | Add `payment_state`/`check_attempt` depth, or accept the documented UX deferral for launch. |
| G3 (should-fix) | P3-2 | MED | Resume/restore **test coverage** thin (App 8 files; web only eligibility). | Port the App's resume/restore regression cases (test-coverage, not a code defect). |
| G3 (should-fix) | P7-2 | LOW/MED | checkout/cart/account are client components → **no `noindex` meta**; rely on robots.txt `Disallow` alone. | Add server-layout `noindex` so a Disallow'd URL can't be URL-indexed via external links. |

### Polish — safe post-launch

| ID | Sev | Item |
|---|---|---|
| P6-1 | LOW | Category/listing ~9px horizontal overflow at **320px only** (88px rail + 2-col grid); clean from 375px up. |
| P7-3 | LOW | Security headers **doubled** (app + nginx both set them; `X-Frame-Options: DENY, SAMEORIGIN`) — dedupe to one source. |
| P7-4 | LOW | CSP uses `script-src/style-src 'unsafe-inline'` (nonce hardening deferred); HSTS has no `preload`. |
| P8-1 | LOW | No ESLint configured — no lint gate. |
| P1-2…P1-7, P2-3/4, P3-4…6, P4-1, P5-1…4 | LOW/INFO | Collection-page depth, PDP `slim` payload, submit timeout, dead guard-less helpers, `OfflineState` coverage, aria-live on ProcessingScreen, gitignored stray files, legacy shared-cron relocation. |

### Not buildable (backend gap — out of scope)

- **Refund / cancel / profile-edit** — no backend endpoint in either client (OQ-4). Documented, not a V2 defect.
- **Sub-subcategory filtering** — needs the backend `sscat_id` param (separate task); V2 correctly renders 3rd-level breadcrumbs/URLs without claiming an unapplied filter.

---

## Blocked verification (G2) — why, and the human procedure

**Blocked, not failed.** Two independent reasons the agent cannot execute payment-to-PAID:
1. **Standing constraint** — the test account must **not place an order**.
2. **Environment** — even if authorized, **staging has no Cashfree-reconciliation cron** (P2-2: it is production-only), so a placed sandbox order stays `ACTIVE` and never auto-transitions to `PAID` without a manual invocation of the shared production-docroot cron (`Home.php::updateCashfreeTransactionId`), which is itself a production-touching action to avoid casually.

**Everything around PAID is already verified** (code + tests): the classification map, the bounded poll schedule, the `paid === order_status==='PAID'` gate, the GA4-only-on-PAID purchase event + dedup, the idempotent place path, and the "never says paid" processing UI (P3/P5/P7). **Only the live end-to-end transition is unexecuted.**

**Recommended human acceptance test** (one run, on a reconcile-cron env or with a controlled manual trigger):
1. Sign in as the test account; build a cart above MOV; place **one** order via Cashfree **sandbox** test instrument.
2. Confirm the order writes with `platform='m'`, `mobile_app_order=1`, and a `client_order_ref`.
3. Let the reconcile cron run (or invoke it once, controlled) → confirm `order_status` → `PAID`, `transaction_id` back-filled, wallet HOLD settled if used.
4. Confirm invoice-number assignment, shipping projection, and the `orders_v2` projection tag the web order correctly.
5. Confirm the website `PaymentResult` shows PAID and the GA4 purchase fires exactly once.

---

## Exit criterion & next phase

**P8 exit criterion — met:** P0–P7 consolidated; independent QA green (typecheck + 755 tests); go/no-go issued as **CONDITIONAL GO** with the gating items ranked. The only unexecuted acceptance test (G2 payment-to-PAID) is isolated, explained, and handed to human QA with a procedure.

**Next (P9 — production gate):** the final sign-off checklist — land G1 (TLS fix), obtain the G2 human payment-to-PAID result, decide G3 (payment-UX depth / resume coverage / noindex) as launch-blocking-or-fast-follow, and define the **staging-first → canary → 100%** rollout with the P2-2 cron-coverage note (staging lacks reconcile/invoice/shipping crons; production has them) and a rollback path. No production deploy or merge occurs without explicit approval.
