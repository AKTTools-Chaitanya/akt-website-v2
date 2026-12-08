'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { checkoutGateView, shouldAutoOpenLogin } from '@/lib/checkout-gate';
import { mediaUrl } from '@/lib/media';
import { fetchSavedGst, submitSaveGst, makeGstSaveFlight } from '@/lib/gst-client';
import { gstinError, orgNameError, gstPairReady, gstinTail, sameGst, normaliseGstin, gstSaveMarker, shouldAttemptGstSave, type GstDetails } from '@/lib/gst-domain';
import { Skeleton, TrustStrip, StickyBar } from '@/components/checkout/Primitives';
import { track } from '@/lib/gtm';
import { itemFromCartLine, useTrackOnce } from '@/lib/analytics';
import { launchCashfreeCheckout } from '@/lib/cashfree-web';
import { pollOrderOutcome, fetchOrderOutcome, type OrderOutcome } from '@/lib/payment-flow';
import { PaymentBusyScreen, PaidScreen, ProcessingScreen, TerminalScreen, SessionMissingScreen, type PaymentCtx } from '@/components/checkout/PaymentResult';
import type { Address } from '@/lib/addresses-api';
import type { CheckoutSummary, PlaceResult } from '@/lib/cart-types';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const REASON: Record<string, string> = {
  address_required: 'Select a delivery address',
  not_serviceable: 'We don’t deliver to this pincode yet',
  mov_not_met: 'Cart is below the minimum order value',
  unavailable_items: 'Some items are no longer available — review your cart',
};

/** The payment leg's UI state after an order is placed. `outcome` is the backend-authoritative word. */
type PayState = { ctx: PaymentCtx; phase: 'launching' | 'verifying' | 'session_missing' | 'result'; outcome: OrderOutcome | null; confirmedPaid?: boolean; sessionId?: string };

export default function CheckoutPage() {
  const { mode, ready, summary: cart, refresh } = useCart();
  const { open: loginOpen, openLogin } = useAuthModal();
  const autoOpenedLoginRef = useRef(false);

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState<number | null>(null);
  const [changingAddr, setChangingAddr] = useState(false);
  const [itemsOpen, setItemsOpen] = useState(false);
  const [needGst, setNeedGst] = useState(false);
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
  const [summary, setSummary] = useState<CheckoutSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [placeErr, setPlaceErr] = useState('');
  const [pay, setPay] = useState<PayState | null>(null);
  const [rechecking, setRechecking] = useState(false);
  const aliveRef = useRef(true);
  const payAbortRef = useRef<AbortController | null>(null);
  const recheckBusyRef = useRef(false);
  const payRef = useRef<PayState | null>(null);
  payRef.current = pay;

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
      const r = await fetch('/api/addresses');
      if (r.ok) {
        const list: Address[] = (await r.json()).data?.addresses ?? [];
        setAddresses(list);
        const def = list.find((a) => a.is_default)?.id ?? list[0]?.id ?? null;
        setAddressId(def);
        if (!def) setChangingAddr(true);
      }
      setLoading(false);
    })();
  }, [ready, mode]);

  // Direct checkout: a signed-out customer who reaches checkout gets the sign-in modal straight away,
  // with no intermediate "Sign in" page. Opened once — a dismissal is respected (the quiet fallback
  // then offers Sign in again). On success the cart flips to server mode and this same route re-renders
  // into the real checkout, so the customer never leaves /checkout (no redirect) and the cart is kept.
  useEffect(() => {
    if (shouldAutoOpenLogin(ready, mode === 'server', autoOpenedLoginRef.current)) {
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
    if (!needGst || !savedGst || gstPrefilledRef.current) return;
    gstPrefilledRef.current = true;
    setGstCompany((c) => (c === '' ? savedGst.orgName : c));
    setGstNumber((g) => (g === '' ? savedGst.gstin : g));
  }, [needGst, savedGst]);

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
    if (!shouldAttemptGstSave({ signedIn: mode === 'server', needGst, remember: rememberGst, org, gstin, lastSavedMarker: lastSavedGstRef.current })) return;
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
  }, [mode, needGst, rememberGst, gstCompany, gstNumber]);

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
    if (!addressId) { setSummary(null); return; }
    const q = new URLSearchParams({ address_id: String(addressId) });
    if (cart?.cart_hash) q.set('cart_hash', cart.cart_hash);
    if (needGst && gstNumber) { q.set('gst_number', gstNumber); if (gstCompany) q.set('gst_company', gstCompany); }
    if (useWallet) q.set('use_wallet', '1');
    const r = await fetch(`/api/checkout/summary?${q.toString()}`);
    const j = await r.json();
    if (j.ok) setSummary(j.data);
  }, [addressId, needGst, gstNumber, gstCompany, useWallet, cart?.cart_hash]);
  useEffect(() => { loadSummary(); }, [loadSummary]);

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
  const runPayment = useCallback(async (ctx: PaymentCtx, sessionId: string) => {
    payAbortRef.current?.abort();
    const controller = new AbortController();
    payAbortRef.current = controller;
    // sessionId is kept in state (in-memory only, never persisted — F2) so the recovery screen can
    // RE-OPEN this exact session (= resume the SAME order) without re-placing or minting a second order.
    setPay({ ctx, phase: 'launching', outcome: null, sessionId });
    await launchCashfreeCheckout(sessionId); // robust: resolves on the sheet closing, never hangs
    if (!aliveRef.current || controller.signal.aborted) return;
    setPay({ ctx, phase: 'verifying', outcome: null, sessionId });
    const outcome = await pollOrderOutcome(ctx.orderId, { signal: controller.signal });
    if (!aliveRef.current || controller.signal.aborted) return;
    setPay({ ctx, phase: 'result', outcome, sessionId });
  }, []);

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

  /** One ownership-gated status read (used by the result screens and by focus/return). Backend-only. */
  const recheck = useCallback(async () => {
    const current = payRef.current;
    if (!current || recheckBusyRef.current) return;
    recheckBusyRef.current = true;
    setRechecking(true);
    const outcome = await fetchOrderOutcome(current.ctx.orderId);
    recheckBusyRef.current = false;
    if (!aliveRef.current) return;
    setRechecking(false);
    setPay((p) => (p ? { ...p, phase: 'result', outcome } : p));
  }, []);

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
      void recheck();
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener('focus', onVisible); document.removeEventListener('visibilitychange', onVisible); };
  }, [pay, recheck]);

  async function placeOrder() {
    if (!addressId || placing || pay) return;
    // Best-effort profile save on submit (G1-1): catches details populated without a trailing blur
    // (autofill, Enter). Fire-and-forget — never awaited — so a failed/slow save can't block or delay
    // the order, which always carries the GST entered for THIS order via the payload below. The
    // predicate inside guards needGst/toggle/validity/changed, and the single-flight dedups any
    // in-flight blur/toggle save.
    void trySaveGst();
    setPlaceErr(''); setPlacing(true);
    let j: { ok?: boolean; code?: string; message?: string; data?: PlaceResult };
    try {
      const r = await fetch('/api/checkout/place', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotency_key: idemKey, address_id: addressId, shipping_method: summary?.shipping?.id ?? 'standard',
          cart_hash: cart?.cart_hash, use_wallet: useWallet,
          ...(needGst && gstNumber ? { gst_number: gstNumber, gst_company: gstCompany } : {}),
        }),
      });
      j = await r.json();
      if (!r.ok || !j.ok || !j.data) {
        setPlacing(false);
        if (j?.code === 'cart_changed') { setPlaceErr('Your cart changed — totals refreshed. Please review.'); loadSummary(); }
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
    if (pay.phase === 'verifying') return <PaymentBusyScreen label="Confirming your payment…" />;
    if (pay.phase === 'session_missing') return <SessionMissingScreen ctx={pay.ctx} onRecheck={recheck} rechecking={rechecking} />;
    if (pay.outcome === 'PAID') return <PaidScreen ctx={pay.ctx} confirmedPaid={pay.confirmedPaid} />;
    if (pay.outcome === 'TERMINATED') return <TerminalScreen ctx={pay.ctx} expired={false} />;
    if (pay.outcome === 'EXPIRED') return <TerminalScreen ctx={pay.ctx} expired />;
    return <ProcessingScreen ctx={pay.ctx} onRecheck={recheck} rechecking={rechecking} onContinue={pay.sessionId ? continuePayment : undefined} />; // ACTIVE / UNKNOWN — resumable
  }
  const gate = checkoutGateView({ ready, isServer: mode === 'server', modalOpen: loginOpen, cartCount: cart?.count ?? null });
  // Signed out, modal open → a CALM, STATIC backdrop sits behind the sign-in sheet. (Previously this
  // was the animate-pulse CheckoutSkeleton, whose pulsing grey blocks showed through the dimmed sheet
  // backdrop and read as the page "fluctuating" during sign-in.) No skeleton, no animation — the sheet
  // is the only thing moving.
  if (gate === 'signin') return <Gate title="Checkout"><p className="text-sm text-ink-muted">Please sign in to continue — your cart is saved.</p></Gate>;
  // Signed out, modal dismissed → a quiet fallback that reopens sign-in; the cart is preserved.
  if (gate === 'signin-dismissed') return <Gate title="Checkout"><p className="text-sm text-ink-muted">Please sign in to continue — your cart is saved.</p><button onClick={openLogin} className="mt-6 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-white active:scale-[0.98]">Sign in</button><Link href="/cart" className="mt-3 text-[13px] font-semibold text-ink-muted hover:text-ink">Back to cart</Link></Gate>;
  if (gate === 'empty') return <Gate title="Checkout"><p className="text-sm text-ink-muted">Your cart is empty.</p><Link href="/categories" className="mt-6 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-white">Browse parts</Link></Gate>;
  if (loading) return <CheckoutSkeleton />;

  const t = summary?.totals;
  const grand = t ? t.grand_paise / 100 : cart?.totals.grand_paise ? cart.totals.grand_paise / 100 : 0;
  const selected = addresses.find((a) => a.id === addressId);
  const items = summary?.items ?? [];
  const w = summary?.wallet;

  return (
    <div className="mx-auto max-w-5xl px-4 pb-28 pt-5 sm:pb-10">
      <h1 className="mb-4 text-lg font-semibold text-ink">Checkout</h1>

      {summary?.changed && (
        <div className="mb-3 rounded-xl border border-signal/30 bg-signal-soft/50 px-4 py-2.5 text-[12.5px] text-ink">Your cart changed — review the updated total before paying.</div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_21rem]">
        <div className="space-y-4">
          {/* Deliver to — compact, with Change */}
          <Section title="Deliver to">
            {selected && !changingAddr ? (
              <div className="flex items-start justify-between gap-3">
                <div className="text-[13px] leading-relaxed">
                  <div className="font-semibold text-ink">{selected.name} {selected.is_default && <span className="ml-1 text-[11px] font-medium text-brand">Default</span>}</div>
                  <div className="text-ink-soft">{selected.address1}{selected.address2 ? `, ${selected.address2}` : ''}, {selected.city}, {selected.state} — {selected.pincode}</div>
                </div>
                <button onClick={() => setChangingAddr(true)} className="shrink-0 rounded-lg border border-surface-border px-3 py-1.5 text-[12px] font-semibold text-ink active:border-brand">Change</button>
              </div>
            ) : addresses.length === 0 ? (
              <Link href="/account/addresses" className="flex items-center gap-2 text-[13px] font-medium text-brand">+ Add a delivery address</Link>
            ) : (
              <div className="space-y-2">
                {addresses.map((a) => (
                  <label key={a.id} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${addressId === a.id ? 'border-brand bg-brand/[0.04]' : 'border-surface-border'}`}>
                    <input type="radio" name="addr" checked={addressId === a.id} onChange={() => { setAddressId(a.id); setChangingAddr(false); }} className="mt-1 accent-brand" />
                    <div className="text-[13px] leading-relaxed">
                      <div className="font-semibold text-ink">{a.name}{a.is_default && <span className="ml-1 text-[11px] text-brand">Default</span>}</div>
                      <div className="text-ink-soft">{a.address1}, {a.city}, {a.state} — {a.pincode}</div>
                    </div>
                  </label>
                ))}
                <Link href="/account/addresses" className="inline-block text-[12px] font-medium text-ink-muted underline active:text-brand">+ Add new address</Link>
              </div>
            )}
          </Section>

          {/* Order items — compact, expandable (trust) */}
          <Section title={`Items (${items.length || cart?.count || 0})`} action={items.length ? (<button onClick={() => setItemsOpen((v) => !v)} className="text-[12px] font-semibold text-brand">{itemsOpen ? 'Hide' : 'View'}</button>) : null}>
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
                    <div className="text-[13px] font-semibold tabular-nums text-ink">{inr((it.unit_paise * it.qty) / 100)}</div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Payment method */}
          <Section title="Payment">
            <div className="space-y-2">
              <label className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${!useWallet ? 'border-brand bg-brand/[0.04]' : 'border-surface-border'}`}>
                <input type="radio" checked={!useWallet} onChange={() => setUseWallet(false)} className="accent-brand" />
                <div className="flex-1"><div className="text-[13px] font-semibold text-ink">Pay online</div><div className="text-[11.5px] text-ink-muted">UPI · Cards · Netbanking · Wallets</div></div>
                <Secure />
              </label>
              {w && w.available_paise > 0 && (
                <label className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${useWallet ? 'border-brand bg-brand/[0.04]' : 'border-surface-border'}`}>
                  <input type="radio" checked={useWallet} onChange={() => setUseWallet(true)} className="accent-brand" />
                  <div className="flex-1">
                    <div className="text-[13px] font-semibold text-ink">Wallet balance</div>
                    <div className="text-[11.5px] text-ink-muted">{inr(w.available_paise / 100)} available{useWallet && w.applied_paise > 0 ? ` · ${w.online_paise > 0 ? `${inr(w.applied_paise / 100)} + ${inr(w.online_paise / 100)} online` : 'covers full order'}` : ''}</div>
                    {useWallet && w.applied_paise === 0 && !w.combined_enabled && <div className="text-[11.5px] text-signal">Usable only when it covers the full order</div>}
                  </div>
                </label>
              )}
            </div>
            {/* GST invoice — optional, tucked. Saved-profile prefill + "save for next time" (G1). */}
            <div className="mt-3 border-t border-surface-border pt-3">
              <label className="flex items-center gap-2 text-[12.5px] text-ink-soft">
                <input type="checkbox" checked={needGst} onChange={(e) => setNeedGst(e.target.checked)} className="accent-brand" /> I need a GST invoice
              </label>
              {needGst && (() => {
                const org = gstCompany.trim();
                const gstin = normaliseGstin(gstNumber);
                const oErr = orgNameError(gstCompany);
                const gErr = gstinError(gstNumber);
                const pairOk = gstPairReady(org, gstin);
                const savedMatch = pairOk && sameGst(savedGst, { orgName: org, gstin });
                return (
                  <div className="mt-2.5 space-y-2">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input value={gstCompany} onChange={(e) => setGstCompany(e.target.value)} onBlur={() => void trySaveGst()} placeholder="Company name" aria-label="GST company name" className="rounded-xl border border-surface-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-brand" />
                      <input value={gstNumber} onChange={(e) => setGstNumber(normaliseGstin(e.target.value))} onBlur={() => void trySaveGst()} placeholder="GSTIN (15 chars)" aria-label="GSTIN" maxLength={15} className="rounded-xl border border-surface-border bg-surface px-3 py-2.5 text-sm uppercase outline-none focus:border-brand" />
                    </div>
                    {(gErr || oErr) && <p className="text-[12px] text-danger">{gErr || oErr}</p>}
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
                            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
                            Saved for next time
                          </span>
                        ) : null}
                      </div>
                    )}
                    {savedGst && !savedMatch && pairOk && (
                      <p className="text-[11.5px] text-ink-muted">Using GSTIN ending {gstinTail(gstin)} for this order.</p>
                    )}
                  </div>
                );
              })()}
            </div>
          </Section>

          <TrustStrip />
        </div>

        {/* Bill (desktop pinned) */}
        <aside className="h-fit lg:sticky lg:top-24">
          <div className="rounded-2xl border border-surface-border bg-surface-alt p-4">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-ink-muted">Bill details</h2>
            <dl className="mt-3 space-y-2 text-[13px]">
              <Row label={`Item total (${items.length || cart?.count || 0})`} value={inr((t?.subtotal_paise ?? cart?.totals.goods_paise ?? 0) / 100)} />
              {t && t.discount_paise > 0 && <Row label="Discount" value={`− ${inr(t.discount_paise / 100)}`} accent />}
              <Row label="Delivery" value={t ? (t.shipping_paise === 0 ? 'Free' : inr(t.shipping_paise / 100)) : '—'} />
              <Row label="GST" value="Included" muted />
              {useWallet && w && w.applied_paise > 0 && <Row label="Wallet" value={`− ${inr(w.applied_paise / 100)}`} accent />}
            </dl>
            <div className="mt-3 flex items-center justify-between border-t border-surface-border pt-3">
              <span className="text-sm font-semibold text-ink">{useWallet && w && w.applied_paise > 0 && w.online_paise > 0 ? 'Pay online' : 'To pay'}</span>
              <span className="text-lg font-bold tabular-nums text-ink">{inr(useWallet && w && w.online_paise > 0 ? w.online_paise / 100 : grand)}</span>
            </div>
            {summary && !summary.ready && summary.reasons.length > 0 && (
              <ul className="mt-3 space-y-1">{summary.reasons.map((r) => <li key={r} className="text-[12px] text-signal">• {REASON[r] ?? r}</li>)}</ul>
            )}
            {placeErr && <p className="mt-3 text-[12px] text-danger">{placeErr}</p>}
            <button disabled={!summary?.ready || placing} onClick={placeOrder} className="mt-4 hidden w-full items-center justify-center rounded-xl bg-brand py-3 text-sm font-semibold text-white active:scale-[0.98] disabled:opacity-40 sm:flex">
              {placing ? 'Placing…' : 'Place order'}
            </button>
          </div>
        </aside>
      </div>

      <StickyBar primaryLabel={placing ? 'Placing…' : 'Place order'} onPrimary={placeOrder} disabled={!summary?.ready} loading={placing}
        amount={inr(useWallet && w && w.online_paise > 0 ? w.online_paise / 100 : grand)}
        amountLabel={useWallet && w && w.applied_paise > 0 && w.online_paise > 0 ? 'Pay online' : 'To pay'}
        note={summary && !summary.ready ? (REASON[summary.reasons[0]] ?? '') : placeErr || undefined} />
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-surface-border bg-surface p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-ink-muted">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
function Row({ label, value, muted, accent }: { label: string; value: string; muted?: boolean; accent?: boolean }) {
  return (<div className="flex items-center justify-between"><dt className={muted ? 'text-ink-muted' : 'text-ink-soft'}>{label}</dt><dd className={`tabular-nums ${accent ? 'font-semibold text-brand' : 'text-ink'}`}>{value}</dd></div>);
}
function Gate({ title, children }: { title: string; children: React.ReactNode }) {
  return (<div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center"><h1 className="text-lg font-semibold text-ink">{title}</h1>{children}</div>);
}
function Secure() { return (<svg className="h-4 w-4 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>); }

function CheckoutSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 pt-5">
      <Skeleton className="mb-4 h-6 w-28" />
      <div className="grid gap-5 lg:grid-cols-[1fr_21rem]">
        <div className="space-y-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div>
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </div>
  );
}
