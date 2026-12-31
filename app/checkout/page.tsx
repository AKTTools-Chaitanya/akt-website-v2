'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { checkoutGateView, shouldAutoOpenLogin, checkoutDisplayPricing, courierGoneMessage, courierName, resolveEntrySelection, type OutstandingSelection } from '@/lib/checkout-gate';
import { installReturnToCheckoutGuard, closeCashfreeModal } from '@/lib/checkout-nav';
import { shouldApplySummary } from '@/lib/summary-apply';
import { markPaymentInFlight, clearPaymentInFlight, paymentInFlightRecently } from '@/lib/checkout-resume-marker';
import { effectiveDefaultId } from '@/lib/address-validation';
import { mediaUrl } from '@/lib/media';
import { fetchSavedGst, submitSaveGst, makeGstSaveFlight } from '@/lib/gst-client';
import { gstinError, orgNameError, gstPairReady, gstPayload, gstinTail, sameGst, normaliseGstin, gstSaveMarker, shouldAttemptGstSave, type GstDetails } from '@/lib/gst-domain';
import { Skeleton } from '@/components/checkout/Primitives';
import { track } from '@/lib/gtm';
import { itemFromCartLine, useTrackOnce } from '@/lib/analytics';
import { launchCashfreeCheckout, dropStatusForSdk, MODAL_CONTAINER_ID } from '@/lib/cashfree-web';
import { captureCashfreeScrollFromDom, restoreCashfreeScrollFromDom } from '@/lib/cashfree-scroll';
import { pollOrderOutcome, fetchOrderOutcome, postDropped, postStartFresh, makeDropGuard, makeLatePaidGuard, reconcileOnClose, type OrderOutcome } from '@/lib/payment-flow';
import { PaymentBusyScreen, VerifyingScreen, PaidScreen, ProcessingScreen, TerminalScreen, SessionMissingScreen, type PaymentCtx } from '@/components/checkout/PaymentResult';
import { pickBestOffer, offerSave } from '@/lib/coupon-offer';
import { CouponSheet } from '@/components/cart/CouponSheet';
import { CouponWin } from '@/components/cart/CouponWin';
import { DeliverySheet } from '@/components/checkout/DeliverySheet';
import { AddressSheet } from '@/components/checkout/AddressSheet';
import type { Address } from '@/lib/addresses-api';
import type { CheckoutSummary, PlaceResult, EligibleCoupon } from '@/lib/cart-types';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
// Reason codes as the summary route emits them (app/api/checkout/summary) — these were previously
// mis-keyed, so a blocked checkout showed a greyed button and no sentence saying why.
const REASON: Record<string, string> = {
  no_address: 'Select a delivery address',
  cart_empty: 'Your cart is empty',
  out_of_stock: 'Some items are no longer available — review your cart',
  below_mov: 'Your cart is below the minimum order value',
  coupon_invalid: 'Remove the coupon — it no longer applies to this cart',
  no_delivery: 'We don’t deliver to this pincode yet',
  gst_invalid: 'Enter a valid GSTIN, or clear the GST fields',
};

/** The payment leg's UI state after an order is placed. `outcome` is the backend-authoritative word. */
type PayState = { ctx: PaymentCtx; phase: 'launching' | 'verifying' | 'session_missing' | 'result'; outcome: OrderOutcome | null; confirmedPaid?: boolean; sessionId?: string };

export default function CheckoutPage() {
  const { mode, ready, summary: cart, refresh } = useCart();
  const { open: loginOpen, openLogin } = useAuthModal();
  const autoOpenedLoginRef = useRef(false);
  // AKT-SELRESTORE: restore the outstanding order's address + courier ONCE on entry (see the mount
  // effect). `skipShipResetRef` lets that one restore set address + courier together without the
  // addressId-change effect nulling the courier it just restored.
  const selectionRestoredRef = useRef(false);
  // AKT-UPIRETURN: monotonic id so only the latest /api/checkout/summary response is applied (see loadSummary).
  const summaryReqRef = useRef(0);
  const skipShipResetRef = useRef(false);

  const [addresses, setAddresses] = useState<Address[]>([]);
  // AKT-UPIRETURN: a resumable, non-terminal outstanding order exists (from /api/checkout/outstanding).
  // Keeps the checkout gate from showing "empty cart" when a UPI round-trip leaves an order to resume.
  const [hasOutstanding, setHasOutstanding] = useState(false);
  const [addressId, setAddressId] = useState<number | null>(null);
  // Which address picker is open, if any. Delivery and billing share one <AddressSheet> (New App parity
  // — "Change" opens a focused address list, not an inline radio list expanding on the checkout page).
  const [addressSheetMode, setAddressSheetMode] = useState<'delivery' | 'billing' | null>(null);
  const [itemsOpen, setItemsOpen] = useState(false);
  const [prices, setPrices] = useState(false);
  // GST invoice — a collapsible card (New App "GST invoice" Block). Opening it is the intent to add
  // one; a valid pair entered while open is what gets sent. Replaces the old "I need a GST invoice"
  // checkbox — the card's own disclosure is the switch now.
  const [gstOpen, setGstOpen] = useState(false);
  const [gstCompany, setGstCompany] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  // Saved GST profile (G1): fetched when signed in → prefill + "save for next time".
  const [savedGst, setSavedGst] = useState<GstDetails | null>(null);
  const [rememberGst, setRememberGst] = useState(true);
  const [gstSaving, setGstSaving] = useState(false);
  const [gstSaveErr, setGstSaveErr] = useState<string | null>(null);
  const gstFetchedRef = useRef(false);
  const gstPrefilledRef = useRef(false);
  const gstSaveFlight = useRef(makeGstSaveFlight());
  const lastSavedGstRef = useRef<string>('');
  const [useWallet, setUseWallet] = useState(false);
  // Delivery courier selection (New App DeliveryOptions). `null` = follow the server's default pick
  // (cheapest standard); a chosen id re-prices server-side via the summary's shipping_method param.
  const [shippingMethod, setShippingMethod] = useState<string | null>(null);
  const [repricing, setRepricing] = useState(false);
  // AKT-UPIRETURN2 — deterministic restore gate. Stays false until the on-entry restore effect has
  // resolved the address + courier (restored from the outstanding order, or the default). `loadSummary`
  // refuses to price while it is false, so NO incomplete-basket summary request (one missing the
  // restored courier) is ever issued on a resume — that was the request whose response missed
  // `sameBasket` and silently dropped the committed wallet. The server stays the sole money authority;
  // this only sequences WHEN the first priced request is allowed to carry the full restored basket.
  const [restoreReady, setRestoreReady] = useState(false);
  // AKT-CKDELIVCTA parity: the delivery options live in a sheet, opened BOTH from the delivery row
  // and from the "Select delivery option" pay button. One piece of state so the two can't disagree.
  const [deliverySheetOpen, setDeliverySheetOpen] = useState(false);
  // AKT-COURIERGONE: the courier Place order was refused for, and "open the delivery choice as soon as the
  // fresh list is in" (never on the old list, which still shows the missing courier).
  const [goneCourier, setGoneCourier] = useState<string | null>(null);
  const reopenDeliveryRef = useRef(false);
  // Billing address (New App BillingCard). `null` = same as delivery (invoice only; sends nothing).
  // A chosen SAVED-address id different from delivery is sent to the invoice, never the courier.
  const [billingAddressId, setBillingAddressId] = useState<number | null>(null);
  // Agent Name (New App) — the caller the customer credits for this order. Optional, never preselected.
  const [agents, setAgents] = useState<Array<{ id: string; name: string }>>([]);
  const [agentId, setAgentId] = useState<string | null>(null);
  const [agentPicker, setAgentPicker] = useState(false);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const agentsLoadedRef = useRef(false);
  // Coupons & offers (New App parity). The applied coupon is the server's own (summary.coupon);
  // apply / remove / list are the existing BFF routes — the backend owns every reservation.
  const [couponSheetOpen, setCouponSheetOpen] = useState(false);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponErr, setCouponErr] = useState<string | null>(null);
  // AKT-COUPONREVAL (P1): a neutral note shown after an ineligible coupon is auto-removed, so the
  // vanished discount is explained without blocking the customer.
  const [couponNotice, setCouponNotice] = useState<string | null>(null);
  const autoRemovedCouponRef = useRef<string | null>(null);
  const [eligible, setEligible] = useState<EligibleCoupon[]>([]);
  const eligibleLoadedRef = useRef(false);
  // CouponWin (New App AKT-CPNWIN): armed on a successful apply, fires when the server totals confirm it.
  const [win, setWin] = useState<{ code: string; amount: number } | null>(null);
  const winArmed = useRef<string | null>(null);
  const [summary, setSummary] = useState<CheckoutSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [placeErr, setPlaceErr] = useState('');
  const [pay, setPay] = useState<PayState | null>(null);
  const [rechecking, setRechecking] = useState(false);
  // AKT-PAYUX: the live countdown for the active-poll screen. `seconds` = the real gap until the next
  // backend check (reported by pollOrderOutcome.onSchedule); null = a check is running now. `nonce`
  // changes on every schedule so VerifyingScreen resets its per-second ring. Presentational only.
  const [verify, setVerify] = useState<{ seconds: number | null; nonce: number } | null>(null);
  // AKT-H2UI: true while a drop/reconcile is resolving a wallet hold — mirrors the New App's
  // `walletRestoring`. It drives the "Checking your payment — your amount is protected" wallet caption
  // and disables the wallet toggle, so the customer never sees a raw ₹0 or toggles mid-reconcile.
  const [walletRestoring, setWalletRestoring] = useState(false);
  const aliveRef = useRef(true);
  const payAbortRef = useRef<AbortController | null>(null);
  const recheckBusyRef = useRef(false);
  const payRef = useRef<PayState | null>(null);
  payRef.current = pay;
  // AKT-PAYBACK: stable holder for the Back-guard's dismiss action (assigned below, after
  // returnToCheckout is defined), so the guard effect depends only on the `paymentHeld` boolean.
  const backHandlerRef = useRef<() => void>(() => {});
  // D1 (New-App parity): at-most-once-per-order client idempotency for the dropped-transaction call.
  // The shared endpoint has no server guard of its own; this guard (settled-set + in-flight latch)
  // guarantees we never double-ask a settled order, while a transient answer leaves it askable again.
  const dropGuardRef = useRef(makeDropGuard());
  const latePaidGuardRef = useRef(makeLatePaidGuard());

  // GA4 begin_checkout — once per checkout entry, when the server summary first resolves with items.
  // value = Σ item price×qty (in track.beginCheckout); shipping/tax/coupon travel separately.
  useTrackOnce(!!summary && summary.items.length > 0, () => {
    track.beginCheckout(summary!.items.map(itemFromCartLine), {
      shipping: summary!.totals.shipping_paise / 100,
      tax: summary!.totals.tax_paise / 100,
      coupon: summary!.coupon?.code ?? undefined,
    });
  });
  const [idemKey] = useState(() => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`));

  useEffect(() => {
    if (!(ready && mode === 'server')) { if (ready) setLoading(false); return; }
    (async () => {
      // Load the address book AND any OUTSTANDING selection together. AKT-SELRESTORE: a return from
      // the Cashfree redirect remounts this page with fresh state — addressId would revert to the
      // DEFAULT address and shippingMethod to null, so the basketKey no longer matches the order just
      // placed and the committed wallet is dropped (the New App keeps address + courier in memory
      // across the UPI round-trip, so it never regresses). Restore the raw address + courier the
      // outstanding order was placed with, so the page re-presents the SAME basket and the existing
      // wallet restoration fires. The wallet toggle is deliberately NOT forced on here — it returns
      // through the committed/outstanding path once the basket matches, so the wallet is never
      // auto-applied to a genuinely different basket.
      // AKT-ONESCREEN: on entry, release a CONFIRMED-PAID order's identity. A paid order is never flagged
      // terminal, so without this its identity keeps /api/checkout/outstanding returning it and the
      // customer is stranded on a settled order (the post-payment lockout the 9fb154d "Start a new order"
      // button cleared manually). `postStartFresh` reuses that same owner-scoped BFF, which clears ONLY a
      // confirmed-paid order — a no-op on an unpaid (resumable) order and when there is no identity. It
      // runs alongside the reads; when it clears, we IGNORE the (pre-clear) outstanding result and fall
      // through to the normal fresh/empty flow. This is the New App's behaviour: it clears its checkout
      // identity on PAID so a return to Checkout is a clean new order, never a pending-order screen. The
      // PaidScreen's PurchaseTracker has already run its ownership-gated /api/payment/status read before
      // any such re-entry, so GA4 `purchase` is unaffected.
      const [addrRes, outRes, fresh] = await Promise.all([
        fetch('/api/addresses'),
        fetch('/api/checkout/outstanding').catch(() => null),
        postStartFresh(),
      ]);
      const list: Address[] = addrRes.ok ? ((await addrRes.json()).data?.addresses ?? []) : [];
      setAddresses(list);
      const paidReleased = fresh.cleared === true;
      let restored: OutstandingSelection | null = null;
      if (!paidReleased && outRes && outRes.ok) {
        let data: (OutstandingSelection & { order_id?: string }) | null = null;
        try { data = (await outRes.json()).data ?? null; } catch { data = null; }
        // AKT-UPIRETURN: a non-terminal outstanding order (the endpoint already excludes terminal ones)
        // keeps the checkout resumable even if the live cart momentarily does not back it, so a return
        // from the UPI round-trip never falls through to the empty-cart gate.
        setHasOutstanding(!!data?.order_id);
        if (!selectionRestoredRef.current) restored = data;
      }
      // `resolveEntrySelection` (pure, unit-tested) decides what to pre-select: the outstanding order's
      // address + courier when its address still exists, else the default address.
      const entry = resolveEntrySelection({ restored, addresses: list });
      if (entry.restored) {
        selectionRestoredRef.current = true;
        skipShipResetRef.current = true; // the addressId change below must not null the restored courier
        // AKT-GSTCALLER: re-show the GST invoice + caller this order was placed with, alongside the
        // address + courier restore — the record-only facts the New App keeps on its checkout identity.
        // Both sections stay fully editable. Only when a genuine selection was restored (a since-deleted
        // address falls back to the default — a genuinely different basket — so nothing is force-kept),
        // and `gstPrefilledRef` latches so the saved-GST-profile prefill never overwrites the order's GST.
        if (restored?.gst_number && restored?.gst_company) {
          setGstCompany(restored.gst_company);
          setGstNumber(restored.gst_number);
          setGstOpen(true);
          gstPrefilledRef.current = true;
        }
        if (restored?.agent_id) { setAgentId(restored.agent_id); loadAgents(); }
        // DEFECT A — wallet INTENT restore. Set the toggle from the submitted selection, gated on a GENUINE
        // restore (never on a default fallback), so a terminal return re-checks "Use wallet" and the FRESH
        // order re-applies the wallet (its old hold was released on reconcile — no double hold). For a
        // non-terminal resume this mirrors the committed state the summary already restores, so it is
        // consistent, never an over-apply to a different basket.
        setUseWallet(restored?.wallet === true);
        // DEFECT B — billing/second address restore, validated against the live address book (a since-
        // deleted billing address simply falls back to "same as delivery"). Both sections stay editable.
        if (restored?.billing_address_id && list.some((a) => String(a.id) === restored!.billing_address_id)) {
          setBillingAddressId(Number(restored.billing_address_id));
        }
      }
      setAddressId(entry.addressId);
      if (entry.shippingId) setShippingMethod(entry.shippingId);
      if (entry.openAddressSheet) setAddressSheetMode('delivery');
      setLoading(false);
      // AKT-UPIRETURN2: the restored address + courier are now set in the SAME render batch as this flag,
      // so when `loadSummary` next runs it carries the full restored basket on its FIRST priced request —
      // `sameBasket` matches the outstanding order and its committed wallet is restored deterministically,
      // instead of racing an earlier courier-less request that would drop it.
      setRestoreReady(true);
    })();
  }, [ready, mode]);

  // New App AKT-CPNPEEK: load the eligible coupons once checkout is on screen, so the best offer can
  // be NAMED proactively (not only after the panel opens). Shares eligibleLoadedRef, so opening the
  // panel makes no second request. Silent on failure — the manual code box remains the universal path.
  useEffect(() => {
    if (!(ready && mode === 'server') || eligibleLoadedRef.current) return;
    eligibleLoadedRef.current = true;
    (async () => {
      try { const r = await fetch('/api/coupons'); const j = await r.json(); if (j.ok) setEligible(j.data?.coupons ?? []); } catch { /* manual box remains */ }
    })();
  }, [ready, mode]);

  // CouponWin — celebrate once the server's checkout totals carry the coupon the customer just applied.
  const appliedCouponCode = summary?.coupon?.code;
  const appliedCouponPaise = summary?.coupon?.discount_paise ?? 0;
  useEffect(() => {
    if (winArmed.current && appliedCouponCode && appliedCouponCode.toUpperCase() === winArmed.current) {
      setWin({ code: appliedCouponCode, amount: appliedCouponPaise / 100 });
      winArmed.current = null;
    }
  }, [appliedCouponCode, appliedCouponPaise]);

  // Direct checkout: a signed-out customer who reaches checkout gets the sign-in modal straight away,
  // with no intermediate "Sign in" page. Opened once — a dismissal is respected (the quiet fallback
  // then offers Sign in again). On success the cart flips to server mode and this same route re-renders
  // into the real checkout, so the customer never leaves /checkout (no redirect) and the cart is kept.
  useEffect(() => {
    // AKT-BACKNAV: never auto-open the sign-in modal while a payment excursion is in progress in this
    // tab. On a reload-on-return (UPI round-trip, Custom-Tab recreation) the cart bootstrap can briefly
    // read `guest` if the session re-validation hiccups (lib/session.ts returns null on a transient
    // fault) — and a customer who is mid-payment was unquestionably signed in. Without this guard the
    // login modal popped over the live payment journey (the recorded S23 defect). The marker is cleared
    // on a confirmed PAID verdict and by TTL, so an ordinary signed-out checkout still gets the modal.
    if (shouldAutoOpenLogin(ready, mode === 'server', autoOpenedLoginRef.current) && !paymentInFlightRecently()) {
      autoOpenedLoginRef.current = true;
      openLogin();
    }
  }, [ready, mode, openLogin]);

  // Saved GST profile (G1): fetch once when signed in so the GST fields can prefill. Failure is
  // silent — GST is optional, and `null` covers both "nothing saved" and "could not load".
  useEffect(() => {
    if (!(ready && mode === 'server') || gstFetchedRef.current) return;
    gstFetchedRef.current = true;
    let alive = true;
    (async () => {
      const saved = await fetchSavedGst();
      if (!alive || !saved) return;
      setSavedGst(saved);
      lastSavedGstRef.current = gstSaveMarker(saved.orgName, saved.gstin);
    })();
    return () => { alive = false; };
  }, [ready, mode]);

  // Prefill the GST fields from the saved profile the first time the customer opens the GST section —
  // never over something they are already typing, and only when a profile exists.
  useEffect(() => {
    if (!gstOpen || !savedGst || gstPrefilledRef.current) return;
    gstPrefilledRef.current = true;
    setGstCompany((c) => (c === '' ? savedGst.orgName : c));
    setGstNumber((g) => (g === '' ? savedGst.gstin : g));
  }, [gstOpen, savedGst]);

  // Save / update the profile. The decision (signed in · wants an invoice · toggle on · valid · changed)
  // lives in one pure predicate so every trigger — field blur, enabling the toggle, and checkout submit —
  // behaves identically and can never disagree. `gstSaving` is set INSIDE the single-flight fn, so only
  // the call that actually runs touches it (a concurrent call is dropped and leaves the indicator alone —
  // the P3 flicker fix). The marker + single-flight together prevent duplicate POSTs across overlapping
  // blur / toggle / submit events, and an empty/invalid/unchanged pair never fires, so a saved profile is
  // never blanked or needlessly re-sent.
  const trySaveGst = useCallback(async () => {
    const org = gstCompany.trim();
    const gstin = normaliseGstin(gstNumber);
    if (!shouldAttemptGstSave({ signedIn: mode === 'server', needGst: gstOpen, remember: rememberGst, org, gstin, lastSavedMarker: lastSavedGstRef.current })) return;
    const marker = gstSaveMarker(org, gstin);
    setGstSaveErr(null);
    const out = await gstSaveFlight.current.run(async () => {
      setGstSaving(true);
      try { return await submitSaveGst({ orgName: org, gstin }); }
      finally { setGstSaving(false); }
    });
    if (!out) return; // a concurrent call was dropped by the single-flight latch — leave state untouched
    if (out.ok) { setSavedGst(out.saved); lastSavedGstRef.current = marker; }
    else setGstSaveErr(out.message);
  }, [mode, gstOpen, rememberGst, gstCompany, gstNumber]);

  // Enabling "Save for next time" (or any flip of the toggle) attempts the save for whatever valid
  // details are already entered — the previous build only saved on a field blur, so toggling it on
  // after typing never persisted (the G1-1 defect). Keyed on `rememberGst` ONLY, via a ref to the
  // latest callback, so it fires on the toggle change and NOT on every keystroke.
  const trySaveGstRef = useRef(trySaveGst);
  trySaveGstRef.current = trySaveGst;
  useEffect(() => {
    if (rememberGst) void trySaveGstRef.current();
  }, [rememberGst]);

  const loadSummary = useCallback(async () => {
    // AKT-UPIRETURN: sequence the pricing calls. On a resume, several loadSummary runs can be in flight
    // at once (the on-entry restore sets the address, the cart then settles its cart_hash, and the
    // visibility recheck fires on return from the UPI app). Each hits the same setSummary; without a
    // guard an EARLIER, default-basket response can land AFTER the restored, basket-matched one and
    // overwrite it — which silently drops the committed wallet (the basketKey no longer matches the
    // outstanding order). That race is timing-dependent, so the wallet "sometimes" survives the round
    // trip. Stamp each call and apply only the latest; this changes no pricing — the server stays the
    // sole money authority, we just stop applying a response a newer request has already superseded.
    const reqId = ++summaryReqRef.current;
    // AKT-UPIRETURN2 — deterministic restore: do not price until the on-entry restore has resolved the
    // address + courier. Pricing earlier issues an INCOMPLETE-basket request (no shipping_method), whose
    // response misses `sameBasket` and drops the committed wallet; this gate guarantees every resume
    // summary carries the restored courier. It never deadlocks a fresh checkout — the restore effect sets
    // the flag as soon as it resolves (restored courier, or the default address with no courier).
    if (!restoreReady) return;
    if (!addressId) { setSummary(null); return; }
    const q = new URLSearchParams({ address_id: String(addressId) });
    if (cart?.cart_hash) q.set('cart_hash', cart.cart_hash);
    // GST is attached whenever a VALID pair has been entered — never gated on whether the accordion is
    // open (AKT-GSTAPPLY), so a collapsed-but-set GST invoice is still priced and sent.
    const gstSend = gstPayload(gstCompany, gstNumber);
    if (gstSend) { q.set('gst_number', gstSend.gst_number); q.set('gst_company', gstSend.gst_company); }
    if (useWallet) q.set('use_wallet', '1');
    if (shippingMethod) q.set('shipping_method', shippingMethod);
    setRepricing(true);
    try {
      const r = await fetch(`/api/checkout/summary?${q.toString()}`);
      const j = await r.json();
      // AKT-UPIRETURN: apply only if this is still the latest request AND the server priced the address
      // we asked for — so a stale or mismatched response can never overwrite the restored, basket-matched
      // summary (and silently drop its committed wallet). The server stays the money authority.
      if (!shouldApplySummary({
        reqId, latestReqId: summaryReqRef.current,
        requestedAddressId: addressId, responseAddressId: j?.data?.address?.id ?? null,
        // AKT-WALLETHOLD: no courier echo — the committed wallet now restores from the order's CONTENTS,
        // not the courier, so a response priced for a re-resolved courier still carries the held wallet.
      })) return;
      if (j.ok) {
        setSummary(j.data);
        if (reopenDeliveryRef.current) {
          reopenDeliveryRef.current = false;
          const fresh = (j.data as CheckoutSummary).shipping_options;
          if (fresh.length > 0 && !fresh.some((o) => o.id === shippingMethod)) setDeliverySheetOpen(true);
        }
        // New App parity (DeliveryOptions): NOTHING is pre-selected. The customer must choose a
        // courier explicitly — the summary still prices a server default for the running total, but
        // the radio stays unchosen and Pay is gated until they pick, so the charge is never one they
        // did not choose. The chosen id re-prices server-side via shipping_method.
      }
    } finally { if (reqId === summaryReqRef.current) setRepricing(false); }
  }, [addressId, gstNumber, gstCompany, useWallet, shippingMethod, cart?.cart_hash, restoreReady]);
  useEffect(() => { loadSummary(); }, [loadSummary]);

  // Changing the address invalidates the courier selection (a different pincode has different
  // couriers); fall back to the server's default pick for the new address. AKT-SELRESTORE: skip the
  // single reset that the on-entry restore triggers when it sets the restored address + courier
  // together — otherwise the restored courier would be nulled immediately and the basket would no
  // longer match the outstanding order.
  useEffect(() => {
    if (skipShipResetRef.current) { skipShipResetRef.current = false; return; }
    setShippingMethod(null);
    setGoneCourier(null);
    reopenDeliveryRef.current = false;
  }, [addressId]);

  /* --------------------------------------------------------------------------------- coupons */
  // Lazy-load the eligible list the first time the coupon panel opens (New App AKT-CPNPEEK). A
  // failure is silent — the list degrades to the manual code box, which is the only universal path.
  const openCouponPanel = useCallback(() => {
    setCouponSheetOpen(true);
    if (eligibleLoadedRef.current) return;
    eligibleLoadedRef.current = true;
    (async () => {
      try { const r = await fetch('/api/coupons'); const j = await r.json(); if (j.ok) setEligible(j.data?.coupons ?? []); } catch { /* keep the manual box */ }
    })();
  }, []);

  // Agent roster loader — fetched once (New App loadAgents). A failure is silent; attribution is
  // optional, so an empty list just means "no one to credit". AKT-GSTCALLER: this is needed BOTH when the
  // picker opens AND on a resume that restored an agent — without the roster the restored agentId can't
  // resolve to a NAME, so the Agent row would read "Not selected" even though the order carries a caller.
  const loadAgents = useCallback(() => {
    if (agentsLoadedRef.current) return;
    agentsLoadedRef.current = true;
    setAgentsLoading(true);
    (async () => {
      try { const r = await fetch('/api/agents'); const j = await r.json(); if (j.ok) setAgents(j.data?.agents ?? []); } catch { /* optional */ }
      finally { setAgentsLoading(false); }
    })();
  }, []);
  const openAgentPicker = useCallback(() => { setAgentPicker(true); loadAgents(); }, [loadAgents]);

  // Apply / remove go through the existing BFF routes; the backend owns the reservation. On success we
  // re-read BOTH the cart (so the badge/drawer reflect the new total) and the checkout summary (the
  // authoritative money shown here). The browser never sends an amount.
  // The one apply path, returning the result so the CouponSheet can show the server's own message
  // inline. Arms CouponWin on success, then re-reads the cart + checkout summary (the browser never
  // sends an amount; the backend owns the reservation and every rupee).
  const applyCouponResult = useCallback(async (code: string): Promise<{ ok: boolean; error?: string }> => {
    const c = code.trim();
    if (!c) return { ok: false };
    try {
      const r = await fetch('/api/cart/coupon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c }) });
      const j = await r.json();
      if (!j.ok) return { ok: false, error: j.message || 'That coupon could not be applied.' };
      winArmed.current = c.toUpperCase();
      await refresh(); await loadSummary();
      return { ok: true };
    } catch { return { ok: false, error: 'Coupons are temporarily unavailable.' }; }
  }, [refresh, loadSummary]);

  // The best-offer "APPLY" chip on the card uses the same path; its failure shows under the card.
  const applyCode = useCallback(async (code: string) => {
    if (couponBusy) return;
    setCouponBusy(true); setCouponErr(null); setCouponNotice(null);
    const r = await applyCouponResult(code);
    if (r.error) setCouponErr(r.error);
    setCouponBusy(false);
  }, [couponBusy, applyCouponResult]);

  const removeCode = useCallback(async () => {
    if (couponBusy) return;
    setCouponBusy(true); setCouponErr(null);
    try {
      await fetch('/api/cart/coupon', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      await refresh(); await loadSummary();
    } catch { setCouponErr('Could not remove the coupon.'); }
    finally { setCouponBusy(false); }
  }, [couponBusy, refresh, loadSummary]);

  // AKT-COUPONREVAL (P1): auto-revalidate the applied coupon against the basket. The backend is
  // authoritative — on every summary read it re-checks the coupon and, when a basket change (quantity
  // up/down, a removed line) drops the cart below the coupon's own rule, reports `coupon.invalidated`
  // and blocks Pay with a `coupon_invalid` reason while the dead coupon stays reserved on the cart. That
  // previously forced the customer to find and tap REMOVE before they could pay. Instead, clear the dead
  // coupon automatically and let the summary recalculate (subtotal, discount, shipping, wallet, payable
  // all refresh via loadSummary); the wallet intent is independent of the coupon and is preserved. Keyed
  // + ref-guarded so it fires exactly once per invalidation and can never loop (after removal the coupon
  // is gone, so `invalidated` is false and the ref resets).
  useEffect(() => {
    const c = summary?.coupon;
    if (!c?.invalidated) { autoRemovedCouponRef.current = null; return; }
    const code = c.code ?? '(coupon)';
    if (autoRemovedCouponRef.current === code || couponBusy) return;
    autoRemovedCouponRef.current = code;
    void (async () => {
      await removeCode();
      setCouponErr(null);
      setCouponNotice(`${code} was removed — it no longer applies to this cart.`);
    })();
  }, [summary?.coupon?.invalidated, summary?.coupon?.code, couponBusy, removeCode]);

  // Unmount: stop any in-flight poll and block late state writes.
  // Set alive TRUE on mount (not just rely on the initial ref): under React StrictMode (dev) the
  // mount effect's cleanup runs once before the effect re-runs, so a cleanup-only "set false" would
  // leave aliveRef stuck false for the session and silently bail every post-await state write. Set it
  // true here so the flag tracks the real mounted/unmounted lifecycle in dev and prod alike.
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; payAbortRef.current?.abort(); }; }, []);

  /**
   * Launch Cashfree, then verify against the backend REGARDLESS of the SDK outcome. The SDK result is
   * advisory only: a success-looking `paymentDetails`, a `payment_aborted` cancel, a redirect or an
   * ambiguous/erroring result are all treated the same — poll `/api/payment/status` (the sole PAID
   * authority) within the 15s UI window. launchCashfreeCheckout never throws. The order is never
   * terminated here, and no second payment is started while this attempt is unresolved.
   */
  /**
   * D1 — resolve a DROPPED attempt promptly (New-App parity). Idempotent and never throws: it asks the
   * backend (via the BFF `/api/checkout/dropped`) to reconcile the order — terminate the gateway order
   * and release any wallet hold — but at most once per order while unsettled.
   *
   * `status` mirrors the New App's two drop vocabularies (services/checkout.ts reportFailed/reconcile):
   *   - RECONCILE (default) ASSERTS NOTHING — the "returned with no verdict" path. The backend re-reads
   *     Cashfree itself; a still-settleable attempt stays ACTIVE/resumable.
   *   - USERDROPPED is the DEFINITIVE-cancel path (the New App's `verdict === 'cancelled'` →
   *     reportFailed(cancelled=true)). It asserts the customer abandoned the sheet, so the backend may
   *     release the wallet hold without waiting to independently prove the order dead.
   * AKT-UPIBACK 2026-12-19: V2 no longer passes USERDROPPED — the web SDK cannot prove a definitive
   * cancel (a UPI-app round-trip looks identical to a sheet dismissal), so `dropStatusForSdk` always
   * yields RECONCILE. USERDROPPED stays accepted here only for shared-endpoint contract parity.
   * Either way a late SUCCESS always wins (`refuse:backend-paid`), and the authoritative status re-read
   * after this call remains the only verdict. On a confirmed wallet release it refreshes the summary so
   * restored balance shows at once, instead of waiting ≤15 min for the shared sweeper.
   */
  const resolveDropped = useCallback(async (orderId: string, status: 'RECONCILE' | 'USERDROPPED' = 'RECONCILE') => {
    const guard = dropGuardRef.current;
    if (!guard.shouldFire(orderId)) return;
    guard.begin(orderId);
    setWalletRestoring(true); // New App parity: the wallet shows "protected / being checked" meanwhile
    try {
      const r = await postDropped(orderId, status);
      guard.settle(orderId, r);
      // AKT-UPIBACK (New-App parity): ALWAYS re-read the summary after a reconcile, not only when the
      // hold was released. On a UPI-app round-trip (select UPI → leave → Back) the order stays ACTIVE
      // and the wallet hold is NOT released — but the checkout must still re-read so the stored
      // committed allocation re-APPLIES the wallet ("₹X from wallet" / "held for this order"), exactly
      // as the New App keeps its in-memory committedWallet across the same round-trip. When the hold
      // WAS released, the same read makes the restored spendable balance visible. A read-only refresh:
      // it reflects the backend's current hold/allocation, it never creates or releases one.
      await loadSummary();
    } finally {
      guard.end(orderId);
      if (aliveRef.current) setWalletRestoring(false);
    }
  }, [loadSummary]);

  const runPayment = useCallback(async (ctx: PaymentCtx, sessionId: string) => {
    payAbortRef.current?.abort();
    const controller = new AbortController();
    payAbortRef.current = controller;
    // sessionId is kept in state (in-memory only, never persisted — F2) so the recovery screen can
    // RE-OPEN this exact session (= resume the SAME order) without re-placing or minting a second order.
    setPay({ ctx, phase: 'launching', outcome: null, sessionId });
    // AKT-CFSCROLL: snapshot the at-rest body/html scroll styles the instant before the Cashfree sheet
    // opens (PaymentBusyScreen is showing — no Sheet scroll-lock is active — so this captures the
    // unlocked state). The SDK locks `document.body` scroll while the sheet is open.
    captureCashfreeScrollFromDom();
    const sdk = await launchCashfreeCheckout(sessionId); // robust: resolves on the sheet closing, never hangs
    // AKT-CFSCROLL: the sheet has closed (SDK's own ✕/return won the race, OR a Back removed the
    // container — which also restores). Undo the SDK's body scroll-lock on every path. Idempotent, and
    // placed BEFORE the abort/unmount return so navigating away never carries a stuck body to the next route.
    restoreCashfreeScrollFromDom();
    if (!aliveRef.current || controller.signal.aborted) return;
    // AKT-UPIBACK 2026-12-19: the web SDK's return is ADVISORY and AMBIGUOUS — it resolves both a
    // deliberate sheet dismissal and a mere UPI-app round-trip (select UPI → leave → Back) as the same
    // `payment_aborted`, so V2 cannot assert a definitive cancel and never sends USERDROPPED.
    // `dropStatusForSdk` therefore always returns RECONCILE (asserts nothing); the backend poll below
    // runs first and owns the verdict, so an aborted-but-actually-paid attempt still reads PAID.
    const dropStatus = dropStatusForSdk(sdk.kind);
    setPay({ ctx, phase: 'verifying', outcome: null, sessionId });
    setVerify({ seconds: null, nonce: 0 }); // "checking now" for the immediate first read; the ring fills in per onSchedule
    const outcome = await pollOrderOutcome(ctx.orderId, {
      signal: controller.signal,
      // AKT-PAYUX: a truthful countdown — pollOrderOutcome reports the REAL gap before each scheduled
      // check (onSchedule) and when a check runs (onTick). UI-only; it changes neither the schedule nor
      // the verdict. Ignore late callbacks after unmount/abort.
      onSchedule: (waitMs) => { if (aliveRef.current && !controller.signal.aborted) setVerify((v) => ({ seconds: Math.max(1, Math.ceil(waitMs / 1000)), nonce: (v?.nonce ?? 0) + 1 })); },
      onTick: () => { if (aliveRef.current && !controller.signal.aborted) setVerify((v) => ({ seconds: null, nonce: (v?.nonce ?? 0) + 1 })); },
    });
    if (!aliveRef.current || controller.signal.aborted) return;
    // AKT-NOTERMACTIVE (B1, 2026-12-24): reconcile — which, against the DEPLOYED shared backend, TERMINATES
    // the gateway order and releases its wallet hold — ONLY when the gateway itself proved the order
    // non-payable (EXPIRED). The old guard reconciled on `shouldReconcile` (ACTIVE/UNKNOWN) too, on the
    // mistaken belief that RECONCILE "asserts nothing"; the live `akt_app_wallet_terminate_and_release`
    // actually calls `akt_app_wallet_terminate_call` UNCONDITIONALLY, so sending RECONCILE on a close/return
    // TERMINATED a still-payable order ("Order closed"). A modal close / Back / UPI-app round-trip must NEVER
    // terminate a still-payable order (owner B1): an ACTIVE order stays resumable so the customer can
    // Continue payment, and a genuinely abandoned order is released by the server-side ≤15-min sweeper, not
    // by a client terminate. UNKNOWN (status unreadable) is treated as possibly-payable for the same
    // money-safety reason. The backend-authoritative poll above remains the only positive verdict.
    //
    // AKT-EXPNOTTERM (New-App parity): EXPIRED still reconciles — the gateway order being expired does NOT
    // release a wallet HOLD that may still sit on it; only the backend's own independent re-read does, and
    // that release would otherwise wait for the sweeper. An EXPIRED order is already non-payable, so the
    // terminate side-effect is harmless, and a late EXPIRED → PAID is still caught by the resting EXPIRED
    // screen (checkLatePaid below).
    if (reconcileOnClose(outcome)) {
      await resolveDropped(ctx.orderId, dropStatus);
      if (!aliveRef.current || controller.signal.aborted) return;
      const after = await fetchOrderOutcome(ctx.orderId);
      if (!aliveRef.current || controller.signal.aborted) return;
      setPay({ ctx, phase: 'result', outcome: after, sessionId });
      return;
    }
    // ACTIVE / UNKNOWN — still resumable. Re-read the summary so the committed wallet re-APPLIES for display
    // on the resumable screen (AKT-UPIBACK), but WITHOUT reconciling: the wallet re-read and the gateway
    // termination are SEPARATE operations (owner B1), and only the read-only re-sync is safe here.
    if (outcome === 'ACTIVE' || outcome === 'UNKNOWN') void loadSummary();
    setPay({ ctx, phase: 'result', outcome, sessionId });
  }, [resolveDropped, loadSummary]);

  /**
   * Resume the SAME ACTIVE order by re-opening its stored session — the New-App "Continue payment"
   * contract. No new order/ref is minted and no second wallet hold or coupon reservation is created;
   * the backend keeps the order ACTIVE while unpaid, so re-opening its session just re-presents the
   * one payment. Never starts a second order automatically — only on this explicit customer action.
   */
  const continuePayment = useCallback(() => {
    const current = payRef.current;
    if (current?.sessionId) void runPayment(current.ctx, current.sessionId);
  }, [runPayment]);

  /**
   * One ownership-gated status read (used by the result screens and by focus/return). Backend-only.
   * `reconcile` (D1) is set ONLY on the "they came back from an external surface while an attempt was
   * unresolved" path: it reconciles the order first (idempotent, RECONCILE-safe — see `resolveDropped`)
   * so a dropped order + its wallet hold are released promptly, then reads the authoritative status.
   * The manual "Re-check" buttons never pass it, so they stay pure reads.
   */
  const recheck = useCallback(async (opts?: { reconcile?: boolean }) => {
    const current = payRef.current;
    if (!current || recheckBusyRef.current) return;
    recheckBusyRef.current = true;
    setRechecking(true);
    // AKT-NOTERMACTIVE (B1, 2026-12-24): read the AUTHORITATIVE status FIRST, then reconcile (which lets the
    // backend terminate + release) ONLY if the order is provably non-payable (EXPIRED). The previous order —
    // reconcile-then-read — sent RECONCILE on every tab-return / UPI-app round-trip, TERMINATING a
    // still-ACTIVE resumable order. Reading first means a return alone never terminates a payable order. The
    // manual "Re-check" buttons pass no `reconcile` and stay pure reads either way.
    let outcome = await fetchOrderOutcome(current.ctx.orderId);
    if (opts?.reconcile && reconcileOnClose(outcome)) {
      await resolveDropped(current.ctx.orderId);
      if (aliveRef.current) outcome = await fetchOrderOutcome(current.ctx.orderId);
    }
    recheckBusyRef.current = false;
    if (!aliveRef.current) return;
    setRechecking(false);
    setPay((p) => (p ? { ...p, phase: 'result', outcome } : p));
  }, [resolveDropped]);

  /**
   * AKT-PAYUX "Return to checkout" — go back to the editable checkout form WITHOUT starting or
   * duplicating anything. Clearing the in-memory `pay` state re-renders the SAME one-screen checkout; the
   * pending order is still ACTIVE on the backend (its signed identity cookie is untouched), so the form
   * re-shows the "Previous payment is pending" note + the "Continue payment" button and keeps the same
   * order / basket / coupon / wallet reservation. This is pure client state + a read-only summary refresh —
   * no api-submit-checkout, no new order, no new hold. If the order has since been PAID, the form's own
   * entry logic (start-fresh-on-PAID, AKT-PAIDFRESH) lands on a clean fresh checkout instead of restarting
   * the paid order, so a success is never turned back into a payment.
   */
  const returnToCheckout = useCallback(() => {
    // AKT-PAYBACK2 (2026-12-24): a Back/return while the Cashfree sheet is open must actually CLOSE the
    // sheet — the v3 `_modal` has no SDK close, so remove its container (validated safe: same end state as
    // Cashfree's own ✕, leaving only the SDK's hidden 0×0 comms iframe). Without this the React overlay
    // dropped but the cross-origin Cashfree iframe stayed on screen, so Back appeared to "do nothing" and
    // the customer kept pressing Back until the history walked out of AKT. No-op when no sheet is open.
    closeCashfreeModal();
    payAbortRef.current?.abort(); // stop any in-flight launch/poll — recheck/return now owns the screen
    setVerify(null);
    setPay(null);                 // drop the payment screen → the editable checkout form renders
    void loadSummary();           // re-sync the resume cue (resumable / wallet-outstanding) from the backend
  }, [loadSummary]);

  // AKT-PAYBACK: the Back-guard's dismiss action, kept in a ref so the guard effect can depend ONLY on
  // the `paymentHeld` boolean (no re-mount churn) while always invoking the latest returnToCheckout.
  // A no-op when already on the form (pay === null) — Back then simply re-arms and keeps the customer on
  // /checkout. It only ABORTS the client wait; it NEVER marks the payment failed (the order stays
  // ACTIVE/resumable and is reconciled by the backend).
  backHandlerRef.current = () => {
    // Close any open Cashfree sheet even if the overlay state has already cleared (defensive), then return
    // to the resumable checkout form. returnToCheckout also closes the sheet, so this is belt-and-braces.
    closeCashfreeModal();
    if (payRef.current) returnToCheckout();
  };

  /**
   * AKT-LATEPAID (New-App parity: features/checkout/CheckoutContext.tsx `checkOutstandingPaid`). While
   * the customer RESTS on the EXPIRED screen, keep asking the backend — but ONLY to upgrade to PAID.
   *
   * WHY. An EXPIRED order is not permanently dead: Cashfree honours a payment attempt that began before
   * expiry and completes within its TTL (up to ~24h), flipping the order EXPIRED → PAID. If we never
   * re-read, the customer sees a dead-end and places a SECOND order for a basket whose first order then
   * settles — the exact duplicate-order / double-charge the owner has been hitting.
   *
   * This is READ-ONLY and backend-authoritative: it never opens a sheet, never declares a verdict, and
   * can ONLY move EXPIRED → PAID (never downgrade, never re-open as resumable). Deduped at most once per
   * 10 s + single-flight (`latePaidGuardRef`), mirroring the New App's latePaidAsked/latePaidBusy. The
   * committed amount shown on success is `pay.ctx.amount` — the payable captured when the order was
   * placed — never the live basket, so the receipt quotes what was actually charged.
   */
  const checkLatePaid = useCallback(async () => {
    const current = payRef.current;
    if (!current || current.outcome !== 'EXPIRED') return; // only a resting EXPIRED order is watched
    const guard = latePaidGuardRef.current;
    const now = Date.now();
    if (!guard.shouldAsk(current.ctx.orderId, now)) return;
    guard.begin(current.ctx.orderId, now);
    try {
      const outcome = await fetchOrderOutcome(current.ctx.orderId);
      if (!aliveRef.current || outcome !== 'PAID') return; // nothing but a real PAID moves the screen
      const latest = payRef.current; // guard against a stale reply after the screen already moved on
      if (!latest || latest.ctx.orderId !== current.ctx.orderId || latest.outcome !== 'EXPIRED') return;
      void refresh(); // the backend empties the cart on a paid order — clear the client badge/drawer now
      setPay({ ctx: current.ctx, phase: 'result', outcome: 'PAID' }); // confirmedPaid unset → PurchaseTracker re-verifies via /api/payment/status
    } finally {
      guard.end();
    }
  }, [refresh]);

  // Re-verify when the customer returns to the tab. This is the web analogue of the New-App
  // foreground/AppState re-check: a return from an EXTERNAL payment surface (Net Banking / bank 3DS
  // in a new tab or popup, or an external UPI app) is the reliable "they came back" signal when the
  // sheet opened a separate window and the SDK `checkout()` promise is still pending.
  //   - During launching/verifying (in-flight): abandon the SDK wait that may never resolve and read
  //     the authoritative backend status — so the page can never stay stuck on "Opening secure payment…".
  //   - On the non-final recovery/processing screens: just re-read, to catch a late SUCCESS.
  // PAID/TERMINATED/EXPIRED are final and never re-polled. Nothing here declares a verdict — the
  // backend status does; an in-modal payment the customer is still completing re-reads as ACTIVE and
  // simply offers "Continue payment", never a false failure.
  useEffect(() => {
    if (!pay) return;
    const inFlight = pay.phase === 'launching' || pay.phase === 'verifying';
    const nonFinalResult = pay.phase === 'session_missing' || (pay.phase === 'result' && pay.outcome !== 'PAID' && pay.outcome !== 'TERMINATED' && pay.outcome !== 'EXPIRED');
    if (!inFlight && !nonFinalResult) return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (inFlight) payAbortRef.current?.abort(); // stop the stale launch/poll; recheck sets the result
      // D1: a return to the tab while an attempt is unresolved is the web "they came back" signal —
      // reconcile the dropped order promptly (idempotent/safe), then read the authoritative status.
      void recheck({ reconcile: true });
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener('focus', onVisible); document.removeEventListener('visibilitychange', onVisible); };
  }, [pay, recheck]);

  // AKT-CFSCROLL safety net: a real-device UPI-app round-trip can restore /checkout from the bfcache
  // with the Cashfree sheet already gone but the SDK's body scroll-lock still applied (the teardown
  // chokepoints run on Back / SDK-close, but a bfcache restore replays neither). On a bfcache restore
  // (`pageshow` persisted) or a tab-return, if NO Cashfree sheet is currently open, undo any lingering
  // lock. Idempotent and snapshot-gated (no-op once a normal teardown already restored), so it never
  // touches the body when there is nothing to heal, and never while a sheet is legitimately open.
  useEffect(() => {
    const heal = () => {
      if (typeof document === 'undefined') return;
      if (document.getElementById(MODAL_CONTAINER_ID)) return; // sheet still open — leave its lock in place
      restoreCashfreeScrollFromDom();
    };
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) heal(); };
    const onVisible = () => { if (document.visibilityState === 'visible') heal(); };
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener('pageshow', onPageShow); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  // AKT-LATEPAID (D1): the EXPIRED screen is the one "final" result that must keep watching — on entry
  // and on every tab-return — for a late EXPIRED → PAID. The recheck effect above deliberately excludes
  // EXPIRED (it must not re-open an expired order as resumable); this one owns it, and can ONLY upgrade
  // to PAID. The 10 s dedupe makes the per-`pay`-change re-subscribe + entry read cheap and idempotent.
  useEffect(() => {
    if (pay?.outcome !== 'EXPIRED') return;
    void checkLatePaid(); // screen entry (New App's idle-entry trigger)
    const onReturn = () => { if (document.visibilityState === 'visible') void checkLatePaid(); };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => { window.removeEventListener('focus', onReturn); document.removeEventListener('visibilitychange', onReturn); };
  }, [pay, checkLatePaid]);

  // Entry re-read (Phase A): landing on Checkout re-syncs the SHARED cart once, so the header/drawer
  // and the `cart_hash` freshness signal reflect the live basket even if they were read on an earlier
  // screen. `loadSummary` already runs on mount for the checkout totals themselves.
  useEffect(() => { void refresh(); /* once, on entry */ }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Idle foreground re-read (Phase A): when NO order/payment is in progress, returning to the tab
  // re-reads the cart AND the checkout summary, so a basket changed elsewhere (the desktop cart drawer,
  // another tab or device, or a server-side cart clear when another order of theirs is paid) can never
  // leave Checkout showing a stale basket. It is deliberately disabled whenever `pay` is set or an order
  // is `placing` — a payment in flight is owned by the recheck effect above and must not be disturbed.
  useEffect(() => {
    if (pay || placing) return;
    const onIdleReturn = () => {
      if (document.visibilityState !== 'visible') return;
      void refresh();
      void loadSummary();
    };
    window.addEventListener('focus', onIdleReturn);
    document.addEventListener('visibilitychange', onIdleReturn);
    return () => { window.removeEventListener('focus', onIdleReturn); document.removeEventListener('visibilitychange', onIdleReturn); };
  }, [pay, placing, refresh, loadSummary]);

  // AKT-PAYBACK (2026-12-24): guard the browser Back button while the payment is HELD, so repeated Back
  // never walks out of AKT (the field defect: Back during/after the Cashfree modal escaping to a Google
  // new tab). "Held" = the overlay is shown and NOT in a final state (PAID / confirmed terminal), OR the
  // overlay was dismissed to the form but a payment LAUNCHED IN THIS TAB is still pending/resumable
  // (`hasOutstanding` + the in-flight marker). It is NOT armed on a cold outstanding-order entry (no
  // launch this tab), so ordinary Back is untouched when no payment is active. Each Back dismisses the
  // overlay to the resumable form (or stays on the form) — it NEVER marks the payment failed. On PAID /
  // confirmed terminal the hold ends and normal Back is restored. (New App parity: payment returns to Review.)
  const payFinal = pay?.phase === 'result' && (pay.outcome === 'PAID' || pay.outcome === 'TERMINATED' || pay.outcome === 'EXPIRED');
  const paymentHeld = pay !== null ? !payFinal : (hasOutstanding && paymentInFlightRecently());
  useEffect(() => {
    if (!paymentHeld) return;
    // AKT-UPIRETURN: mark that a payment excursion is in progress in this tab. If the browser RELOADS the
    // tab on return from the UPI app (so the Back guard below is gone with the unmounted page) and Back
    // lands the customer on /cart, the cart reads this marker and forwards them back to the resumable
    // checkout. Set while held, cleared once that forward fires, on PAID, or by TTL.
    markPaymentInFlight();
    // AKT-PAYBACK: re-arming guard — every Back while held returns to checkout via backHandlerRef (which
    // dismisses the overlay to the resumable form, or keeps the customer on the form). Disarms when
    // `paymentHeld` goes false (PAID / confirmed terminal / no longer resumable).
    return installReturnToCheckoutGuard(() => backHandlerRef.current());
  }, [paymentHeld]);

  // AKT-BACKNAV: the checkout-specific "keep Back in-app" form guard was REMOVED here. It hard-navigated
  // every armed Back to /cart (window.location.assign) — a full reload that flashed a blank screen and
  // re-ran the cart bootstrap (amplifying the fail-to-guest sign-in-modal race), and it routed Back to
  // /cart from the FORM instead of the correct parent. "Only Home exits, Back pops to the real parent" is
  // now handled globally for every route by <BackGuard> (components/BackGuard.tsx + lib/back-nav.ts),
  // modelled on the New App's exitGuard. The in-page OVERLAY guard above (dismiss the Cashfree sheet on
  // Back, no navigation) is kept — it is the correct behaviour for an open in-page payment sheet.

  // AKT-UPIRETURN: a CONFIRMED PAID verdict ends the excursion — clear the resume marker. A paid order
  // deliberately KEEPS its checkout identity (so PurchaseTracker can fire), so /api/checkout/outstanding
  // would still return it as resumable; without this, a later cart visit could forward the customer back
  // onto a settled order. TERMINATED/EXPIRED already flag the identity terminal (outstanding then returns
  // null), so PAID is the one outcome that needs this. Only a real PAID clears it — a still-resumable
  // 'failed'/dropped attempt keeps the marker so a genuine remount can still recover the live order.
  useEffect(() => {
    if (pay?.phase === 'result' && pay.outcome === 'PAID') clearPaymentInFlight();
  }, [pay?.phase, pay?.outcome]);

  async function placeOrder() {
    if (!addressId || placing || pay) return;
    // Best-effort profile save on submit (G1-1): catches details populated without a trailing blur
    // (autofill, Enter). Fire-and-forget — never awaited — so a failed/slow save can't block or delay
    // the order, which always carries the GST entered for THIS order via the payload below (attached
    // whenever a valid pair exists — AKT-GSTAPPLY). The save predicate guards signed-in/remember/
    // validity/changed, and the single-flight dedups any in-flight blur/toggle save.
    void trySaveGst();
    setPlaceErr(''); setPlacing(true);
    let j: { ok?: boolean; code?: string; message?: string; data?: PlaceResult };
    try {
      const r = await fetch('/api/checkout/place', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotency_key: idemKey, address_id: addressId, shipping_method: shippingMethod ?? summary?.shipping?.id ?? 'standard',
          cart_hash: cart?.cart_hash, use_wallet: useWallet,
          ...(billingAddressId && billingAddressId !== addressId ? { billing_address_id: billingAddressId } : {}),
          ...(agentId ? { agent_id: agentId } : {}),
          ...(gstPayload(gstCompany, gstNumber) ?? {}),
        }),
      });
      j = await r.json();
      if (!r.ok || !j.ok || !j.data) {
        setPlacing(false);
        if (j?.code === 'cart_changed') { setPlaceErr('Your cart changed — totals refreshed. Please review.'); loadSummary(); }
        else if (j?.code === 'courier_unavailable' && shippingMethod) {
          // Clearing the choice re-reads the summary (fresh couriers); the sheet opens when that is in.
          setGoneCourier(shippingMethod); reopenDeliveryRef.current = true; setShippingMethod(null);
        }
        else if (j?.code === 'reconcile_required') setPlaceErr(j.message || 'A previous payment is still being reviewed. Please wait a little before trying again — your earlier order is safe.');
        else setPlaceErr(j?.message || 'Could not place the order.');
        return;
      }
    } catch {
      setPlacing(false);
      setPlaceErr('Could not place the order. Please check your connection and try again.');
      return;
    }
    const d = j.data;
    // Capture the item set + shipping/tax/coupon NOW (the cart clears after placing) — used by the
    // purchase event, which fires only once the backend confirms PAID. value = Σ item price×qty.
    const ctx: PaymentCtx = {
      orderId: d.order_id,
      amount: d.payable.amount_paise / 100,
      items: (summary?.items ?? []).map(itemFromCartLine),
      extras: {
        ...(summary?.totals ? { shipping: summary.totals.shipping_paise / 100, tax: summary.totals.tax_paise / 100 } : {}),
        ...(summary?.coupon?.code ? { coupon: summary.coupon.code } : {}),
      },
    };
    setPlacing(false);
    // Already paid — a same-basket duplicate the backend recognised as PAID, OR a fully wallet-funded
    // order settled at placement (AKT-WALONLY, no Cashfree leg). Straight to the paid screen, and
    // re-sync the cart: the backend emptied it at placement, so this clears the client badge/drawer now
    // rather than on the next navigation. The order identity was already cleared server-side (place route).
    // confirmedPaid: the PAID came from the backend's place response (wallet-only settle or recognised-
    // paid duplicate), which has no Cashfree order for the status endpoint to re-read — so PurchaseTracker
    // fires on this authoritative placement-time signal. The normal Cashfree path leaves it unset and
    // re-verifies via /api/payment/status, where the independent read still matters.
    if (d.status === 'PAID') { void refresh(); setPay({ ctx, phase: 'result', outcome: 'PAID', confirmedPaid: true }); return; }
    // Order created but NO payment session returned → safe recoverable state. Preserve the order
    // identity; never auto-create another order.
    if (!d.payment.session_id) { setPay({ ctx, phase: 'session_missing', outcome: null }); return; }
    // Normal path: open Cashfree and verify with the backend.
    void runPayment(ctx, d.payment.session_id);
  }

  if (pay) {
    if (pay.phase === 'launching') return <PaymentBusyScreen label="Opening secure payment…" />;
    if (pay.phase === 'verifying') return <VerifyingScreen seconds={verify?.seconds ?? null} nonce={verify?.nonce ?? 0} />;
    if (pay.phase === 'session_missing') return <SessionMissingScreen ctx={pay.ctx} onRecheck={recheck} rechecking={rechecking} onReturn={returnToCheckout} />;
    if (pay.outcome === 'PAID') return <PaidScreen ctx={pay.ctx} confirmedPaid={pay.confirmedPaid} />;
    if (pay.outcome === 'TERMINATED') return <TerminalScreen ctx={pay.ctx} expired={false} />;
    if (pay.outcome === 'EXPIRED') return <TerminalScreen ctx={pay.ctx} expired />;
    return <ProcessingScreen ctx={pay.ctx} onRecheck={recheck} rechecking={rechecking} onContinue={pay.sessionId ? continuePayment : undefined} onReturn={returnToCheckout} />; // ACTIVE / UNKNOWN — resumable
  }
  const gate = checkoutGateView({ ready, isServer: mode === 'server', modalOpen: loginOpen, cartCount: cart?.count ?? null, hasOutstanding });
  // Signed out, modal open → a CALM, STATIC backdrop sits behind the sign-in sheet.
  if (gate === 'signin') return <Gate title="Checkout"><p className="text-sm text-ink-muted">Please sign in to continue — your cart is saved.</p></Gate>;
  // Signed out, modal dismissed → a quiet fallback that reopens sign-in; the cart is preserved.
  if (gate === 'signin-dismissed') return <Gate title="Checkout"><p className="text-sm text-ink-muted">Please sign in to continue — your cart is saved.</p><button onClick={openLogin} className="mt-6 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-white active:scale-[0.98]">Sign in</button><Link href="/cart" className="mt-3 text-[13px] font-semibold text-ink-muted hover:text-ink">Back to cart</Link></Gate>;
  if (gate === 'empty') return <Gate title="Checkout"><p className="text-sm text-ink-muted">Your cart is empty.</p><Link href="/categories" className="mt-6 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-white">Browse parts</Link></Gate>;
  if (loading) return <CheckoutSkeleton />;

  // AKT-ONESCREEN (New-App parity): a resumable OUTSTANDING order is resumed IN the one Checkout screen
  // — NOT a separate frozen-order panel. The normal section stack renders; the delivery address, GST,
  // caller and delivery option stay editable; a "Previous payment is pending" note + the "Continue
  // payment" label (below) mark the resume, and the existing place-route lifecycle (same ref → original
  // session; a changed amount re-keys to a new order) carries it. This mirrors the New App's ReviewScreen,
  // which keeps its single screen up on an outstanding order and never swaps in a different layout.

  const t = summary?.totals;
  const selected = addresses.find((a) => a.id === addressId);
  // AKT-V2-P1-12: exactly ONE "Default" badge, like the account book (effectiveDefaultId), since the
  // backend does not enforce a single default — two is_default rows otherwise badge two addresses here.
  const effDefaultId = effectiveDefaultId(addresses);
  const items = summary?.items ?? [];
  const w = summary?.wallet;
  // AKT-ONESCREEN: the one-screen resume signal — a same-basket outstanding order is being resumed. The
  // general `summary.resumable` covers ANY resumable order (the fix for non-wallet orders, which the
  // wallet-only `w.outstanding` missed); `w.outstanding` is kept in the OR so a wallet HELD allocation on
  // a contents-matched order still counts (AKT-WALLETHOLD). Drives the "Previous payment is pending" note
  // and the "Continue payment" label — placing re-uses the same ref (sameBasket) to resume the order.
  const resuming = summary?.resumable === true || !!w?.outstanding;
  const deliveryOptions = summary?.shipping_options ?? [];
  // New App parity: the selection is the customer's explicit choice only — never the server default,
  // so the row reads "unchosen" until they pick, and Pay is gated below on `deliveryChosen`.
  // A courier must be chosen when the address has options. No options (unserviceable) is handled by
  // the summary's own `no_delivery` reason, so it does not block here.
  // AKT-COURIERGONE: a chosen courier that is not in the server's list counts as not chosen. The summary then
  // prices its default courier, and that charge must not be shown as if the customer had picked it.
  const chosenShip = deliveryOptions.find((o) => o.id === shippingMethod) ?? null;
  const deliveryChosen = deliveryOptions.length === 0 || !!chosenShip;
  const courierGone = !deliveryChosen && !!shippingMethod;
  const goneId = deliveryChosen ? null : (goneCourier ?? shippingMethod);
  // Never "not available" above a list that offers it (it came back, or moved between standard and fast).
  const courierNotice = !goneId ? null
    : deliveryOptions.some((o) => o.name === courierName(goneId)) ? 'Please choose your delivery option again.'
    : courierGoneMessage(goneId);
  // The choice is kept while its courier is missing, so ask once more before offering the others: if the
  // courier is back it is simply chosen again, and an unpaid order placed with it resumes as before.
  const openDelivery = async () => {
    if (!courierGone) { reopenDeliveryRef.current = false; setDeliverySheetOpen(true); return; }
    reopenDeliveryRef.current = true;
    try { await loadSummary(); } catch { /* offline: the last list is still there to choose from */ }
    if (reopenDeliveryRef.current) { reopenDeliveryRef.current = false; setDeliverySheetOpen(true); }
  };
  const billingSame = !billingAddressId || billingAddressId === addressId;
  const billingAddr = billingSame ? null : (addresses.find((a) => a.id === billingAddressId) ?? null);
  const selectedAgent = agentId ? (agents.find((a) => a.id === agentId) ?? null) : null;
  // The pre-coupon goods total (taxable + GST), which the backend tests coupon min_order against —
  // the website analogue of the New App's couponBasis.
  const couponBasis = t ? Math.round(t.subtotal_paise / 100) : 0;
  const bestOffer = summary?.coupon?.code || summary?.coupon?.invalidated ? null : pickBestOffer(eligible, couponBasis);
  const savingsPaise = cart?.totals.savings_paise ?? 0;
  // Pay bar amount: when the wallet covers part of the order, the customer pays the online remainder;
  // otherwise the full grand total. Every figure here is the server's (summary.wallet / totals).
  // `walletOn` keys off the SERVER's applied amount too, so a RESUMED order whose wallet was committed
  // (committed > 0) reads as "on" even if the live toggle is off — the money is already allocated.
  const walletOn = useWallet || (w?.applied_paise ?? 0) > 0;
  // New App parity (AKT-V2-P1-05): the delivery charge and the headline total are computed by the pure
  // `checkoutDisplayPricing` helper — before a courier is chosen it shows no charge ("—") and a
  // shipping-excluded total, so the panel never contradicts the "Select delivery option" pay button.
  const pricing = checkoutDisplayPricing({
    totals: t ?? null,
    deliveryChosen,
    wallet: w ?? null,
    walletOn,
    useWalletToggle: useWallet,
    walletOutstanding: w?.outstanding, // resumed same-basket order: show "Paid from wallet" even if the live toggle is off (AKT-V2-P1-11)
    fallbackGrandPaise: cart?.totals.grand_paise,
  });
  const payOnline = pricing.totalPaise / 100;
  const payLabel = pricing.label;
  // AKT-H2UI: the wallet row's three states (New App ReviewScreen): restoring → the amount is protected;
  // applied/held → "Applied to this order" (never a bare "₹0 available" while money is held); else the
  // spendable balance. The row shows whenever there is a balance, an applied/held amount, or a restore
  // in flight — otherwise it is hidden (New App: a zero balance with no allocation hides the option).
  const walletApplied = w ? w.applied_paise / 100 : 0;
  const walletHeld = w ? w.held_paise / 100 : 0;
  const showWalletRow = !!w && (w.available_paise > 0 || w.applied_paise > 0 || w.held_paise > 0 || walletRestoring);
  const walletCaption = walletRestoring
    ? 'Checking your payment — your amount is protected'
    : walletApplied > 0
      ? (w!.outstanding ? 'Applied to this order · safe, released if the payment doesn’t complete' : 'Applied to this order')
      : walletHeld > 0
        ? `${inr(walletHeld)} held for this order — safe, released if the payment doesn’t complete`
        // AKT-V2-P1-10: just "₹X available", like the New App. The old "· usable only when it covers the
        // full order" clause was false — V2 applies a PARTIAL wallet (min(balance, grand), summary route)
        // exactly like the New App, so the wallet is usable below the order total. The clause only flashed
        // transiently while the summary refetched after the toggle flipped on, wrongly telling the customer
        // their wallet could not be used. combined_enabled is a derived display label, never a payment gate.
        : `${inr((w?.available_paise ?? 0) / 100)} available`;
  const canPay = !!summary?.ready && !placing && deliveryChosen;
  // The pay affordance names the one missing step, the way the New App's pay button reads
  // "Select delivery option" until a courier is chosen.
  const needsDelivery = !!summary?.ready && !deliveryChosen;
  const blockerNote = needsDelivery ? 'Select a delivery option' : summary && !summary.ready ? (REASON[summary.reasons[0]] ?? '') : '';
  // The pay-card reason bullets. When items are unavailable we name them in a dedicated banner (with a
  // path to remove each), so the generic "Some items are no longer available — review your cart" bullet
  // would just be a vaguer duplicate — drop it here and let the banner carry that reason.
  const payReasons = summary && !summary.ready
    ? summary.reasons.filter((r) => !(r === 'out_of_stock' && summary.unavailable.length > 0))
    : [];
  // New App parity: an outstanding same-basket order resumes rather than places anew, so the button
  // reads "Continue payment" (the backend answers the re-used ref with the existing order + session).
  const payPrimary = placing ? 'Placing…' : needsDelivery ? 'Select delivery option' : (resuming ? 'Continue payment' : 'Place order');
  // AKT-CKDELIVCTA: "Select delivery option" is enabled and OPENS the list — choosing a courier spends
  // no money, places no order and cannot fail, so the control never refuses the tap. Gated on there
  // being options to open (needsDelivery already implies deliveryOptions.length > 0). Once a courier is
  // chosen the button is the Place-order button again; `placeOrder` and its idempotency key are untouched.
  const payAction = needsDelivery ? openDelivery : placeOrder;
  const payDisabled = placing ? true : needsDelivery ? false : !canPay;

  // The wallet toggle + secure note that sit above the Pay button in both the mobile fixed bar and
  // the desktop inline pay card (New App AKT-WALLETBAR: the last money decision, beside the amount).
  const payExtras = (
    <>
      {showWalletRow && (
        <label className={`mb-2 flex items-center gap-3 rounded-xl border border-surface-border bg-surface px-3 py-2.5 ${walletRestoring ? 'cursor-default opacity-90' : 'cursor-pointer'}`}>
          <span className={`flex h-7 w-7 items-center justify-center rounded-full ${walletOn || walletHeld > 0 ? 'bg-success/15 text-success' : 'bg-surface-strong text-ink-muted'}`}><WalletIcon /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold text-ink">{walletOn && walletApplied > 0 ? `${inr(walletApplied)} from wallet` : 'Use wallet balance'}</span>
            <span className={`block text-[11.5px] ${walletRestoring ? 'text-ink-muted' : walletOn || walletHeld > 0 ? 'text-success' : 'text-ink-muted'}`}>{walletCaption}</span>
          </span>
          {/* The toggle is disabled while a hold is being resolved (New App: disabled={walletRestoring}),
              so the customer can't flip the wallet mid-reconcile. The money stays safe either way. */}
          <input type="checkbox" role="switch" checked={walletOn} disabled={walletRestoring} onChange={(e) => setUseWallet(e.target.checked)} aria-label="Use wallet balance" className="h-5 w-5 accent-brand disabled:opacity-50" />
        </label>
      )}
      <div className="mb-2 flex items-center gap-2 text-[11.5px] text-ink-muted">
        <ShieldIcon /> Payments are handled by AKT’s payment partner
      </div>
    </>
  );

  // ---------------------------------------------------------------------------------------------
  // Section cards, each defined once and arranged two ways below: a single stacked column for
  // mobile/tablet (the approved New-App order, unchanged) and a 65/35 two-column grid for desktop
  // (xl+) with a sticky order summary on the right. Sharing the same elements means the mobile
  // layout stays byte-identical while desktop only re-flows where each card sits. (New App mockup.)
  // ---------------------------------------------------------------------------------------------
  const addressBlock = (
            <Block title="Delivery address" actionLabel={addresses.length ? (selected ? 'Change' : 'Select') : 'Add'} onAction={() => setAddressSheetMode('delivery')} attention={ready && !selected}>
              {selected ? (
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/[0.08] text-brand"><PinIcon /></span>
                  <div className="min-w-0 text-[13px] leading-relaxed">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">{(selected.kind || 'Address')}</span>
                      {selected.id === effDefaultId && <span className="rounded-full bg-success/15 px-2 py-0.5 text-[10.5px] font-bold text-success">Default</span>}
                    </div>
                    <div className="mt-0.5 font-semibold text-ink">{selected.name}</div>
                    <div className="text-ink-soft">{selected.address1}{selected.address2 ? `, ${selected.address2}` : ''}, {selected.city}, {selected.state} — {selected.pincode}</div>
                    {selected.phone && <div className="mt-0.5 flex items-center gap-1 text-ink-muted"><PhoneIcon /> {selected.phone}</div>}
                  </div>
                </div>
              ) : addresses.length === 0 ? (
                <button type="button" onClick={() => setAddressSheetMode('delivery')} className="flex w-full items-center gap-2 text-left text-[13px] font-semibold text-brand">+ Add a delivery address</button>
              ) : (
                <button type="button" onClick={() => setAddressSheetMode('delivery')} className="flex w-full items-center gap-2 text-left text-[13px] font-semibold text-brand">Select a delivery address</button>
              )}
            </Block>
  );
  // Billing address — invoice only. Defaults to the delivery address (sends nothing); a different
  // SAVED address can be chosen. It never affects the courier quote or charge.
  const billingBlock = (
            <Block title="Billing address" actionLabel={billingSame ? 'Change' : 'Edit'} onAction={() => setAddressSheetMode('billing')}>
              {billingSame ? (
                <div className="flex items-center gap-3 text-[13px]">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-strong text-ink-muted"><ReceiptIcon /></span>
                  <div><div className="text-ink">Same as delivery address</div><div className="text-ink-muted">Used for your invoice only.</div></div>
                </div>
              ) : billingAddr ? (
                <div className="flex items-start gap-3 text-[13px]">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-strong text-ink-muted"><ReceiptIcon /></span>
                  <div className="min-w-0">
                    <div className="font-semibold text-ink">{billingAddr.name}</div>
                    <div className="text-ink-soft">{billingAddr.address1}{billingAddr.address2 ? `, ${billingAddr.address2}` : ''}, {billingAddr.city}, {billingAddr.state} — {billingAddr.pincode}</div>
                    <span className="mt-1.5 inline-block rounded-full border border-surface-border px-2 py-0.5 text-[10.5px] font-semibold text-ink-muted">Different from delivery address</span>
                  </div>
                </div>
              ) : null}
            </Block>
  );
  // Delivery — a courier chooser. The options and their charges are the backend's own
  // (api-show-courier-charges); picking one re-prices the order server-side. Nothing is simulated.
  // AKT-CKDELIVROW parity: ONE compact row, not an inline radio list. Unchosen it prompts "Select
  // delivery option" and opens the sheet; chosen it shows the courier, time and charge with a way back
  // into the list. The full list (ranked, badged) lives in <DeliverySheet>, opened here and by the pay
  // button. Server re-prices on the pick (setShippingMethod → summary's shipping_method param).
  const deliveryBlock = (
            <div className="p-4">
              {/* AKT-CKDELIVROW parity: the New App retired the tinted CTA box for a plain 44px row —
                  cube icon, "Delivery option" (black), the status, and "Choose ›" (the only red). The
                  pay button does the asking, so the label is never reddened. */}
              {deliveryOptions.length > 0 ? (
                <button type="button" onClick={() => void openDelivery()} className="flex w-full items-center gap-3 text-left" aria-label={chosenShip ? `Change delivery option, currently ${chosenShip.name}` : `Select a delivery option, ${deliveryOptions.length} available`}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/[0.08] text-brand"><CubeIcon /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-ink">Delivery option</span>
                    <span className="block text-[12px] text-ink-muted">{chosenShip ? <>{chosenShip.name}{chosenShip.eta && <> · <span className="whitespace-nowrap">{chosenShip.eta}</span></>}</> : 'Not selected'}</span>
                  </span>
                  {chosenShip ? (
                    <span className="shrink-0 text-right text-[12px]">
                      <span className="block font-semibold tabular-nums text-ink">{chosenShip.rate_paise === 0 ? 'Free' : inr(chosenShip.rate_paise / 100)}</span>
                      <span className="block font-bold text-brand">Change</span>
                    </span>
                  ) : (
                    <span className="shrink-0 text-[12px] font-bold text-brand">Choose ›</span>
                  )}
                </button>
              ) : (
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-strong text-ink-muted"><CubeIcon /></span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-ink">Delivery option</div>
                    <div className="text-[12px] text-ink-muted">{!selected ? 'Choose a delivery address to see options.' : repricing ? 'Checking delivery for this address…' : 'We don’t deliver to this address yet — try another.'}</div>
                  </div>
                </div>
              )}
              {courierNotice && <p className="mt-2 text-[12px] text-danger">{courierNotice}</p>}
            </div>
  );
  // The invoice identity — GST invoice and Agent Name.
  // Clear the entered GST so it is no longer applied to this order (AKT-GSTAPPLY). gstPrefilledRef is
  // left set, so re-opening the section does not silently re-fill the saved profile the customer just
  // removed; they can still re-type or the saved profile remains available for next time.
  const removeGst = () => { setGstCompany(''); setGstNumber(''); };
  const gstBlock = (
            <Block title="GST invoice" open={gstOpen} onToggle={() => setGstOpen((v) => !v)}>
              {gstOpen ? (() => {
                const org = gstCompany.trim();
                const gstin = normaliseGstin(gstNumber);
                const oErr = orgNameError(gstCompany);
                const gErr = gstinError(gstNumber);
                const pairOk = gstPairReady(org, gstin);
                const savedMatch = pairOk && sameGst(savedGst, { orgName: org, gstin });
                return (
                  <div className="space-y-2">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input value={gstCompany} onChange={(e) => setGstCompany(e.target.value)} onBlur={() => void trySaveGst()} placeholder="Company name" aria-label="GST company name" className="rounded-xl border border-surface-border bg-surface px-3 py-2.5 text-sm outline-none transition focus:border-ink focus:ring-2 focus:ring-ink/10" />
                      <input value={gstNumber} onChange={(e) => setGstNumber(normaliseGstin(e.target.value))} onBlur={() => void trySaveGst()} placeholder="GSTIN (15 chars)" aria-label="GSTIN" maxLength={15} className="rounded-xl border border-surface-border bg-surface px-3 py-2.5 text-sm uppercase outline-none transition focus:border-ink focus:ring-2 focus:ring-ink/10" />
                    </div>
                    {(gErr || oErr) && <p className="text-[12px] text-danger">{gErr || oErr}</p>}
                    {/* Immediate confirmation while editing (AKT-GSTAPPLY) — a valid pair is applied
                        to this order right away, so the customer is never left unsure whether it took. */}
                    {pairOk && (
                      <div className="flex items-center gap-2 rounded-lg bg-success/10 px-2.5 py-2 text-[12px] font-semibold text-success">
                        <CheckIcon /> GST invoice ready — GSTIN •••{gstinTail(gstin)} will be on this invoice
                      </div>
                    )}
                    {mode === 'server' && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-[12px] text-ink-muted">
                          <input type="checkbox" checked={rememberGst} onChange={(e) => setRememberGst(e.target.checked)} className="accent-brand" /> Save for next time
                        </label>
                        {gstSaving ? (
                          <span className="text-[12px] text-ink-muted">Saving…</span>
                        ) : gstSaveErr ? (
                          <span className="text-[12px] text-signal">{gstSaveErr}</span>
                        ) : savedMatch ? (
                          <span className="inline-flex items-center gap-1 text-[12px] text-success">
                            <CheckIcon /> Saved for next time
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })() : gstPairReady(gstCompany.trim(), normaliseGstin(gstNumber)) ? (
                // Applied state — an affirmative row (check + accent), like the Coupon and Wallet rows,
                // so a set GST invoice no longer reads as an empty optional section. Tap the header to
                // edit, or Remove to clear it (which drops it from the order — AKT-GSTAPPLY).
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-success/15 text-success"><CheckIcon /></span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-success">GST invoice added</div>
                    <div className="truncate text-[11.5px] text-ink-muted">GSTIN •••{gstinTail(normaliseGstin(gstNumber))} will be on the invoice</div>
                  </div>
                  <button type="button" onClick={removeGst} className="shrink-0 text-[12px] font-bold text-brand transition hover:underline">Remove</button>
                </div>
              ) : (
                <p className="text-[13px] text-ink-muted">Add a GSTIN to claim input tax credit</p>
              )}
            </Block>
  );
  // Agent Name — the caller the customer credits for this order. Optional, never preselected;
  // the backend owns attribution (agent_id).
  const agentBlock = (
            <Block title="Agent Name" actionLabel={agentPicker ? 'Done' : (selectedAgent ? 'Change' : 'Choose')} onAction={agentPicker ? () => setAgentPicker(false) : openAgentPicker}>
              {agentPicker ? (
                <div className="space-y-2" role="radiogroup" aria-label="Agent name">
                  <label className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${!agentId ? 'border-brand bg-brand/[0.04]' : 'border-surface-border'}`}>
                    <input type="radio" name="agent" checked={!agentId} onChange={() => { setAgentId(null); setAgentPicker(false); }} className="accent-brand" />
                    <span className="text-[13px] text-ink">No one — don’t credit an agent</span>
                  </label>
                  {agents.map((a) => (
                    <label key={a.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${agentId === a.id ? 'border-brand bg-brand/[0.04]' : 'border-surface-border'}`}>
                      <input type="radio" name="agent" checked={agentId === a.id} onChange={() => { setAgentId(a.id); setAgentPicker(false); }} className="accent-brand" />
                      <span className="text-[13px] font-semibold text-ink">{a.name}</span>
                    </label>
                  ))}
                  {agentsLoading ? <p className="text-[13px] text-ink-muted">Loading agents…</p> : agents.length === 0 ? <p className="text-[13px] text-ink-muted">No agents available.</p> : null}
                </div>
              ) : (
                <div className="flex items-center gap-3 text-[13px]">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-strong text-ink-muted"><PersonIcon /></span>
                  <div className="min-w-0 flex-1">{selectedAgent ? <span className="font-semibold text-ink">{selectedAgent.name}</span> : <span className="text-ink-muted">Not selected</span>}</div>
                  {/* New App AKT-AGENTCLEAR: one-tap clear beside the row, so removing the credited
                      agent never means opening the picker and hunting for "No one". */}
                  {selectedAgent && (
                    <button
                      onClick={() => setAgentId(null)}
                      aria-label={`Remove ${selectedAgent.name} as the agent for this order`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-muted transition hover:bg-surface-strong active:text-brand"
                    >
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                    </button>
                  )}
                </div>
              )}
            </Block>
  );
  // Coupons & offers (server-owned). Applied → the saving + Remove; otherwise a way in to the
  // eligible list and the manual code box.
  const couponsCard = (
          <section className="rounded-2xl border border-surface-border bg-surface p-4">
            <h2 className="mb-3 text-[13px] font-semibold text-ink">Coupons &amp; offers</h2>
            {summary?.coupon?.invalidated ? (
              /* The backend dropped this coupon (expired, or the cart fell below its min order) but keeps
                 it reserved, so Place order is blocked until it's removed. Surface that REMOVE here —
                 without it the customer saw only the server's "Remove the coupon" error and no control. */
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-danger/10 text-danger" aria-hidden>
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold text-danger">{summary.coupon.code ? `${summary.coupon.code} can’t be used for this order` : 'A coupon on your cart is no longer valid'}</div>
                  <div className="text-[11.5px] text-ink-muted">Remove it to place your order</div>
                </div>
                <button onClick={() => void removeCode()} disabled={couponBusy} className="shrink-0 text-[12px] font-bold text-brand disabled:opacity-50">{couponBusy ? '…' : 'REMOVE'}</button>
              </div>
            ) : summary?.coupon?.code ? (
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-success/15 text-success"><CheckIcon /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold text-success">Saved {inr((summary.coupon.discount_paise || 0) / 100)} with {summary.coupon.code}</div>
                  <div className="text-[11.5px] text-ink-muted">Applied to this order</div>
                </div>
                <button onClick={() => void removeCode()} disabled={couponBusy} className="shrink-0 text-[12px] font-bold text-brand disabled:opacity-50">{couponBusy ? '…' : 'REMOVE'}</button>
              </div>
            ) : bestOffer ? (
              /* New App AKT-CPNOFFER: the one offer worth naming, with the action beside it. "View all
                 coupons" opens the full sheet. Apply still goes to the server; shortfall is a hint only. */
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand/[0.08] text-brand"><TagIcon /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold text-ink">{offerSave(bestOffer)} with {bestOffer.code}</div>
                    {bestOffer.shortfall > 0 ? (
                      <div className="text-[11.5px] font-medium text-signal">Shop {inr(bestOffer.shortfall)} more to apply</div>
                    ) : bestOffer.minOrder > 0 ? (
                      <div className="text-[11.5px] text-ink-muted">Min order {inr(bestOffer.minOrder)} · met</div>
                    ) : null}
                  </div>
                  {bestOffer.shortfall > 0 ? (
                    <span className="shrink-0 rounded-full border border-surface-border px-2.5 py-1 text-[11px] font-bold text-ink-muted">LOCKED</span>
                  ) : (
                    <button onClick={() => void applyCode(bestOffer.code)} disabled={couponBusy} className="shrink-0 text-[12px] font-bold text-brand disabled:opacity-50">{couponBusy ? '…' : 'APPLY'}</button>
                  )}
                </div>
                <button onClick={openCouponPanel} className="flex items-center gap-1 text-[12px] font-semibold text-brand">View all coupons <ChevronIcon className="h-3.5 w-3.5" /></button>
              </div>
            ) : (
              <button onClick={openCouponPanel} className="flex w-full items-center gap-2 text-left text-[13px] font-semibold text-brand">
                <TagIcon /> Have a coupon code?
                <ChevronIcon className="ml-auto" />
              </button>
            )}
            {couponErr && <p className="mt-2 text-[12px] text-danger">{couponErr}</p>}
            {!couponErr && couponNotice && <p className="mt-2 text-[12px] text-ink-muted">{couponNotice}</p>}
          </section>
  );
  // Price details — collapsible; every figure is the server's own. (Mobile/tablet; the desktop
  // column below shows an always-expanded summary instead.)
  const priceCard = (
          <section className="rounded-2xl border border-surface-border bg-surface p-4">
            <button onClick={() => setPrices((v) => !v)} className="flex w-full items-center justify-between" aria-expanded={prices}>
              <h2 className="text-[13px] font-semibold text-ink">Price details</h2>
              <ChevronIcon className={prices ? 'rotate-180 transition' : 'transition'} />
            </button>
            <dl className="mt-3 space-y-2 text-[13px]">
              {prices && t && (
                <>
                  <PriceRow label={`Items total (${items.length || cart?.count || 0})`} value={inr((t.subtotal_paise ?? 0) / 100)} />
                  <PriceRow label="Taxable value" value={inr(Math.max(0, (t.subtotal_paise - t.tax_paise)) / 100)} muted />
                  <PriceRow label="GST" value={inr((t.tax_paise ?? 0) / 100)} muted />
                </>
              )}
              {prices && t && t.discount_paise > 0 && <PriceRow label={summary?.coupon?.code ? `Coupon discount (${summary.coupon.code})` : 'Coupon discount'} value={`− ${inr(t.discount_paise / 100)}`} good />}
              {prices && <PriceRow label="Delivery charge" value={pricing.deliveryChargePaise === null ? '—' : pricing.deliveryChargePaise === 0 ? 'Free' : inr(pricing.deliveryChargePaise / 100)} muted />}
              {prices && pricing.showWalletApplied && w && <PriceRow label="Paid from wallet" value={`− ${inr(w.applied_paise / 100)}`} good />}
            </dl>
            {prices && <div className="my-3 h-px bg-surface-border" />}
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-ink">{payLabel === 'Pay online' ? 'Pay online now' : 'Total amount'}</div>
                <div className="text-[11.5px] text-ink-muted">{!deliveryChosen ? 'Delivery charge is added once you choose a courier' : 'Confirmed by AKT before payment'}</div>
              </div>
              <div className="t-price text-ink">{inr(payOnline)}</div>
            </div>
          </section>
  );
  // Items — collapsible thumbnail row / full list.
  const itemsCard = (
          <section className="rounded-2xl border border-surface-border bg-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-ink">Items ({items.length || cart?.count || 0})</h2>
              {items.length ? <button onClick={() => setItemsOpen((v) => !v)} className="text-[12px] font-semibold text-brand">{itemsOpen ? 'Hide' : 'View'}</button> : null}
            </div>
            {!itemsOpen ? (
              <div className="flex items-center gap-2 overflow-x-auto">
                {items.slice(0, 6).map((it) => (
                  <div key={it.pid} className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-surface-border bg-white">
                    {it.image ? (/* eslint-disable-next-line @next/next/no-img-element */ <img src={mediaUrl('', it.image)} alt={it.name} className="h-full w-full object-contain" />) : null}
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2.5">
                {items.map((it) => (
                  <div key={it.pid} className="flex items-center gap-3">
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-surface-border bg-white">
                      {it.image ? (/* eslint-disable-next-line @next/next/no-img-element */ <img src={mediaUrl('', it.image)} alt={it.name} className="h-full w-full object-contain" />) : null}
                    </div>
                    <div className="min-w-0 flex-1 text-[12.5px]"><div className="line-clamp-1 text-ink">{it.name}</div><div className="text-ink-muted">Qty {it.qty}</div></div>
                    <div className="text-[13px] font-black tabular-nums text-ink">{inr((it.unit_paise * it.qty) / 100)}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
  );
  // Unavailable-items banner — shown at EVERY width (above both the stacked and the two-column trees),
  // because the inline pay card is hidden below sm, so a phone would otherwise see no detail at all.
  // Names each out-of-stock item (New App ReviewScreen parity) so the customer knows WHICH to remove,
  // with a link straight to the cart where removal happens. Checkout itself can't edit the basket.
  const unavailableBanner = summary && summary.unavailable.length > 0 ? (
    <div className="mb-3 overflow-hidden rounded-2xl border border-signal/40 bg-signal-soft/40" data-testid="checkout-unavailable">
      <div className="flex items-center gap-2 px-4 pt-3 text-[13px] font-semibold text-signal">
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></svg>
        {summary.unavailable.length === 1 ? 'One item is no longer available' : `${summary.unavailable.length} items are no longer available`}
      </div>
      <ul className="space-y-1.5 px-4 py-2.5">
        {summary.unavailable.map((u) => (
          <li key={u.pid} className="flex items-center gap-2.5" data-testid={`checkout-unavailable-${u.pid}`}>
            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-surface-border bg-white">
              {u.image ? (/* eslint-disable-next-line @next/next/no-img-element */ <img src={mediaUrl('', u.image)} alt={u.name} className="h-full w-full object-contain opacity-70" />) : null}
            </div>
            <div className="min-w-0 flex-1 text-[12.5px]">
              <div className="line-clamp-1 text-ink">{u.name || `Item #${u.pid}`}</div>
              <div className="text-[11.5px] text-ink-muted">Qty {u.qty} · {u.reason}</div>
            </div>
          </li>
        ))}
      </ul>
      <Link href="/cart" className="flex items-center justify-between border-t border-signal/20 px-4 py-2.5 text-[12.5px] font-semibold text-brand">
        Remove them in your cart to continue
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
      </Link>
    </div>
  ) : null;
  // Inline pay card — mobile (sm) through tablet (below xl) only; desktop uses the sticky summary.
  const inlinePayCard = (
          <div className="hidden rounded-2xl border border-surface-border bg-surface p-4 sm:block">
            {payExtras}
            {payReasons.length > 0 && (
              <ul className="mb-3 space-y-1">{payReasons.map((r) => <li key={r} className="text-[12px] text-signal">• {REASON[r] ?? r}</li>)}</ul>
            )}
            {placeErr && <p className="mb-3 text-[12px] text-danger">{placeErr}</p>}
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">{payLabel}</span>
              <span className="t-price text-ink">{inr(payOnline)}</span>
            </div>
            <button disabled={payDisabled} onClick={payAction} className="flex w-full items-center justify-center rounded-xl bg-brand py-3 text-sm font-semibold text-white active:scale-[0.98] disabled:opacity-40">
              {payPrimary}
            </button>
          </div>
  );

  // Desktop (xl+) order summary — the sticky right-hand column. An always-expanded price breakdown,
  // the wallet toggle, the secure note and the Place-order CTA. Every figure is the server's own;
  // this is presentation only. (New App mockup right column.)
  const desktopSummary = (
    <section className="rounded-2xl border border-surface-border bg-surface p-4">
      <h2 className="mb-3 text-sm font-semibold text-ink">Price details</h2>
      <dl className="space-y-2 text-[13px]">
        {t && (
          <>
            <PriceRow label={`Item subtotal (${items.length || cart?.count || 0} items)`} value={inr((t.subtotal_paise ?? 0) / 100)} />
            <PriceRow label="Taxable value" value={inr(Math.max(0, t.subtotal_paise - t.tax_paise) / 100)} muted />
            <PriceRow label={`GST${t.subtotal_paise - t.tax_paise > 0 ? ` (${Math.round((t.tax_paise / (t.subtotal_paise - t.tax_paise)) * 100)}%)` : ''}`} value={inr((t.tax_paise ?? 0) / 100)} muted />
            {t.discount_paise > 0 && <PriceRow label={summary?.coupon?.code ? `Coupon discount (${summary.coupon.code})` : 'Coupon discount'} value={`− ${inr(t.discount_paise / 100)}`} good />}
            <PriceRow label="Delivery charges" value={pricing.deliveryChargePaise === null ? '—' : pricing.deliveryChargePaise === 0 ? 'Free' : inr(pricing.deliveryChargePaise / 100)} muted />
            {pricing.showWalletApplied && w && <PriceRow label="Paid from wallet" value={`− ${inr(w.applied_paise / 100)}`} good />}
          </>
        )}
        {cart && cart.total_weight > 0 && <PriceRow label="Total weight" value={`${cart.total_weight.toFixed(2)} kg`} muted />}
      </dl>
      <div className="my-3 h-px bg-surface-border" />
      <div className="mb-3 flex items-center justify-between rounded-xl bg-brand/[0.06] px-3 py-3">
        <div>
          <div className="text-sm font-bold text-ink">{payLabel === 'Pay online' ? 'Pay online now' : 'Total amount'}</div>
          <div className="text-[11.5px] text-ink-muted">{!deliveryChosen ? 'Delivery charge is added once you choose a courier' : 'Confirmed by AKT before payment'}</div>
        </div>
        <div className="t-price text-ink">{inr(payOnline)}</div>
      </div>
      {payExtras}
      {payReasons.length > 0 && (
        <ul className="mb-3 space-y-1">{payReasons.map((r) => <li key={r} className="text-[12px] text-signal">• {REASON[r] ?? r}</li>)}</ul>
      )}
      {placeErr && <p className="mb-3 text-[12px] text-danger">{placeErr}</p>}
      <button disabled={payDisabled} onClick={payAction} className="flex w-full items-center justify-center rounded-xl bg-brand py-3 text-sm font-semibold text-white active:scale-[0.98] disabled:opacity-40">
        {payPrimary}
      </button>
    </section>
  );

  return (
    <div className="min-h-screen bg-surface-alt">
      {savingsPaise > 0 && (
        <div className="flex items-center justify-center gap-2 bg-success/10 px-4 py-2.5 text-[13px] font-semibold text-success" role="status">
          <TagIcon /> You’re saving {inr(Math.round(savingsPaise / 100))} on this order
        </div>
      )}

      <div className="mx-auto max-w-xl px-4 pb-36 pt-4 sm:pb-10 lg:max-w-7xl">
        {/* Back to the cart. Checkout is a focused funnel with the cart icon removed, so on tablet/desktop
            (≥sm) there was NO way back to add or edit items except the browser's Back button. Mobile (<sm)
            keeps the app-bar back arrow, so this link is ≥sm only and the approved mobile layout is untouched. */}
        <Link href="/cart" className="mb-3 hidden items-center gap-1.5 text-sm font-medium text-ink-soft transition hover:text-brand sm:inline-flex">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
          Back to cart
        </Link>
        {summary?.changed && (
          <div className="mb-3 rounded-xl border border-signal/30 bg-signal-soft/50 px-4 py-2.5 text-[12.5px] text-ink">Your cart changed — review the updated total before paying.</div>
        )}

        {unavailableBanner}

        {/* AKT-ONESCREEN (New App ReviewScreen "Previous payment is pending" note): a resumable
            same-basket order is resumed IN this screen — the note marks it and the pay button reads
            "Continue payment". Keyed on the same `resuming` signal as that label so the two never
            disagree. The sections below stay editable; changing the address/delivery re-prices and, if the
            amount moves, places a new order (the old one stays resumable) — never a stale-session charge. */}
        {resuming && (
          <div className="mb-3 rounded-xl border border-brand/25 bg-brand/[0.05] px-4 py-2.5 text-[12.5px] font-medium text-ink" role="status" data-testid="checkout-outstanding-note">
            Previous payment is pending — continue below to finish paying. Your items, wallet and total are kept; you can still update the address, delivery, GST or agent.
          </div>
        )}

        {/* Mobile & tablet (below lg): one stacked column, in the approved New-App order. Unchanged. */}
        <div className="space-y-3 lg:hidden">
          <GroupCard>{addressBlock}<GroupRule />{billingBlock}<GroupRule />{deliveryBlock}</GroupCard>
          <GroupCard>{gstBlock}<GroupRule />{agentBlock}</GroupCard>
          {couponsCard}
          {priceCard}
          {itemsCard}
          {inlinePayCard}
        </div>

        {/* Desktop (lg+): a two-column grid — sections on the left, a sticky order summary on the right
            — so a wide monitor no longer shows one narrow centred column. Concept 1, matched to /cart's
            lg breakpoint and 22rem rail so cart and checkout present the same layout at every width. */}
        <div className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6">
          <div className="min-w-0 space-y-4">
            <GroupCard>{addressBlock}</GroupCard>
            <GroupCard>{deliveryBlock}</GroupCard>
            <GroupCard>{gstBlock}</GroupCard>
            <GroupCard>{billingBlock}</GroupCard>
            <GroupCard>{agentBlock}</GroupCard>
            {couponsCard}
            {itemsCard}
          </div>
          <aside className="sticky top-24 space-y-3">
            {desktopSummary}
          </aside>
        </div>
      </div>

      {/* Mobile fixed pay bar — wallet toggle + secure note + CTA, in thumb reach. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-surface-border bg-surface/95 px-4 pb-[env(safe-area-inset-bottom)] pt-3 backdrop-blur sm:hidden">
        {payExtras}
        {/* AKT-CKDELIV parity: before a courier is chosen the New App shows no amount — a payable
            that excludes the delivery charge is not the real total — just the reason and a full-width
            "Select delivery option" button. Once a courier is chosen it becomes the amount + Pay row. */}
        {needsDelivery && !placeErr ? (
          <>
            <p className={`mb-2.5 text-[12px] ${courierNotice ? 'text-danger' : 'text-ink-muted'}`}>{courierNotice ?? 'Delivery charge is added once you choose a courier'}</p>
            <button type="button" onClick={payAction} disabled={payDisabled} className="flex h-12 w-full items-center justify-center rounded-xl bg-brand px-6 text-[15px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-40">
              {payPrimary}
            </button>
          </>
        ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-[11px] font-medium uppercase tracking-wide text-ink-muted">{payLabel}</div>
            <div className="t-price leading-tight text-ink">{inr(payOnline)}</div>
            {/* When an invalid coupon is what's blocking Pay, the REMOVE lives in the Coupons card far up
                the scroll — out of reach from this fixed bar. Surface the action here so the customer can
                clear it at the exact spot they're tapping, instead of a dead-end truncated hint. */}
            {summary?.coupon?.invalidated && !placeErr ? (
              <button type="button" onClick={() => void removeCode()} disabled={couponBusy} className="text-left text-[11px] font-semibold text-brand underline underline-offset-2 disabled:opacity-50">
                {couponBusy ? 'Removing…' : 'Remove coupon to continue'}
              </button>
            ) : (blockerNote || placeErr) ? (
              <div className="truncate text-[11px] text-ink-muted">{placeErr || blockerNote}</div>
            ) : null}
          </div>
          <button type="button" onClick={payAction} disabled={payDisabled} className="flex h-12 min-w-[9.5rem] items-center justify-center rounded-xl bg-brand px-6 text-[15px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-40">
            {payPrimary}
          </button>
        </div>
        )}
      </div>

      {/* Coupon picker + win — rendered once at the page root (the cards above appear in both the
          mobile and desktop trees, so the sheet/win must live outside them to avoid double-mounting). */}
      <CouponSheet
        open={couponSheetOpen}
        onClose={() => setCouponSheetOpen(false)}
        coupons={eligible}
        basis={couponBasis}
        applied={summary?.coupon?.code ? { code: summary.coupon.code, amount: (summary.coupon.discount_paise || 0) / 100 } : null}
        busy={couponBusy}
        onApply={async (code) => { setCouponBusy(true); try { return await applyCouponResult(code); } finally { setCouponBusy(false); } }}
        onRemove={() => void removeCode()}
      />
      {win && <CouponWin code={win.code} amount={win.amount} onDismiss={() => setWin(null)} />}
      {/* Delivery picker — one sheet, opened by the delivery row AND the "Select delivery option" pay
          button (both the mobile and desktop trees); rendered once here to avoid double-mounting. */}
      <DeliverySheet
        open={deliverySheetOpen}
        onClose={() => setDeliverySheetOpen(false)}
        options={deliveryOptions}
        selectedId={shippingMethod}
        onChoose={(id) => { setShippingMethod(id); setGoneCourier(null); }}
        notice={courierNotice}
        busy={repricing}
      />
      {/* Delivery + billing address picker — one sheet, opened by either block's "Change", rendered
          once at the root (the blocks appear in both the mobile and desktop trees). New App parity. */}
      <AddressSheet
        open={addressSheetMode !== null}
        mode={addressSheetMode ?? 'delivery'}
        onClose={() => setAddressSheetMode(null)}
        addresses={addresses}
        selectedId={addressSheetMode === 'billing' ? billingAddressId : addressId}
        defaultId={effDefaultId}
        deliveryAddressId={addressId}
        sameAsDelivery={billingSame}
        onChoose={(id) => { if (addressSheetMode === 'billing') setBillingAddressId(id); else setAddressId(id); }}
        onChooseSame={() => setBillingAddressId(null)}
        onAdded={(list) => setAddresses(list)}
      />
    </div>
  );
}

/* ----------------------------------------------------------------------- presentational parts */

/** A white card that groups several Blocks with hairline rules (New App Group). */
function GroupCard({ children }: { children: React.ReactNode }) {
  return <section className="overflow-hidden rounded-2xl border border-surface-border bg-surface">{children}</section>;
}
function GroupRule() { return <div className="mx-4 h-px bg-surface-border" />; }

/**
 * One row of a group: a title with either a right-aligned action (Change/Add) or a chevron toggle,
 * then its body. `attention` tints the title when the server is waiting on this answer.
 */
function Block({ title, children, actionLabel, onAction, open, onToggle, attention }: {
  title: string; children: React.ReactNode;
  actionLabel?: string; onAction?: () => void;
  open?: boolean; onToggle?: () => void; attention?: boolean;
}) {
  const header = (
    <div className="mb-2.5 flex items-center justify-between gap-2">
      <h2 className={`text-[13px] font-semibold ${attention ? 'text-brand' : 'text-ink'}`}>{title}</h2>
      {onToggle ? (
        <ChevronIcon className={open ? 'rotate-180 transition' : 'transition'} />
      ) : actionLabel && onAction ? (
        <button onClick={onAction} className="text-[12px] font-bold text-brand">{actionLabel}</button>
      ) : null}
    </div>
  );
  if (onToggle) {
    return (
      <div className="p-4">
        <button onClick={onToggle} className="flex w-full items-center justify-between gap-2" aria-expanded={open}>
          <h2 className={`text-[13px] font-semibold ${attention ? 'text-brand' : 'text-ink'}`}>{title}</h2>
          <ChevronIcon className={open ? 'rotate-180 transition' : 'transition'} />
        </button>
        <div className="mt-2.5">{children}</div>
      </div>
    );
  }
  return <div className="p-4">{header}{children}</div>;
}

function PriceRow({ label, value, muted, good }: { label: string; value: string; muted?: boolean; good?: boolean }) {
  return (<div className="flex items-center justify-between"><dt className={muted ? 'text-ink-muted' : 'text-ink-soft'}>{label}</dt><dd className={`tabular-nums ${good ? 'font-semibold text-success' : 'text-ink'}`}>{value}</dd></div>);
}

function Gate({ title, children }: { title: string; children: React.ReactNode }) {
  return (<div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center"><h1 className="text-lg font-semibold text-ink">{title}</h1>{children}</div>);
}

/* icons */
function TagIcon() { return (<svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20.59 13.41 11 3.83A2 2 0 0 0 9.59 3H4a1 1 0 0 0-1 1v5.59A2 2 0 0 0 3.83 11l9.58 9.59a2 2 0 0 0 2.83 0l4.35-4.35a2 2 0 0 0 0-2.83Z" /><circle cx="7.5" cy="7.5" r="1.3" fill="currentColor" stroke="none" /></svg>); }
function PinIcon() { return (<svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg>); }
function PhoneIcon() { return (<svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.4-1.2a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z" /></svg>); }
function WalletIcon() { return (<svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1" /><path d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2H5" /><circle cx="16.5" cy="13" r="1.2" fill="currentColor" stroke="none" /></svg>); }
function ShieldIcon() { return (<svg className="h-3.5 w-3.5 text-success" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></svg>); }
function CheckIcon() { return (<svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>); }
function ReceiptIcon() { return (<svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3v18l2-1.2L9 21l2-1.2L13 21l2-1.2L17 21l2-1.2V3l-2 1.2L15 3l-2 1.2L11 3 9 4.2 7 3 5 4.2Z" /><path d="M8 8h8M8 12h8" /></svg>); }
function PersonIcon() { return (<svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>); }
function CubeIcon() { return (<svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5M12 22V12" /></svg>); }
function ChevronIcon({ className = '' }: { className?: string }) { return (<svg className={`h-4 w-4 text-ink-muted ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>); }

function CheckoutSkeleton() {
  return (
    <div className="mx-auto max-w-xl px-4 pt-5">
      <Skeleton className="mb-4 h-6 w-28" />
      <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div>
    </div>
  );
}
