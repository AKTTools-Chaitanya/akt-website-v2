# G1 — Saved GST Profile: Implementation Report

**Branch:** `feat/g1-saved-gst-profile` (off `main` @ `eff46a9`) · **Date:** 2026-12-06
**New App source of truth:** `release/akt-v53-five-workstreams` @ `4f408f7`
**Scope:** add the website equivalent of the New App's reusable GST profile (retrieve + prefill + save), reusing the existing backend. Frontend/BFF only — no backend, PHP, DB, payment, wallet, coupon or money changes.

## 1. New App API contract (verified from source)
From `src/api/legacy/gst.ts`, `src/api/domain/gst.ts`, `src/api/services/gst.ts`, `src/lib/gst.ts`, `src/features/checkout/{GstCard,CheckoutContext}.tsx` @ `4f408f7`:

- **`api-get-gst-details`** — POST, auth (raw token). Response `{ status, data: { org_name, gst_number } | null }`. **"Nothing saved" is a SUCCESS** (`status:true, data:null`) — the common case.
- **`api-save-gst-details`** — POST, auth. Body `org_name`, `gst_number`. Response `{ status, message }`; server message surfaced verbatim (e.g. a rejected GSTIN, or "All fields are required.").
- **Identity:** the backend resolves the owner from the token alone (AKT-IDOR). **No user id is sent** and sending one is ignored.
- **GSTIN validation (AKT-GSTFMT):** structural pattern `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$` (15 chars), identical client + backend. Structural only — never "verified with the portal".
- **UX:** GST is optional and never blocks pay; prefill from the saved profile but never over what the customer is typing; "Saved for next time" shown only when the server confirmed; the order carries its own GST snapshot independent of the saved record.

## 2. Website changes (files)
New (frontend/BFF only):
- `lib/gst-domain.ts` — pure domain ported 1:1 (type, GSTIN pattern/validation, `normaliseSavedGst`, `gstinTail`, `sameGst`).
- `lib/gst-api.ts` — server-side client over the shared react-api (`getSavedGst`, `saveGst`); raw-token forwarding, read-only prod guard; absence/transport → `null` on read.
- `app/api/account/gst/route.ts` — BFF: `GET` (saved profile) + `POST` (save). Auth via `validatedSession`; rejects empty/invalid pair (never blanks a saved profile); no identity accepted from the browser.
- `lib/gst-client.ts` — browser→BFF (`fetchSavedGst`, `submitSaveGst`, `makeGstSaveFlight` single-flight).
- Tests: `lib/__tests__/gst-domain.test.ts`, `lib/__tests__/gst-client.test.ts`.
Changed:
- `app/checkout/page.tsx` — fetch saved profile when signed in; prefill the GST fields on first open; "Save for next time" toggle (default on); save on field blur when the pair is valid and changed; loading/empty/saved/validation-error/API-error states; masked "GSTIN ending ####" line. **The per-order GST path (summary + place-order payload) is unchanged.**

## 3. Data flow & authentication
Browser → same-origin BFF `/api/account/gst` (httpOnly session cookie travels automatically; **no id in the body**) → `validatedSession()` resolves the owner → raw token forwarded to `api-get-gst-details` / `api-save-gst-details`. Mutations are same-origin-guarded by `middleware.ts`. The customer id is never read from browser input (AKT-IDOR), so a customer can only ever read/write their own profile.

## 4. Behaviour guarantees
- Retrieve saved profile when authenticated; prefill when present (never over typing, never over the current order's applied values).
- Save/update through the existing API; server message shown verbatim on refusal.
- Never overwrites a saved profile with empty/invalid values (client `gstPairReady` + BFF 400 guard).
- Duplicate saves prevented (single-flight latch + last-saved marker; proven by unit test + network trace: one POST).
- Per-order GST preserved; GST remains optional and never blocks pay. Guest flow unchanged (checkout requires sign-in; the save toggle only appears when signed in).

## 5. Test results
- `tsc --noEmit` → **0 errors**
- `vitest run` → **405 passed / 39 files** (incl. 15 new GST tests)
- `next build` → **clean**
- BFF registered + auth-guarded: `GET /api/account/gst` → **401** when signed out.

### Staging browser validation (dev build → staging backend, acct 9693127455)
| Scenario | Result |
|---|---|
| Signed in, no saved profile | ✅ empty fields + "Save for next time" toggle |
| Save a new profile (valid pair, blur) | ✅ POST → 200, green "Saved for next time" |
| Reload checkout → enable GST | ✅ fields **prefilled** from saved profile + "Saved" badge |
| Invalid GSTIN (14 chars) | ✅ inline "GSTIN must be 15 characters", **no save request** |
| Duplicate save | ✅ exactly one POST in the network trace |
| Signed-out BFF access | ✅ 401 |
Screenshots: `docs/testing/g1-saved-gst/01–04`.

## 6. Limitations / notes
- **Update-existing-profile** uses the same save code path as a new save (changing to a different valid pair fires one save); covered by that path + unit tests, not a separate screenshot.
- **Missing/malformed API response** is unit-tested (`fetchSavedGst` → null on error/401/throw; `submitSaveGst` → generic error).
- **Cross-customer isolation** is architectural (token-scoped, no id on the wire); not exercised with two live accounts.
- Save triggers on field **blur** (the web analogue of the New App's "apply"); no separate apply button, matching the website's inline checkout design.

---

## Addendum — G1-1 fix (review follow-up, 2026-12-07)
The review found the save was triggered **only** by a field blur, so enabling "Save for next time" after entry (or submitting without a trailing blur) didn't persist the profile. Fixed without changing the backend or the per-order path:

- **One decision, three triggers.** Added pure `shouldAttemptGstSave()` + `gstSaveMarker()` to `lib/gst-domain.ts`; `trySaveGst` (checkout) now asks that predicate, and it is invoked from **(a)** field blur, **(b)** a `useEffect` keyed on `rememberGst` only (so enabling the toggle saves the already-entered valid details, but typing never does), and **(c)** `placeOrder` as a fire-and-forget `void trySaveGst()` (best-effort; never awaited, so a failed/slow save cannot block or delay the order; the order still carries its own GST payload).
- **Toggle off** still never saves; **unchanged/invalid/incomplete/guest** still never save (predicate); a saved profile is never blanked.
- **P3 race fixed:** `gstSaving` is now set inside the single-flight fn, so a dropped concurrent call no longer flips the indicator while a real save is in flight.
- **Duplicates:** single-flight latch + last-saved marker ⇒ overlapping blur/toggle/submit yield at most one POST.

**Tests:** +9 (`shouldAttemptGstSave` across all scenarios incl. the submit path; `gstSaveMarker` normalisation). Gates: tsc 0, vitest **414/39**, build clean. **Browser-verified** the exact previously-failing transition (toggle off → edit GSTIN → blur → toggle on): "Saved for next time" now appears and the network shows **exactly one** POST for the toggle-on save. Submit-save path is covered by the unit test + the `placeOrder` trigger (a live order was deliberately not placed to avoid creating a staging order / initiating payment).
