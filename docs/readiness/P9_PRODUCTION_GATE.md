# P9 — AKT Website V2: Production Gate & Rollout Sign-off

**Phase:** P9 — the final go/no-go: consolidate the gate, define the production rollout (staging → canary → 100%), the cron-coverage note, and the rollback path.
**Date:** 2026-12-20.
**This document plans the rollout; it executes nothing.** No production deploy, DNS/proxy change, image build, or backend/flag/Cashfree change is performed here. Production go-live happens only on explicit human approval, by a human following the deploy contract (`migration/CLAUDE.md`).

---

## 1. Gate status: **CONDITIONAL GO — not yet shippable to production**

The migration is **architecturally sound and commerce-safe** (P0–P8: shared react-api source of truth, zero duplicated authority, no HIGH defect, independent QA green). It is **not yet production-shippable** because of two must-items and one structural fact:

- **G1 (must-fix, code):** P7-1 — production-gate `API_ALLOW_SELF_SIGNED`. *Operationally already controlled* (`DEPLOYMENT.md` documents it must be unset in prod), so this is **defense-in-depth code enforcement** so a misconfigured deploy can't disable TLS process-wide. One-line change.
- **G2 (must-verify, human):** payment-to-PAID acceptance test — runbook [`P8_PAYMENT_PAID_MANUAL_QA.md`](./P8_PAYMENT_PAID_MANUAL_QA.md). Recorded as human manual QA (2026-12-20).
- **Structural:** **no production environment for V2 exists yet** — see §3. The production image, runtime env, host/domain, and cutover must be created; they are gated, not built.

---

## 2. Rollout realities (from the live deploy mechanics)

| Fact | Source | Consequence for go-live |
|---|---|---|
| `NEXT_PUBLIC_*` are **inlined at build time** (`INDEXABLE`, `CASHFREE_MODE`, `SITE_URL`, `GTM_ID`). | `.github/workflows/deploy.yml:65-71` | The **staging image cannot be promoted to production.** A production image must be **built with production build-args** (`INDEXABLE=true`, `CASHFREE_MODE=production`, prod site URL, prod GTM). |
| CI (`deploy.yml`) deploys to **staging only** (`environment: staging`, staging build-arg defaults) and its script uses `up -d --remove-orphans` + full-stack `up`. | `deploy.yml:77-113` | **Do not use the CI deploy script for production.** It violates the shared-box guardrail. CI auto-deploy is also currently **broken** (VPS secrets unset — G3.4 §3). |
| Established **safe manual deploy**: 3-file compose override, **immutable SHA tag** (never `latest`), `up -d --no-deps --force-recreate web`, **Meilisearch untouched, no `--remove-orphans`**, previous SHA preserved. | G3.4 §3 | This is the **only** procedure to use near production. Reuse it verbatim for the production container. |
| Search index is refreshed **from production every 15 min** by `refresh_products.sh` (`reindex_prod → products_next → promote → atomic swap`). `scripts/reindex.mjs` reads **staging** and must never run against prod. | `deploy.yml:115-121` | Production web reads the production-refreshed `products` index automatically. **Never run `reindex.mjs`** (overwrites prod search with staging data). |
| **Production has the reconcile/invoice/shipping/orders_v2 crons** that **staging lacks** (P2-2). Web orders tag `platform='m'`, `mobile_app_order=1`, so they ride the existing shared lifecycle. | P2 | **Cron coverage is a production advantage:** web orders reconcile automatically in production. The G2 staging test needs a manual reconcile *because* staging lacks the cron — production does not. |

---

## 3. Production go-live checklist (all must be ✅ before cutover)

**Code & verification**
- [ ] **G1** — `API_ALLOW_SELF_SIGNED` production-gated in code (P7-1); merged to `main`, CI typecheck green.
- [ ] **G2** — payment-to-PAID human acceptance test **PASS** (runbook; staging-sandbox + controlled reconcile, or a controlled production canary order).
- [ ] **G3 decisions recorded** — P1-1 (declined-card-reads-resumable: launch-with-deferral or fix first), P3-2 (resume test coverage), P7-2 (server-side noindex on gated routes). Each marked launch-blocking or fast-follow.

**Production image (built fresh, not promoted)**
- [ ] Image built with prod build-args: `NEXT_PUBLIC_INDEXABLE=true`, `NEXT_PUBLIC_CASHFREE_MODE=production`, `NEXT_PUBLIC_SITE_URL=<prod domain>`, prod `NEXT_PUBLIC_GTM_ID`. Tagged with an **immutable SHA**, pushed to GHCR.
- [ ] Verify the baked values in the built image (`INDEXABLE=true`, Cashfree **production** mode) before it touches a prod container.

**Production runtime env (`DEPLOYMENT.md`)**
- [ ] `AUTH_COOKIE_SECRET` — real, **≥16 chars**, not the dev fallback (`openssl rand -hex 32`). Verify F1 fail-closed does **not** trip (identity signs; resume + payment-status ownership work).
- [ ] `API_BASE_URL=https://akinfotools.com` (production react-api origin). `API_READ_ONLY=false`. `API_ALLOW_SELF_SIGNED` **unset**. `COOKIE_SECURE` unset (defaults Secure).
- [ ] Cashfree **production** keys present backend-side; web uses production mode (no sandbox).

**SEO / indexing flip**
- [ ] `robots.txt` serves **allow** (prod), per-page `noindex` **cleared**, canonical + sitemap use the **prod domain** (staging served `Disallow: /` + noindex — confirm the flip).

**Infra / shared-box guardrails**
- [ ] Deploy via the **manual `--no-deps --force-recreate web`** procedure only. **No `--remove-orphans`.** **Meilisearch (`aktv2-meili`) untouched** (confirm uptime unchanged after deploy). **`reindex.mjs` never run.**
- [ ] Production `products` index healthy and refreshed from production (`refresh_products.sh`).
- [ ] Previous production image SHA **preserved** for rollback; SHA pin backed up outside the web root per the contract.

---

## 4. Rollout sequence

1. **Staging (done / ongoing).** P0–P8 validated on `v2.mrtechnobaba.co.in`. Keep green.
2. **Production canary.** Stand up the production V2 container; route a **small, reversible slice** of production traffic to it at the reverse proxy (cohort or weight), legacy serves the rest. Run: the G2 real-order acceptance test, a smoke pass of the P4/P6 critical paths, and watch error rate + conversion + `php7.1-fpm.log`/container logs. **Instant rollback = proxy weight → 0.**
3. **Ramp.** Increase the V2 slice in stages (e.g. 5 → 25 → 50 → 100%), re-verifying order reconciliation (PAID, invoice, shipping, `orders_v2`) and payment/wallet/coupon behaviour at each step. Hold at any sign of regression.
4. **100% cutover.** Point the production domain fully at V2; keep legacy warm for the rollback window.
5. **Post-cutover watch.** Monitor orders reconcile end-to-end, GA4 purchase integrity (once-per-txn), and the shared crons for new errors for at least one full business cycle.

---

## 5. Rollback

- **Container / image:** bump the SHA pin back to the preserved previous image + `up -d --no-deps --force-recreate web` (instant, no rebuild) — the G3.4-established path.
- **Traffic:** proxy weight / DNS back to legacy (the legacy PHP site stays live and warm through the rollback window).
- **Identity secret:** rotating `AUTH_COOKIE_SECRET` only costs customers a fresh basket identity (safe) — not a rollback trigger.
- **No backend/flag rollback needed** — V2 adds no backend logic, tables, or flags; it is a stateless BFF. Reverting traffic fully reverts the website.

---

## 6. Final verdict

**Production readiness: CONDITIONALLY APPROVED, pending G1 + G2 and the production-environment build-out (§3).** Eight phases found no architectural breach and no HIGH defect; commerce authority stays entirely with the shared backend; the website is a stateless, reversible BFF whose rollback is a traffic flip. Once G1 lands, G2 reads PASS, and the §3 checklist is green, the staging → canary → 100% sequence in §4 can proceed **on explicit human approval**, executed by a human under the deploy contract. The LOW items (P6-1, P7-3/4, P8-1, P1-2…P5-x) are fast-follow polish and do not gate launch.

**The P0–P9 production-readiness programme is complete.** This document is the sign-off gate; it authorizes nothing on its own.
