# Support Reopen API (P1-B) — Production Readiness Audit

**Date:** 2026-12-24 · **Scope:** READ-ONLY · **Author:** website_v2 side-session (AKT)
**Feature:** AKT-SUPPREOPEN — a customer reopens their own *ended* support request and files the reason, in one call.
**Endpoint:** `api-support-reopen` → `react-api/User/supportreopen_post`
**Installer:** `nextGenApp/scripts/backend-patches/suppreopen.php` (5-file anchored patch)

---

> **⛔ UPDATE 2026-12-24 (deploy phase) — verdict changed to BLOCKED — DO NOT DEPLOY.**
> Preparing the deploy uncovered that the repo installer is **stale**: production and staging actually
> run a newer **AKT-REOPEN-V2** policy (2026-12-22) that the repo has no record of. Running the repo
> installer would **destroy** that newer code and install older, inconsistent logic. See **§12**.
> The original readiness analysis (§1–§8, verdict "NOT READY") stands as written; §12 supersedes it.

## Verdict: ⚠️ NOT READY TO DEPLOY — three pre-deploy actions required

The **feature logic, schema dependency, auth/ownership model, reopen policy, and New-App failure handling are all sound** (see §3–§6). Deployment is blocked only by operational items, not by the code's correctness:

| # | Blocker | Severity | Evidence |
|---|---------|----------|----------|
| B1 | **Production is HALF-APPLIED** — `AKT-SUPPREOPEN` markers are live in 2 of the 5 files. The installer correctly refuses to apply over this state. | P1 — blocks apply | §4.1 |
| B2 | **Installer writes `.bak` beside the live file** (in the web root) — the exact pattern banned by the deploy contract (the 2026-08-27 incident). | P1 — contract breach | §4.2 |
| B3 | **No deployment runbook exists** for Support Reopen (Buy-Again shipped with `BUY-AGAIN-PROD-DEPLOY.md`; this has none). | P2 — process gap | §4.3 |

**Crucially, the live New App is SAFE right now** regardless of the above: the Reopen button is server-gated on `can_reopen`, which production does **not** emit, so the button never renders and the 404 endpoint is never called (§3, §5). There is **no active customer-facing defect** and **no New-App code change is required** (§6).

---

## 1. What was inspected (read-only)

- **Backend installer:** `scripts/backend-patches/suppreopen.php` (full read; 5 target files, anchors, dry-run/rollback, post-conditions).
- **Backend, live on prod (read-only greps + schema probe):** `helpers/support_workflow_helper.php`, `helpers/aktsupport_helper.php`, `modules/react-api/controllers/User.php`, `config/routes.php`, `helpers/support_query_helper.php`; `akt_ticket_tbl` schema.
- **New App client/UI:** `src/api/client.ts`, `src/api/legacy/support.ts`, `src/api/services/support.ts`, `src/features/support/RequestDetailScreen.tsx`, `useSupport.ts`, `parts.tsx`.
- **Prior release docs:** `nextGenApp/docs/release/SUPPORT_REOPEN_RELEASE_READINESS_2026-11-29.md`, `…_S23_DEVICE_VALIDATION_2026-11-29.md`.

No production code, config, flag, schema, or order was modified. The only writes were two short-lived read-only probe scripts on the server (one dry-run of the installer — which wrote nothing because it refused on the half-applied state — and one `SHOW COLUMNS` probe, since deleted). No DB password was ever printed.

---

## 2. What the feature does (from source)

`supportreopen_post()` is ONE endpoint for both halves of a reopen: it flips an ended ticket back into a caller's worklist **and** files the customer's comment, in a single call.

- **Window:** 14 days, measured from `closed_at` → else `resolved_at` → else `created_on`. Legacy tickets (7,958, all with `closed_at = NULL` and none created recently) therefore fall outside the window with no special-case — they can't be reopened, which is correct.
- **Eligibility (`support_reopen_is_ended`):** a v2 close, a v2 enquiry at `resolved`, or a legacy row whose only end-marker is `status = 2`. Anything else is still live.
- **Routing:** owned ticket → `wf_status = 'reopened'` (floats to the top of its owner's queue); unowned ticket → `wf_status = 'new'` (back into the unassigned pool, oldest-first). No queue is invented and no existing query is widened — a deliberate choice documented at length in the patch header.
- **`can_reopen` is computed server-side** and shipped per-ticket in `api-support-requests`, so the button the customer is offered and the rule the server enforces cannot drift. It is the gate for the whole feature.

---

## 3. Backend safety — PASS

| Check | Result | Evidence |
|---|---|---|
| Auth mandatory | ✅ | `checkValiadAppUser($access_token)`; empty/invalid → `{status:false, code:401, 'Unauthorized access.'}` before any DB read. |
| Ownership derived from token, not payload | ✅ | Ticket lookup is `WHERE (human_id = ? OR id = ?) AND email = ?` with `email = $valiaduser->user_email`. Posted identity is never read. |
| No cross-customer reopen | ✅ | Someone else's ticket simply doesn't match the `email` predicate → returned as `NOT_FOUND`, not `403` (no existence enumeration). |
| Only eligible (ended, in-window) tickets | ✅ | `support_reopen_is_ended()` + `support_reopen_in_window()`. Already-live ticket → `ok, reopened=false` (not an error — a stale screen). Out of window → `WINDOW_PASSED`. |
| Idempotent / no double-reopen | ✅ | Optimistic guard `UPDATE … WHERE id=? AND wf_status <=> ?`; `affected_rows < 1` → `CONFLICT`. Reopen runs first, comment second: a retry after a failed comment lands on the already-live path, appends the comment, and leaves `reopen_count` honest (self-healing). |
| Input hardening | ✅ | `strip_tags()` **before** validation (reply.php echoes raw, `global_xss_filtering=FALSE`); empty and >2000-char messages rejected. |
| Existing support / follow-up / caller workflows untouched | ✅ | Installer asserts (pre/post COUNT) that `support_reopen()`, `support_admin_reopen()`, the caller-queue SQL, the pool SQL, the add-reply guard, `supportfollowup_post`, the follow-up route, and the reply label are all unchanged. Separate anchors from AKT-SUPPREPLY / AKT-SUPPRESNOTE. |
| No schema / index change (no DDL) | ✅ | Patch issues no `ALTER`. **Verified on prod:** `akt_ticket_tbl` already has every column the endpoint reads/writes — `wf_status, owner_id, closed_at, resolved_at, reopened_at, reopen_count` all **PRESENT** (39 cols total). The UPDATE's `reopened_at`/`reopen_count` writes will not fatal. |

---

## 4. Deployment readiness

### 4.1 Production is HALF-APPLIED (B1 — blocking)

A dry-run of the installer against prod reports **`already applied in 2 of 5 files … REFUSING: half-applied — run --rollback first`** (exit 3). Exact state on prod (`akinfotools-live`):

| File | `AKT-SUPPREOPEN` present? | Consequence |
|---|---|---|
| `helpers/support_workflow_helper.php` | ✅ full block (lines 509–652): `support_reopen_is_ended`, `support_reopen_in_window`, `support_customer_reopen` | **dormant** — `support_customer_reopen` has **no caller** on prod (grep: only its own definition) |
| `helpers/support_query_helper.php` | ✅ timeline label (line 297) | **dormant** — no `customer_reopen` event is ever produced (no endpoint writes it) |
| `helpers/aktsupport_helper.php` | ❌ no `can_reopen` | **button gate is OFF** — `api-support-requests` does not emit `can_reopen` |
| `modules/react-api/controllers/User.php` | ❌ no `supportreopen_post` | endpoint absent |
| `config/routes.php` | ❌ no `api-support-reopen` | route 404s (re-confirmed live) |

**This half-applied state is fully INERT** — no caller, no event producer, no `can_reopen` emission, no route — so it has **zero behavioural effect** on the live app or callers today. It most likely arrived via a staging→prod redeploy of those two helper files (classic bidirectional drift; staging carries the full AKT-SUPPREOPEN set).

**Impact on deploy:** the installer is all-or-nothing and refuses the half-applied state (correct). A clean apply therefore requires **reconciling first**: strip the 2 dormant blocks, then apply all 5. Caveat — the installer's `--rollback` has a guard `if ($live && !glob('.bak-suppreopen-*'))` that **refuses when no `.bak` sits beside the live file**. Since the 2 blocks almost certainly arrived by redeploy (not via this installer), that guard will trip. The corrected installer (see B2) should handle "apply over a cleanly-strippable dormant block" explicitly, or the operator reconciles manually under the deploy contract.

*Reassurance:* the 3 **unapplied** files still contain every anchor the patch needs, each **exactly once** (`routes` follow-up anchor ×1; `supportfollowup_post` + `'Message sent'` ×1; `aktsupport` SELECT + `'replies' =>` ×1), and prod's `aktsupport_helper` already selects `wf_status` (support-v2 workflow is live on prod). So a reconciled apply will match cleanly.

### 4.2 Backups are written INSIDE the web root (B2 — contract breach)

`suppreopen.php` backs up with `$bak = $f . '.bak-suppreopen-' . $stamp;` (line ~487) — a `.bak` **beside the live file**, exactly what the deploy contract forbids ("a `.bak` served as raw source was the 2026-08-27 incident"). The `--rollback` path and its guard key off the same beside-file `.bak`. This is the **same defect already corrected in `buyagain.php`** and must be applied here before any prod run.

**Smallest fix (report only; not implemented):** port the Buy-Again external-backup block into `suppreopen.php` — write to `/root/akt-backups/web-bak-archive$f.bak-suppreopen-<stamp>`, `mkdir -p` the archive dir, refuse on existing/failed/unverified backup (md5+size), and repoint the `--rollback` `.bak` glob/guard at the archive. **Affected file:** `scripts/backend-patches/suppreopen.php` — the backup block (~lines 484–492) and the rollback guard (~lines 131–134). No other file.

### 4.3 No runbook (B3 — process gap)

There is no `SUPPORT-REOPEN-PROD-DEPLOY.md` (Buy-Again shipped one). A runbook should be written covering: the half-applied reconciliation step (§4.1), external-backup verification, `php7.1 -l`, the `CONFIRM-PRODUCTION-APPLY` token, off-hours timing (main + `m.` share the fpm pool), post-deploy smoke, and archive-path rollback.

### 4.4 What the installer already does well

Exact-once anchoring via `once()`; **half-applied refusal**; a **round-trip rollback check before writing** (strips what it will add and requires the original bytes back, else refuses); extensive **pre/post COUNT post-conditions**; `php7.1 -l` on every file with **joint rollback on lint failure**; a `--rollback` mode; and a `CONFIRM-PRODUCTION-APPLY` token required for a live apply. **`php7.1 -l` on the installer: no syntax errors** (PHP 7.1 compatible — no `??=`, arrow fns, typed props, etc.). Deploy order is single-transaction across the 5 files, so no inter-file ordering hazard exists.

---

## 5. New App — Reopen button is server-gated (PASS)

- `RequestDetailScreen.tsx:93` — `mode = ended && r?.canReopen ? 'reopen' : 'followup'`; `endedNoReopen = ended && !canReopen` offers **no composer at all** (deliberate — an ended ticket is in no worklist).
- `services/support.ts:55` — `canReopen: r.can_reopen === true` (strict).
- `legacy/support.ts:82` — `can_reopen: z.union([bool,num,str]).default(false)`; the schema comment explicitly refuses to coerce `"false"` → true.

**Therefore on production today** (no `can_reopen` emitted, §4.1): `canReopen` is `false` → the Reopen button **never shows** → `api-support-reopen` is **never called** → the 404 is unreachable. The feature is correctly dark on prod with no flag, exactly as the patch intends ("on a server without the patch, no reopen is offered — which is right, because there would be no endpoint to call").

---

## 6. New App — failure handling for `api-support-reopen` (PASS — no change needed)

This was the critical focus. The existing code already handles every failure class correctly; **no fix is required.** Evidence:

| Failure class | Mapped how | Where | User sees |
|---|---|---|---|
| **404 (route missing)** | CI returns an HTML 404 page; `JSON.parse` throws → `ApiError('SERVER', 'The server returned an unexpected response. Please try again.')` | `client.ts:150-152` | Honest error, composer stays open; **no crash, no fake success** |
| **401 / auth** | envelope `{status:false}` with 401 msg → `classifyMessage` → `UNAUTHENTICATED` → `onUnauthenticated()` | `client.ts:174-182` | Session re-auth |
| **400 / business rule** (`WINDOW_PASSED`, `REF_REQUIRED`, `MESSAGE_*`, `CONFLICT`) | HTTP 200 `{status:false, code}` → `reopen()` throws `ApiError(WINDOW_PASSED→'VALIDATION' else 'BACKEND', server message)` | `legacy/support.ts:143-147` | The server's own wording |
| **5xx** | `res.status >= 500` → `ApiError('SERVER', …)` | `client.ts:148` | Friendly retry message |
| **Timeout** | 15 s abort → `ApiError('TIMEOUT', …)` | `client.ts:121,135,144` | "The request timed out. Please try again." |
| **Network** | fetch throws → `ApiError('NETWORK', …)` | `client.ts:136,145` | "No internet connection…" |
| **Invalid payload** | missing `status` → `ApiError('INVALID_RESPONSE')`; non-JSON → `ApiError('SERVER')` | `client.ts:170-171,150-152` | Honest error |

- **Never fakes success:** `reopen()` returns `reopened:true` **only** when `d.reopened === true` inside a `status === true` envelope; any other outcome throws (`legacy/support.ts:149-153`).
- **UI preserves the ticket and never gets stuck:** `RequestDetailScreen.send()` wraps the mutation in `try/catch/finally` — on error `setSendError(userMessage(e))` and the composer stays open for retry; `finally` clears `inFlight` so a failure can never leave it mid-send. `reopened:false` (already-live) shows "Message sent", not a false "Reopened".
- **Structured, secret-free logging:** `client.ts:147` logs `('api', method, path, res.status, ms, bytes)` on every request — endpoint, status, timing, size; the `Authorization` header is **never** logged.
- **Route-missing vs ticket-not-found are distinguished:** a missing route (404 HTML) maps to `ApiError('SERVER', 'unexpected response')`; a legitimate not-found maps to the endpoint's HTTP-200 `{code:'NOT_FOUND', 'That request could not be found.'}` → `ApiError('BACKEND', <that message>)`. Different codes, different wording — not conflated.

**Conclusion:** the New App's `api-support-reopen` error handling meets every requirement. No New-App code change is proposed.

---

## 7. Risk to existing New App functionality — NONE

The patch is additive and the installer asserts the shared support surfaces are byte-unchanged (§3). The half-applied prod state is inert (§4.1). The one dangerous ordering — `can_reopen` live while the route is missing (button shows, then 404s) — **cannot occur**, because the installer's all-or-nothing 5-file apply plus half-applied refusal guarantees `can_reopen` (in `aktsupport_helper`) and the route (in `routes.php`) land together. And even if it did, §6 shows the 404 degrades gracefully (no crash, no fake success).

---

## 8. Required actions before deploy (do NOT implement in this phase)

1. **Correct `suppreopen.php` to external backups** (B2) — port the Buy-Again archive-backup block + repoint the rollback guard. Affected file: `scripts/backend-patches/suppreopen.php` only.
2. **Reconcile the half-applied prod state** (B1) — strip the 2 dormant blocks (`support_workflow_helper.php`, `support_query_helper.php`), then clean-apply all 5 with `CONFIRM-PRODUCTION-APPLY`. Resolve the `--rollback` beside-file-`.bak` guard caveat first.
3. **Write `SUPPORT-REOPEN-PROD-DEPLOY.md`** (B3) including the reconciliation step.

No schema change, no feature flag, no DNS change, no New-App code change. This audit is READ-ONLY and stops before any production deployment.

---

## 12. Deploy-phase execution log — BLOCKED (2026-12-24)

Acting on approval to correct → reconcile → deploy, I corrected and validated the installer on
disposable copies, then stopped before any production write when validation exposed a blocking
divergence. **No production file was modified.** All work was on throwaway fixtures under
`/root/akt-suppreopen-*` (since deleted), and their archive test-backups were cleaned up.

### 12.1 Installer correction — DONE and validated
`scripts/backend-patches/suppreopen.php` was corrected to the Buy-Again external-backup model:
backups now go to `/root/akt-backups/web-bak-archive<path>.bak-suppreopen-<stamp>` (verified by
size+md5, never overwritten, perms preserved, refuse-on-fail), write-failure restores from the
external backup, and `--rollback` takes a verified external backup **before** stripping instead of
requiring a beside-file `.bak` (the old guard made reconciliation impossible on prod). PHP 7.1 lint
clean. Validation on disposable copies of the current prod files **passed every check**: dry-run
refuses the half-applied state and writes nothing; `--rollback` reconciles and leaves **no** web-root
`.bak`; a clean 5-file apply matches all 6 anchors once with all post-conditions + round-trips green;
re-apply is idempotent (`ALREADY APPLIED`); `--rollback` restores the baseline **byte-for-byte**;
duplicate anchors are refused; and the `CONFIRM-PRODUCTION-APPLY` gate refuses a live apply without
the token. The correction itself is sound.

### 12.2 THE BLOCKER — the repo installer is stale; prod/staging run AKT-REOPEN-V2

The reconciliation proof (`strip → apply` should reproduce the live fragment) **failed** for
`support_workflow_helper.php`: the block live on prod is **not** what the repo installer produces.
Diffing them showed prod carries a newer, richer implementation the installer knows nothing about:

**`AKT-REOPEN-V2` (dated 2026-12-22)** — a feature-flagged policy (`support_reopen_policy_v2`, dark
by default) layered onto the reopen code:
- `support_reopen_window_days()` → **10 calendar days** when the flag is on (else 14).
- `support_reopen_in_window()` → a v2 branch anchored on **`first_closed_at`** (complaint-only,
  fail-closed), instead of `closed_at/resolved_at/created_on`.
- `support_customer_reopen()` → **one-customer-reopen maximum** via a new **`customer_reopen_count`**
  column, spent atomically in the UPDATE, returning code `REOPEN_USED`.

State across environments (read-only greps + schema probe, 2026-12-24):

| File | Prod (`-live`) | Staging (`mrtechnobaba`) | Repo installer (2026-11-29) |
|---|---|---|---|
| `support_workflow_helper.php` | **AKT-REOPEN-V2** (md5 `2fb2f7fc…`) | **AKT-REOPEN-V2** (md5 `2fb2f7fc…` — **identical to prod**) | pre-v2 (14-day, no limit) |
| `support_query_helper.php` | label (md5 `f84333c1…`) | label (**identical to prod**) | label (identical) |
| `aktsupport_helper.php` | clean (no `can_reopen`) | **v2-aware `can_reopen`** (SELECTs `first_closed_at, customer_reopen_count`; enforces `< 1`) | old `can_reopen` (no v2 columns) |
| `User.php` | clean (no endpoint) | `supportreopen_post` present | old `supportreopen_post` |
| `routes.php` | clean (no route) | `api-support-reopen` present | old route |
| `akt_ticket_tbl` | `first_closed_at` + `customer_reopen_count` **PRESENT** | — | n/a (patch does no DDL) |

- **The repo has no record of AKT-REOPEN-V2** — not a patch script, not source. The installer that
  produced it was never committed. Prod + staging are the only copies.
- **Staging is the authoritative, complete, consistent implementation** (all 5 files in v2 form).
- Prod carries only the two helper files (both byte-identical to staging) and remains **fully inert**
  (no `can_reopen`, no endpoint, no route → button never shows, 404 never reachable — §5 still holds).

### 12.3 Why the repo installer must NOT be run against prod

1. Its `--rollback` strips the whole `AKT-SUPPREOPEN-BEGIN…END` block — which on prod **contains the
   AKT-REOPEN-V2 code** — so reconciliation would **delete three weeks of newer, intentional work**.
2. Its `--apply` would then install the **pre-v2** `aktsupport_helper.can_reopen` (wrong SELECT, no
   `customer_reopen_count` predicate) and pre-v2 workflow helper — **inconsistent** with staging and
   with the `first_closed_at`/`customer_reopen_count` columns already on prod. The result would be an
   incoherent mix of v2 schema + v1 logic.

### 12.4 Required path (decision for the owner — not taken here)

Treat **staging as the source of truth** and deploy its **AKT-REOPEN-V2** versions of the three files
prod is missing — `aktsupport_helper.php`, `User.php`, `config/routes.php` — via a proper
anchored/idempotent installer **built for the v2 variant** (the external-backup mechanics from §12.1
carry over; the anchors/replacements do not). Prod's `support_workflow_helper.php` and
`support_query_helper.php` already match staging and need no change. Before enabling anything, confirm
the `support_reopen_policy_v2` flag row and intended state. **Also recover and commit the AKT-REOPEN-V2
source into the repo** — production currently runs reopen-policy code with no version-control record.

**Final status: BLOCKED — DO NOT DEPLOY** (with the repo installer). The installer correction (§12.1)
is complete and valid; the feature itself must be deployed from the v2 implementation, not this one.
