# V2 ↔ New-App Parity Sweep — Checkout / Wallet / Account (2026-12-11)

Proactive sweep (not field-reported) to catch the *class* of divergence behind P1-04/05/06 before
users do. New App = behavioural source of truth. Live driving on local dev (`audit/v2-p1-findings`
= `main`) against the staging backend, signed in as satendra (207484): 3-item cart ₹16,985, coupon
D2MINHIGH, ₹1,000 wallet.

Severity: **P1** = money/trust/data-loss · **P2** = real UX breakage · **P3** = minor/cosmetic/hygiene.

---

## CHECKOUT / WALLET — live-driven, every state

All baseline + interaction states now render correctly (the three fixed bugs hold, and the
interactions around them are clean):

| State | Delivery | Wallet line | Total | Button | Verdict |
|---|---|---|---|---|---|
| No courier, wallet off | — | — | ₹16,985 | Select delivery option | ✅ |
| No courier, wallet on | — | −₹1,000 | ₹15,985 | Select delivery option | ✅ (P1-06 fix) |
| Courier, wallet off | ₹99 | — | ₹17,084 | Place order | ✅ |
| Courier, wallet on | ₹99 | −₹1,000 | ₹16,084 | Place order | ✅ |
| Wallet toggled **off after apply** | ₹99 | gone | ₹17,084 restored | Place order | ✅ clean restore |
| **Address change mid-flow** | resets to — | — | ₹16,985 | Select delivery option | ✅ courier correctly reset |

**C-1 (P3, partly backend): two addresses both badged "Default".** The backend returns two rows with
`is_default: true` (ids 46709 UP, 45854 CG) — a data-integrity problem at source — and the V2 address
picker renders **both** "Default" badges. Low severity; a defensive UI could show only one. Root cause
is the backend data; flag to the warehouse/admin team too.

### CHECKOUT code-parity findings (New App `ReviewScreen`/`CheckoutContext` vs `checkout-gate.ts`)

**C-2 (P1) — FIXED THIS SESSION (AKT-V2-P1-07): full wallet cover with a courier chosen showed the
FULL total, not ₹0.** The chosen-branch split keyed on `online_paise > 0`, which is false on full cover
(`online_paise === 0`), so it fell back to the whole pre-wallet grand while still rendering "Paid from
wallet −₹X" — a panel off by the entire wallet. Same class as P1-06; the unchosen branch already capped
at 0, the chosen branch did not. Fixed to key on `applied_paise > 0` and use `online_paise` (= grand −
applied) as the payable, so full cover reads ₹0. +1 unit test (full-cover → ₹0 / "To pay"). *Server-side
charge was always correct; this was display/trust only.* A live full-cover repro needs a wallet ≥ order,
which satendra's ₹1,000 vs ₹17,084 can't produce — proven by unit test instead.

**C-3 (P2) — Resumed wallet order (live toggle off) hides the "Paid from wallet" line in Price details.**
New App keeps it (committedWallet makes `c.walletOn` true — the deliberate AKT-H2UI fix: "the customer
saw ₹1,500 against a ₹2,500 order with ₹1,000 unexplained"). V2's `showWalletApplied` uses the live
toggle only, so on resume the Price-details row is hidden. Mitigated: the headline total is still correct
and the wallet *toggle* row still says "₹X from wallet · Applied to this order", so the reduction is named
there — hence P2, not P1. Fix: gate `showWalletApplied` on `walletOn` (committed OR live), not the live
toggle alone.

**C-4 (P2, needs live confirm) — Unserviceable / no-courier address renders a delivery charge, not "—".**
V2 treats `deliveryOptions.length === 0` as `deliveryChosen = true` (`page.tsx:561`), so Price-details
takes the CHOSEN branch and shows the server `shipping_paise` (or "Free") instead of "—". New App shows
"—" (`c.option` null). Both still block Pay. Reach requires a serviceable-but-no-options summary —
confirm live whether that state exists and what `shipping_paise` the server returns.

**C-5 (P1 *if* confirmed, needs live) — `combined_enabled=false` + partial balance.** V2 defers to the
server's `applied_paise` (and shows "usable only when it covers the full order"); the New App has no
"combined" concept and always applies `min(walletBalance, orderTotal)` locally — i.e. it would show a
PARTIAL deduction regardless. If the server returns `applied_paise = 0` here while the New App applies
partially, that's a real divergence (customer can't part-pay by wallet on web). Verify what the server
returns when `combined_enabled=false`.

**C-6..C-9 (P3, cosmetic — likely intentional V2 choices, listed for completeness):** headline label
"Pay online now" vs New App's always-"Total amount"; pay-button verb "Place order" with the amount shown
separately vs New App's "Pay ₹X" on the button; zero courier shown as "Free" vs "₹0"; extra wallet
captions V2 invents ("held … safe, released…", "usable only when it covers the full order"). None are
defects; flag only if you want strict wording parity.

**Not live-testable without data setup:** full-cover wallet (C-2, proven by unit test), held balance,
insufficient balance, unserviceable pincode (C-4), multi-courier, coupon expire (C-5-adjacent).

---

## ACCOUNT / POST-PURCHASE — code-parity pass, each finding re-verified in source

### A-1 (P1) — Addresses: a backend error renders the **EMPTY** state
`app/account/addresses/page.tsx` `load()` (lines 52–59) has **no `try/catch` and no error branch**:
```ts
const load = useCallback(async () => {
  setLoading(true);
  const r = await fetch('/api/addresses', { cache: 'no-store' });
  if (r.status === 401) { setGuest(true); setLoading(false); return; }
  setGuest(false);
  if (r.ok) { const j = await r.json(); setAddresses(j.data?.addresses ?? []); }
  setLoading(false);               // ← on a 5xx, addresses stays [] and we fall through to…
}, []);
```
On any non-401 failure (5xx), `addresses` stays `[]` → `showEmpty` (line 130) → **"No saved addresses" +
Add button**. This is exactly the New App's forbidden "absence of data == empty" (it shows a distinct
error with retry — `AddressesScreen.tsx:59-60`). **Trust risk:** a customer whose addresses failed to
load is told they have none and may re-enter addresses they already have.

### A-2 (P2) — Addresses: offline → **infinite skeleton**, no retry
Same missing `try/catch`: a fetch rejection (offline) throws before `setLoading(false)` → the loading
skeleton (lines 144–146) never clears, with no offline copy and no retry. New App shows an OfflineState
with retry (`AddressesScreen.tsx:52-53`). *Fix for A-1 and A-2 is one change: wrap `load()` and add
distinct error/offline branches.*

### A-3 (P1-borderline) — Financial/account data survives logout via Back (bfcache)
The re-gate hook `useRevalidateOnRestore` is present on only **3** pages (`account/page.tsx`,
`orders/page.tsx`, `delete/page.tsx`) and **missing** on: **wallet** (`WalletScreen.tsx`),
`orders/[id]`, `buy-again`, `wishlist`, `addresses`, `support/new`, `support/requests`,
`support/requests/[ref]`. These key off cart `mode` + mount only, so a cross-document bfcache restore
after logout shows **stale authed content to a signed-out viewer** — most seriously the **wallet balance
+ transaction history**. Add the hook to the financial/PII pages (wallet, buy-again, order detail) first.

### A-4 (P2) — Unpaid orders are a dead end on web (missing resume)
New App gives unpaid orders a dedicated "Unpaid" lane + "complete payment"/resume
(`OrdersScreen.tsx:143-159,201`, `OrderDetailScreen` resume machinery). V2's order list is flat (only
"Buy again" + a status badge) and `components/account/OrderDetailView.tsx` is **read-only** — an unpaid
order shows a banner but **no way to pay**. The only action is reorder. Given AKT's unpaid-order volume,
this strands customers who could complete payment.

### A-5 (P3) — Orders list has no offline state (collapses offline → generic error)
`orders/page.tsx:48-51` maps any failure to "temporarily unavailable". New App distinguishes offline
(`OrdersScreen.tsx:57-64`). Note the inconsistency: **order detail** does distinguish offline
(`orders/[id]/page.tsx`) but the **list** does not. Core rule (offline ≠ empty) still upheld.

### A-6 (P3) — Orders list missing search / date filters
New App `OrdersScreen.tsx:125` has query + date-window filters (pulls all pages while filtering); V2 has
none.

### A-7 (P3) — Wallet offline inconsistency + silent load-more
`WalletScreen.tsx`: balance distinguishes offline (78–80) but history does not (95–97); `loadMore`
failures are silent (100–114).

### A-8 (hygiene) — duplicate file `lib/useRevalidateOnRestore 2.ts`
A macOS Finder copy sits beside `lib/useRevalidateOnRestore.ts`. Delete it (and sweep for other `… 2.ts`
/ `… 2.tsx` strays — several `… 2`/`… 3` dupes were seen in `docs/testing/` too).

---

## Verified-correct (no divergence found)
Guest-gating (401→Sign-in) and logged-in-empty→empty across orders/buy-again/wishlist/wallet/support/
addresses; empty≠offline on all except addresses (A-1); support request follow-up/reopen three-way
logic; account deletion full flow (explain→blocked→otp→confirm→done + teardown + bfcache re-gate);
wallet top-up pending/success/failed phases. Order detail's offline handling actually *exceeds* the
New App.

## Needs live confirmation (couldn't settle from code)
- A-3 bfcache: whether the un-fixed pages are actually bfcache-eligible in prod (depends on
  Cache-Control). The 3 fixed pages prove the team treats the restore path as real.
- Live idle server-side session expiry: no account page re-checks the session until an action, and the
  action's 401 surfaces as a generic inline error rather than re-gating to guest.
