'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart, packOf, stepUp, stepDown } from '@/lib/cart';
import { cartMinimumLabel } from '@/lib/pack-label';
import { clearPaymentInFlight, paymentInFlightRecently } from '@/lib/checkout-resume-marker';
import { shouldForwardCartToCheckout } from '@/lib/summary-apply';
import { mediaUrl } from '@/lib/media';
import { RewardsTrack } from '@/components/cart/RewardsTrack';
import { CouponSheet } from '@/components/cart/CouponSheet';
import { CouponWin } from '@/components/cart/CouponWin';
import { Skeleton, StickyBar } from '@/components/checkout/Primitives';
import { track } from '@/lib/gtm';
import { itemFromCartItem, useTrackOnce } from '@/lib/analytics';
import { pickBestOffer, shouldShowRewardsTrack, type RewardOffer } from '@/lib/coupon-offer';
import type { EligibleCoupon } from '@/lib/cart-types';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Cart — mobile-first, single column, sticky checkout bar. Desktop gets a pinned summary. */
export default function CartPage() {
  const { items, subtotal, summary, ready, mode, syncing, setQty, remove, applyCoupon, removeCoupon, refresh } = useCart();
  const router = useRouter();
  // Eligible coupons for the rewards track's named offer (New App AKT-CARTREWARD). Loaded when signed
  // in and no coupon is applied; silent on failure — the track just shows the MOV marker then.
  const [eligible, setEligible] = useState<EligibleCoupon[]>([]);
  const [rewardBusy, setRewardBusy] = useState(false);
  const [couponSheetOpen, setCouponSheetOpen] = useState(false);
  const [win, setWin] = useState<{ code: string; amount: number } | null>(null);
  // The code the customer just applied — armed on a successful apply, disarmed when the server's
  // totals confirm it (then CouponWin fires). Never fires for a coupon already on the basket at load.
  const winArmed = useRef<string | null>(null);
  // AKT-UPIRETURN / AKT-UPIRETURN2 — return-from-payment recovery, and NOTHING ELSE. On return from the
  // Cashfree/UPI excursion a mobile browser may reload this tab, restore it from the back-forward cache,
  // or land the return here (/cart) instead of the checkout the customer left — and the in-page Back
  // guard is gone with the unmounted checkout page. Only THEN do we forward to the resumable checkout so
  // the order (with its wallet/coupon/courier) is never lost. TWO things must BOTH hold, so an ORDINARY
  // Cart tap is NEVER redirected (the reported regression: an unpaid order trapped the customer on
  // checkout and they could not open their cart at all):
  //   (a) a payment excursion was launched in THIS tab within the TTL — a sessionStorage marker
  //       (`paymentInFlightRecently`, set when the gateway opens) that SURVIVES a same-tab reload and a
  //       bfcache restore (sessionStorage is dropped only when the tab is closed/recreated, not on
  //       reload) and is consumed the moment the forward fires, so it forwards at most once per
  //       excursion; and
  //   (b) the server's /api/checkout/outstanding still reports a resumable, non-terminal order.
  // A deliberate Cart visit has no recent marker, so it shows the cart and never even probes the server.
  // The check runs on mount AND on `pageshow`(persisted) (the canonical bfcache-restore signal — a
  // mount-only effect does NOT re-run when Android Chrome restores /cart from cache) AND on
  // visibilitychange→visible. It only NAVIGATES (router.replace, so /cart is off the back stack) — it
  // creates no order and no payment attempt; checkout resumes the existing one via the restore path.
  const forwardingRef = useRef(false); // guards against overlapping checks / a double replace
  useEffect(() => {
    let alive = true;
    const check = async () => {
      if (forwardingRef.current) return; // a check is in flight or a forward is already under way
      // Gate on the per-tab marker FIRST: only a genuine return-from-payment may auto-forward. A
      // deliberate Cart visit (no recent marker) shows the cart — never bounce it to checkout.
      if (!paymentInFlightRecently()) {
        // AKT-CARTSYNC: an ordinary cart view. The CartProvider is initialised once at app load and is
        // NOT otherwise re-read on client-side navigation, so an out-of-band change to the server cart —
        // chiefly the backend (AKT-CARTCLR) clearing purchased rows after a PAID order, but also a change
        // made from the New App or another tab — leaves this page showing a STALE snapshot while
        // Checkout's fresh read correctly reports the true (often empty) cart. The reported symptom: Cart
        // lists a purchased item and "Proceed to checkout" lands on "Your cart is empty". Re-read the
        // AUTHORITATIVE server cart on every view so the two always agree. This adopts the server's own
        // state and never deletes locally, so items added AFTER a paid order (preserved by the backend's
        // created_on guard) still show. Idempotent GET; runs on mount, bfcache restore and tab return. It
        // never navigates — an ordinary cart visit is still never bounced to checkout.
        refresh();
        return;
      }
      forwardingRef.current = true;
      let hasResumableOrder = false;
      try {
        const r = await fetch('/api/checkout/outstanding', { cache: 'no-store' });
        if (r.ok) hasResumableOrder = !!(await r.json())?.data?.order_id;
      } catch { hasResumableOrder = false; }
      if (!alive) { forwardingRef.current = false; return; }
      if (shouldForwardCartToCheckout({ hasResumableOrder, returningFromPayment: true })) {
        clearPaymentInFlight(); // consume the marker — forward at most once per excursion
        router.replace('/checkout'); // navigating away — keep the latch set so no second replace fires
      } else {
        forwardingRef.current = false; // nothing to resume — allow a later bfcache/visibility re-check
        // AKT-CARTSYNC: returned from a payment excursion but there is NOTHING to resume — the common
        // cause is that the order is now PAID and the backend (AKT-CARTCLR) already cleared its purchased
        // rows. The CartProvider is initialised once at app load and is not otherwise re-read on
        // navigation, so this page would keep showing the STALE pre-payment snapshot while Checkout's
        // fresh read correctly reports empty (the reported P1 mismatch). Re-read the AUTHORITATIVE server
        // cart so the two agree. This adopts the server's own state — it never deletes locally — so items
        // added AFTER the paid order (which the backend's created_on guard preserves) are shown, and a
        // non-paid order's cart is untouched. Idempotent GET; the marker + forwardingRef keep it bounded.
        refresh();
      }
    };
    void check(); // mount (and a fresh reload, which fires pageshow with persisted=false → handled below)
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) void check(); }; // bfcache restore
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); }; // tab return
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [router, refresh]);
  const appliedCode = summary?.coupon?.code;
  // Load the coupon list whenever signed in (not only when nothing is applied) so the sheet's
  // Applied/Used tabs have data; re-fetch when the applied coupon changes so used/applied stay current.
  useEffect(() => {
    if (mode !== 'server') return;
    fetch('/api/coupons').then((r) => (r.ok ? r.json() : null)).then((j) => j?.ok && setEligible(j.data?.coupons ?? [])).catch(() => {});
  }, [mode, appliedCode]);
  // CouponWin — fire once the server's totals carry the coupon the customer just applied.
  const appliedDiscountPaise = summary?.coupon?.discount_paise ?? 0;
  useEffect(() => {
    if (winArmed.current && appliedCode && appliedCode.toUpperCase() === winArmed.current) {
      setWin({ code: appliedCode, amount: appliedDiscountPaise / 100 });
      winArmed.current = null;
    }
  }, [appliedCode, appliedDiscountPaise]);

  // GA4 view_cart — once per page view, when the cart is loaded and non-empty. value = Σ price×qty
  // (computed inside track.viewCart); the cart carries no shipping.
  useTrackOnce(ready && items.length > 0, () => {
    track.viewCart(items.map(itemFromCartItem));
  });

  // GA4 remove_from_cart — the full line is removed (quantity = its current qty).
  const removeItem = (it: { id: string; name: string; price: number; qty: number }) => {
    track.removeFromCart(itemFromCartItem(it));
    remove(it.id);
  };

  if (!ready) return <CartSkeleton />;

  if (items.length === 0) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center">
        <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-surface-alt text-ink-muted">
          <CartIcon />
        </div>
        <h1 className="text-lg font-semibold text-ink">Your cart is empty</h1>
        <p className="mt-1.5 text-sm text-ink-muted">Add the parts you need. Ships the same or next working day from Delhi.</p>
        <Link href="/categories" className="mt-6 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-white active:scale-[0.98]">
          Browse parts
        </Link>
      </div>
    );
  }

  // AKT-CARTOOS: the authoritative out-of-stock signal on the cart is the server's `summary.unavailable`
  // list. react-api's api-get-cart keeps every out-of-stock / limited-stock line in `out_of_stock_items`
  // and NEVER in `cart_items`, so `items[].inStock` is structurally always true and cannot gate checkout
  // on its own — the cart let the customer Proceed while the checkout screen (and submit) refused the
  // same basket, and on mobile (no quick-cart drawer) that was the first they heard of it. Count both the
  // (vestigial) in-list flag AND the server's unavailable lines, so the banner + the Proceed CTA block
  // exactly what checkout will. New App parity: out-of-stock is named AND blocking on the cart, on mobile
  // and desktop alike.
  const oosLines = items.filter((i) => i.inStock === false);
  const oosCount = oosLines.length + (summary?.unavailable?.length ?? 0);
  const hasOos = oosCount > 0;

  const t = summary?.totals;
  const grand = t ? t.grand_paise / 100 : subtotal;
  // Whole rupees, like the New App SavingsBanner — saving_price can carry paise, which on a headline
  // figure reads as a rounding artefact rather than a saving.
  const savings = t && t.savings_paise > 0 ? Math.round(t.savings_paise / 100) : 0;
  // Distinct lines vs total pieces, like the New App header ("6 items · 6 pieces").
  const itemCount = items.length;
  const pieceCount = items.reduce((n, i) => n + i.qty, 0);

  // The price-breakup rows, in ONE place (New App AKT-CARTBREAKUP): rendered in the always-visible
  // summary card AND in the mobile dock's expandable panel, so a long cart can read its totals without
  // scrolling — and the two copies read the same server `t`, so they can never disagree.
  const breakupRows = t ? (
    <>
      {/* Items = PRE-coupon gross round(taxable + gst) — never subtotal_paise (the post-coupon grand). */}
      <Row label={`Items (${pieceCount} piece${pieceCount !== 1 ? 's' : ''})`} value={inr(Math.round((t.taxable_paise + t.gst_paise) / 100))} strong />
      {t.taxable_paise > 0 && <Row label="Taxable value" value={inr(Math.round(t.taxable_paise / 100))} muted />}
      {t.gst_paise > 0 && <Row label="GST" value={inr(Math.round(t.gst_paise / 100))} muted />}
      {t.promo_paise > 0 && <Row label="Discount" value={`− ${inr(t.promo_paise / 100)}`} accent />}
      {t.coupon_paise > 0 && <Row label={summary?.coupon?.code ? `Coupon discount (${summary.coupon.code})` : 'Coupon discount'} value={`− ${inr(t.coupon_paise / 100)}`} accent />}
      <Row label="Delivery" value="Calculated at checkout" muted />
    </>
  ) : null;

  // RewardsTrack inputs (New App AKT-CARTREWARD). basis = pre-coupon goods (taxable + GST); mov and
  // the applied coupon are the server's own. Shown only in server mode and only when there is
  // something to progress toward — an applied coupon, a nameable offer, or an unmet minimum.
  const rewardBasis = t ? Math.round((t.taxable_paise + t.gst_paise) / 100) : 0;
  const movData = summary ? { value: summary.mov.required_paise / 100, met: summary.mov.met, shortfall: summary.mov.shortfall_paise / 100 } : null;
  const rewardOffer: RewardOffer | null = appliedCode ? null : pickBestOffer(eligible, rewardBasis);
  // Coupons the customer can still earn BEYOND the named offer — their real minimums, deduped and
  // ascending, for the track's "N more rewards at ₹X · ₹Y" footer (New App furtherRungs).
  const rewardFurther = (() => {
    const floor = rewardOffer?.minOrder ?? 0;
    const mins = eligible.filter((c) => !c.already_used && c.code !== rewardOffer?.code && c.min_order > floor).map((c) => c.min_order);
    return Array.from(new Set(mins)).sort((a, b) => a - b);
  })();
  const appliedReward = summary?.coupon?.code ? { code: summary.coupon.code, amount: (summary.coupon.discount_paise || 0) / 100 } : null;
  // The minimum-order progress shows for everyone, guests included: it reads the same server figure
  // (summary.mov) as the sticky "Add ₹X more" bar. Coupons stay sign-in only.
  const showRewards = shouldShowRewardsTrack({
    hasSummary: !!summary,
    signedIn: mode === 'server',
    movBelow: movData ? !movData.met : false,
    hasOffer: !!rewardOffer,
    hasApplied: !!appliedReward,
  });

  return (
    <div className="mx-auto max-w-5xl px-4 pb-36 pt-5 sm:pb-10 lg:max-w-7xl">
      {/* On mobile the global top bar already shows "Your cart" AND the "Continue shopping" shortcut
          (MobileTopBar, aligned on one row — New App CartScreen parity), so here we keep only the
          piece-count line. On desktop (no top bar) show the full header: title + Continue shopping. */}
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="hidden text-lg font-semibold text-ink sm:block">Your cart</h1>
          <p className="text-[12px] text-ink-muted sm:mt-0.5">{itemCount} item{itemCount !== 1 ? 's' : ''} · {pieceCount} piece{pieceCount !== 1 ? 's' : ''}</p>
        </div>
        <Link href="/" className="hidden shrink-0 text-[13px] font-semibold text-brand hover:text-brand-700 sm:inline-block">Continue shopping</Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        {/* items + coupon */}
        <div className="space-y-4">
          {/* New App parity (CartScreen header): the "confirmed at checkout" line is ONE plain row at
              the TOP — above the rewards track and the lines, no tinted box. The server stays the
              authority for price, stock and delivery at checkout. */}
          <div className="flex items-start gap-2 text-[12.5px] leading-snug text-ink-muted">
            <svg className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
            <span>Prices, stock and delivery are confirmed by AKT at checkout.</span>
          </div>

          {/* Progress to the order minimum and the nearest coupon — one track, like the New App. */}
          {showRewards && (
            <RewardsTrack
              basis={rewardBasis}
              mov={movData}
              offer={rewardOffer}
              applied={appliedReward}
              furtherRungs={rewardFurther}
              busy={rewardBusy}
              onApply={async (code) => { setRewardBusy(true); try { await applyCoupon(code); } finally { setRewardBusy(false); } }}
              onRemove={async () => { setRewardBusy(true); try { await removeCoupon(); } finally { setRewardBusy(false); } }}
              onViewAll={mode === 'server' ? () => setCouponSheetOpen(true) : undefined}
              onExplore={() => router.push('/categories')}
            />
          )}

          {hasOos ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-signal/40 bg-signal-soft/60 px-4 py-3" data-testid="cart-oos-banner">
              <svg className="mt-0.5 h-4 w-4 shrink-0 text-signal" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></svg>
              <div className="text-[12.5px] leading-snug text-ink">
                <span className="font-semibold text-signal">
                  {oosCount === 1 ? 'One item is out of stock' : `${oosCount} items are out of stock`}
                </span>
                <span className="text-ink-soft"> — remove {oosCount === 1 ? 'it' : 'them'} to continue to checkout.</span>
              </div>
            </div>
          ) : null}

          {summary?.notices?.length ? (
            <div className="rounded-xl border border-signal/30 bg-signal-soft/50 px-4 py-2.5 text-[12.5px] text-ink">
              Some quantities were adjusted to what’s in stock.
            </div>
          ) : null}

          <div className="overflow-hidden rounded-2xl border border-surface-border bg-surface">
            {items.map((it, i) => {
              const pack = packOf(it);
              const atMin = stepDown(it) === 0; // minus never removes the item here; Remove does
              const atMax = pack.max ? it.qty >= pack.max : false;
              const atStock = it.available != null ? it.qty >= it.available : false;
              const oos = it.inStock === false;
              return (
                <div key={it.id} className={`flex gap-3 p-3.5 ${i > 0 ? 'border-t border-surface-border' : ''} ${oos ? 'bg-signal-soft/25' : ''}`}>
                  <Link href={`/product/details/${it.slug}`} className="h-[68px] w-[68px] shrink-0 overflow-hidden rounded-xl border border-surface-border bg-white">
                    {it.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={mediaUrl('', it.image)} alt={it.name} className={`h-full w-full object-contain ${oos ? 'opacity-50' : ''}`} />
                    ) : null}
                  </Link>

                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/product/details/${it.slug}`} className="line-clamp-2 t-label text-ink">
                        {it.name}
                      </Link>
                      <button onClick={() => removeItem(it)} aria-label={`Remove ${it.name}`} className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted transition active:text-brand">
                        <Trash />
                      </button>
                    </div>

                    {/* Always-on availability pill, like the New App: green "In stock", amber "Only N
                        left", muted "Out of stock". The server stays the authority at checkout. */}
                    <div className="mt-1">
                      {oos ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-signal-soft px-2 py-0.5 text-[11px] font-semibold text-signal"><span className="h-1.5 w-1.5 rounded-full bg-signal" />Out of stock — remove to continue</span>
                      ) : it.lowStock && it.available != null ? (
                        <span className="inline-block rounded-md bg-signal-soft px-2 py-0.5 text-[11px] font-semibold text-signal">Only {it.available} left</span>
                      ) : (
                        <span className="inline-block rounded-md bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">In stock</span>
                      )}
                    </div>

                    {pack.min > 1 ? (
                      <p className="mt-1 text-[11.5px] text-ink-muted">{cartMinimumLabel(pack.min, it.jumpValue)}</p>
                    ) : null}

                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex h-11 items-center rounded-xl border border-surface-border">
                        <button onClick={() => setQty(it.id, stepDown(it))} disabled={atMin} aria-label="Decrease" className="flex h-full w-11 items-center justify-center text-lg text-ink-soft active:text-brand disabled:opacity-30">−</button>
                        <span className="w-8 text-center text-[14px] font-semibold tabular-nums">{it.qty}</span>
                        <button onClick={() => { const n = stepUp(it); if (n > it.qty) setQty(it.id, n); }} disabled={atMax || atStock} aria-label="Increase" className="flex h-full w-11 items-center justify-center text-lg text-ink-soft active:text-brand disabled:opacity-30">+</button>
                      </div>
                      <div className="t-price-sm text-ink">{inr(it.price * it.qty)}</div>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Unavailable items — the server keeps these in the cart but never charges them. The New
                App shows each one (name + reason) with its own remove control instead of a bare count,
                so the customer knows WHICH item to remove; the website now matches. */}
            {summary?.unavailable?.length ? (
              <div className="border-t border-surface-border" data-testid="cart-unavailable">
                <div className="px-3.5 pt-3 text-[12px] font-semibold text-signal">
                  {summary.unavailable.length === 1 ? 'One item is no longer available' : `${summary.unavailable.length} items are no longer available`}
                </div>
                {summary.unavailable.map((u) => (
                  <div key={u.pid} className="flex items-start gap-3 px-3.5 py-3" data-testid={`cart-unavailable-${u.pid}`}>
                    <div className="h-[56px] w-[56px] shrink-0 overflow-hidden rounded-xl border border-surface-border bg-white">
                      {u.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={mediaUrl('', u.image)} alt={u.name} className="h-full w-full object-contain opacity-60" />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 t-label text-ink-soft">{u.name || `Item #${u.pid}`}</div>
                      <span className="mt-1 inline-block rounded-md bg-surface-strong px-2 py-0.5 text-[11px] font-semibold text-ink-muted">{u.reason}</span>
                    </div>
                    <button onClick={() => removeItem({ id: String(u.pid), name: u.name, price: 0, qty: u.qty })} aria-label={`Remove ${u.name || 'item'}`} className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted transition active:text-brand">
                      <Trash />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        {/* summary (desktop pinned; mobile inline above the sticky bar) */}
        <aside className="h-fit space-y-3 lg:sticky lg:top-24">
          {/* Savings — a full-width green banner above the summary, like the New App. Server-derived
              (mrp − grand); renders nothing when there is nothing to celebrate. */}
          {savings > 0 && (
            <div className="flex items-center gap-2 rounded-xl bg-success/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-success">
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12.4 2.4a2 2 0 0 0-1.4-.6H4a2 2 0 0 0-2 2v7a2 2 0 0 0 .6 1.4l9 9a2 2 0 0 0 2.8 0l7-7a2 2 0 0 0 0-2.8l-9-9zM6.5 8A1.5 1.5 0 1 1 8 6.5 1.5 1.5 0 0 1 6.5 8z" /></svg>
              <span>You’re saving {inr(savings)} on this order</span>
            </div>
          )}

          <div className="rounded-2xl border border-surface-border bg-surface p-4">
            <h2 className="t-section text-ink">Order summary</h2>
            {/* While a quantity change is reconciling with the server, the per-line price updates
                optimistically but these server totals lag ~0.3s. Dim them (not the line) so a
                transiently-stale amount never reads as the final total (C1). Server stays authoritative. */}
            <dl className={`mt-3 space-y-2 text-[13px] transition-opacity ${syncing ? 'opacity-50' : ''}`} aria-busy={syncing || undefined}>
              {breakupRows ?? <Row label="Item total" value={inr(subtotal)} />}
            </dl>
            <div className={`mt-3 flex items-center justify-between border-t border-surface-border pt-3 transition-opacity ${syncing ? 'opacity-50' : ''}`} aria-busy={syncing || undefined}>
              <span className="t-body-strong text-ink">Total</span>
              <span className="t-price text-ink">{inr(grand)}</span>
            </div>
            {summary && summary.total_weight > 0 && (
              <p className="mt-2 text-[11.5px] text-ink-muted">Total weight {summary.total_weight.toFixed(3)} kg · prices include GST</p>
            )}
            {summary && summary.wallet_balance_paise > 0 && (
              <div className="mt-3 flex items-center gap-2.5 rounded-lg bg-success/10 px-3 py-2.5">
                <svg className="h-4 w-4 shrink-0 text-success" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2H3zM3 9v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4h-6a2 2 0 0 1 0-4h6" /></svg>
                <div className="leading-tight">
                  <div className="text-[12.5px] font-semibold text-success">{inr(summary.wallet_balance_paise / 100)} wallet balance</div>
                  <div className="text-[11px] text-ink-muted">Use it at checkout</div>
                </div>
              </div>
            )}
            {summary && !summary.mov.met && summary.mov.required_paise > 0 && (
              <p className="mt-3 text-[12px] text-signal">Add {inr(summary.mov.shortfall_paise / 100)} more to reach the minimum order.</p>
            )}

            {/* Desktop CTA (mobile uses the sticky bar) */}
            <Link
              href="/checkout"
              aria-disabled={hasOos || (summary ? !summary.mov.met : false)}
              className={`mt-4 hidden w-full items-center justify-center rounded-xl py-3 text-center text-sm font-semibold text-white sm:flex ${
                hasOos || (summary && !summary.mov.met) ? 'pointer-events-none bg-brand/40' : 'bg-brand'
              }`}
            >
              {hasOos ? `Remove out-of-stock item${oosCount === 1 ? '' : 's'}` : summary && !summary.mov.met ? `Add ${inr(summary.mov.shortfall_paise / 100)} more` : 'Proceed to checkout'}
            </Link>
            {mode === 'guest' && <p className="mt-2 hidden text-center text-[11px] text-ink-muted sm:block">You’ll sign in with OTP at checkout.</p>}
          </div>
        </aside>
      </div>

      {/* Mobile sticky checkout bar */}
      <StickyBar
        primaryLabel={hasOos ? `Remove out-of-stock item${oosCount === 1 ? '' : 's'}` : summary && !summary.mov.met ? `Add ${inr(summary.mov.shortfall_paise / 100)} more` : 'Proceed to checkout'}
        href="/checkout"
        disabled={hasOos || (summary ? !summary.mov.met : false) || syncing}
        amount={inr(grand)}
        amountLabel="To pay"
        note={savings > 0 ? `Saving ${inr(savings)}` : mode === 'guest' ? 'Sign in at checkout' : undefined}
        busy={syncing} /* dim the amount while totals reconcile (C1) */
        navOffset /* /cart shows the BottomNav — keep the checkout bar above it (F1) */
        breakup={breakupRows ? <dl className="space-y-2 text-[13px]">{breakupRows}</dl> : undefined}
      />
      {syncing && <span className="sr-only" aria-live="polite">Updating cart</span>}

      {/* The coupon picker — opened from the RewardsTrack "VIEW ALL". The New App cart has no
          dedicated coupon section; the offer lives in the track and everything else is in here. */}
      <CouponSheet
        open={couponSheetOpen}
        onClose={() => setCouponSheetOpen(false)}
        coupons={eligible}
        basis={rewardBasis}
        applied={appliedReward}
        busy={rewardBusy}
        onApply={async (code) => {
          setRewardBusy(true);
          try {
            const r = await applyCoupon(code);
            if (r.ok) winArmed.current = code.trim().toUpperCase();
            return { ok: r.ok, error: r.message };
          } finally { setRewardBusy(false); }
        }}
        onRemove={async () => { setRewardBusy(true); try { await removeCoupon(); } finally { setRewardBusy(false); } }}
      />
      {win && <CouponWin code={win.code} amount={win.amount} onDismiss={() => setWin(null)} />}
    </div>
  );
}

function Row({ label, value, muted, accent, strong }: { label: string; value: string; muted?: boolean; accent?: boolean; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <dt className={muted ? 'text-ink-muted' : 'text-ink-soft'}>{label}</dt>
      <dd className={`tabular-nums ${accent ? 'font-semibold text-brand' : strong ? 'font-semibold text-ink' : 'text-ink'}`}>{value}</dd>
    </div>
  );
}

function CartSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 pt-5 lg:max-w-7xl">
      <Skeleton className="mb-4 h-6 w-32" />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex gap-3 rounded-2xl border border-surface-border bg-surface p-3.5">
              <Skeleton className="h-[68px] w-[68px] rounded-xl" />
              <div className="flex-1 space-y-2 py-1">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/3" />
                <Skeleton className="h-11 w-32 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
        <Skeleton className="h-56 rounded-2xl" />
      </div>
    </div>
  );
}

function CartIcon() { return (<svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2 3h2.2l2.1 12.4a1.5 1.5 0 0 0 1.5 1.2h9a1.5 1.5 0 0 0 1.5-1.2L21 7H5.4" /></svg>); }
function Trash() { return (<svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" /></svg>); }
