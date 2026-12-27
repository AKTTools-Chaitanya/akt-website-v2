'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useCart, packOf, stepUp, stepDown } from '@/lib/cart';
import { cartMinimumLabel } from '@/lib/pack-label';
import { mediaUrl } from '@/lib/media';
import { track } from '@/lib/gtm';
import { itemFromCartItem } from '@/lib/analytics';
import { Sheet } from '@/components/ui/Sheet';
import { pickBestOffer, type RewardOffer } from '@/lib/coupon-offer';
import type { EligibleCoupon } from '@/lib/cart-types';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Slide-over mini-cart. Opens from the header cart button; server-synced when logged in. */
export function CartDrawer() {
  const { items, count, subtotal, summary, drawerOpen, closeDrawer, setQty, remove, syncing, mode } = useCart();

  // Eligible coupons, so the drawer can name the nearest reward right here (not only on the cart page).
  // Loaded once the drawer is opened while signed in; silent on failure — the bar then shows the MOV
  // progress alone. The server still owns every coupon; this is display only (the drawer has no Apply).
  const [eligible, setEligible] = useState<EligibleCoupon[]>([]);
  const couponsLoadedRef = useRef(false);
  useEffect(() => {
    if (!drawerOpen || mode !== 'server' || couponsLoadedRef.current) return;
    couponsLoadedRef.current = true;
    fetch('/api/coupons').then((r) => (r.ok ? r.json() : null)).then((j) => j?.ok && setEligible(j.data?.coupons ?? [])).catch(() => {});
  }, [drawerOpen, mode]);

  // GA4 view_cart — once per drawer open, once items are present. Resets on close. A ref latch (not a
  // was-open flag) avoids the race where the drawer opens a render BEFORE the optimistic add lands.
  const firedForOpen = useRef(false);
  useEffect(() => {
    if (!drawerOpen) { firedForOpen.current = false; return; }
    if (!firedForOpen.current && items.length > 0) {
      firedForOpen.current = true;
      track.viewCart(items.map(itemFromCartItem)); // value = Σ price×qty (computed in track.viewCart)
    }
  }, [drawerOpen, items, subtotal, summary]);

  const removeItem = (it: { id: string; name: string; price: number; qty: number }) => {
    track.removeFromCart(itemFromCartItem(it));
    remove(it.id);
  };

  // Reward progress shown in the drawer (New App parity): the pre-coupon goods basis, the applied
  // coupon if any, the nearest eligible offer, and the MOV. All server-derived — the drawer only
  // DISPLAYS how far the basket is from the minimum order and the next coupon; applying still happens
  // on the cart page, so the browser never sends or computes money here.
  const couponBasis = summary ? Math.round((summary.totals.taxable_paise + summary.totals.gst_paise) / 100) : subtotal;
  const appliedCoupon = summary?.coupon?.code ? { code: summary.coupon.code, amount: (summary.coupon.discount_paise || 0) / 100 } : null;
  const nearestOffer = !appliedCoupon && mode === 'server' ? pickBestOffer(eligible, couponBasis) : null;
  const movInfo = summary ? { required: summary.mov.required_paise / 100, met: summary.mov.met, shortfall: summary.mov.shortfall_paise / 100 } : null;

  return (
    <Sheet open={drawerOpen} onClose={closeDrawer} variant="drawer" labelledBy="cart-title">
      <header className="flex items-center justify-between border-b border-ink/10 px-5 py-4">
        <h2 id="cart-title" className="text-base font-semibold text-ink">
          Your cart {count > 0 && <span className="text-ink-muted">({count})</span>}
        </h2>
        <button onClick={closeDrawer} aria-label="Close cart" className="rounded p-1 text-ink-muted hover:text-ink">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>

      {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="text-sm text-ink-muted">Your cart is empty.</p>
            <Link href="/categories" onClick={closeDrawer} className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
              Browse parts
            </Link>
          </div>
        ) : (
          <>
            <div className="flex-1 divide-y divide-ink/10 overflow-y-auto px-5">
              {items.map((it) => {
                const pack = packOf(it);
                const atMin = stepDown(it) === 0; // minus never removes the item here; Remove does
                const atMax = pack.max ? it.qty >= pack.max : false;
                const atStock = it.available != null ? it.qty >= it.available : false;
                const oos = it.inStock === false;
                return (
                  <div key={it.id} className={`flex gap-3 py-4 ${oos ? 'rounded-lg bg-signal-soft/25 px-2' : ''}`}>
                    <Link href={`/product/details/${it.slug}`} onClick={closeDrawer} className="h-16 w-16 shrink-0 overflow-hidden rounded-md border border-ink/10 bg-white">
                      {it.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={mediaUrl('', it.image)} alt={it.name} className={`h-full w-full object-contain ${oos ? 'opacity-50' : ''}`} />
                      ) : null}
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link href={`/product/details/${it.slug}`} onClick={closeDrawer} className="line-clamp-2 text-[13px] font-medium text-ink hover:text-brand">
                        {it.name}
                      </Link>
                      {pack.min > 1 ? (
                        <p className="mt-0.5 text-[11px] text-ink-muted">{cartMinimumLabel(pack.min, it.jumpValue)}</p>
                      ) : null}
                      {oos ? (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-signal"><span className="h-1.5 w-1.5 rounded-full bg-signal" />Out of stock — remove to continue</p>
                      ) : it.lowStock && it.available != null && (
                        <p className="mt-0.5 text-[11px] font-semibold text-signal">Only {it.available} left</p>
                      )}
                      <div className="mt-2 flex items-center justify-between">
                        <div className="inline-flex h-8 items-center rounded-lg border border-ink/15">
                          <button onClick={() => setQty(it.id, stepDown(it))} disabled={atMin} aria-label="Decrease" className="flex h-full w-8 items-center justify-center text-ink-muted hover:text-ink disabled:opacity-30">−</button>
                          <span className="w-8 text-center text-[13px] font-semibold tabular-nums">{it.qty}</span>
                          <button onClick={() => { const n = stepUp(it); if (n > it.qty) setQty(it.id, n); }} disabled={atMax || atStock} aria-label="Increase" className="flex h-full w-8 items-center justify-center text-ink-muted hover:text-ink disabled:opacity-30">+</button>
                        </div>
                        <div className="text-right">
                          <div className="text-[13px] font-semibold tabular-nums text-ink">{inr(it.price * it.qty)}</div>
                          <button onClick={() => removeItem(it)} className="text-[11px] text-ink-muted underline hover:text-brand">Remove</button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Unavailable items — named (not a bare count) so the customer can see and remove the
                  exact item, matching the New App + the full cart page. */}
              {summary?.unavailable?.length ? (
                <div className="py-4" data-testid="drawer-unavailable">
                  <p className="mb-1 text-[12px] font-semibold text-signal">
                    {summary.unavailable.length === 1 ? 'One item is no longer available' : `${summary.unavailable.length} items are no longer available`}
                  </p>
                  {summary.unavailable.map((u) => (
                    <div key={u.pid} className="flex items-center gap-3 py-2" data-testid={`drawer-unavailable-${u.pid}`}>
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md border border-ink/10 bg-white">
                        {u.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={mediaUrl('', u.image)} alt={u.name} className="h-full w-full object-contain opacity-60" />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="line-clamp-1 text-[12.5px] font-medium text-ink-soft">{u.name || `Item #${u.pid}`}</div>
                        <div className="text-[11px] text-ink-muted">{u.reason}</div>
                      </div>
                      <button onClick={() => removeItem({ id: String(u.pid), name: u.name, price: 0, qty: u.qty })} className="shrink-0 text-[11px] text-ink-muted underline hover:text-brand">Remove</button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <footer className="border-t border-ink/10 px-5 py-4">
              {summary && summary.totals.savings_paise > 0 && (
                <div className="mb-2.5 rounded-lg bg-brand/[0.06] px-3 py-1.5 text-center text-[12px] font-semibold text-brand">
                  You’re saving {inr(summary.totals.savings_paise / 100)}
                </div>
              )}

              {/* Reward progress — how far the basket is from the minimum order and the nearest coupon,
                  so the customer sees it in the quick cart without opening the full cart page. */}
              <RewardMini basis={couponBasis} applied={appliedCoupon} offer={nearestOffer} mov={movInfo} />

              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="text-ink-muted">Subtotal{summary ? ' (incl. GST)' : ''}</span>
                <span className="font-semibold tabular-nums text-ink">{inr(subtotal)}</span>
              </div>

              {/* The quick cart leads to the full cart page, where coupons are applied and checkout
                  begins (Concept 1: the cart page is the hub; the drawer is a peek, not a pay surface). */}
              <Link href="/cart" onClick={closeDrawer} className="flex w-full items-center justify-center rounded-lg bg-brand py-3 text-center text-sm font-semibold text-white hover:bg-brand-700">
                View cart
              </Link>
              {syncing && <p className="mt-2 text-center text-[11px] text-ink-muted">Updating…</p>}
            </footer>
          </>
        )}
    </Sheet>
  );
}

/**
 * The quick-cart reward bar — one progress track toward the nearest meaningful milestone, with a
 * headline that names it: the applied coupon's saving, the nearest eligible coupon (how much more to
 * unlock it), or the minimum order when there is no coupon to chase. A second line surfaces the order
 * minimum when a coupon is closer but the minimum is still the harder, unmet gate. Every figure is the
 * server's own; this is display only (the drawer applies nothing). New App AKT-CARTREWARD, compacted.
 */
function RewardMini({ basis, applied, offer, mov }: {
  basis: number;
  applied: { code: string; amount: number } | null;
  offer: RewardOffer | null;
  mov: { required: number; met: boolean; shortfall: number } | null;
}) {
  const met = mov ? mov.met : true;
  // The reward label as a noun ("₹100 off" / "10% off"), so it reads cleanly after "unlock" and
  // "away from" — the server's own discount/percent, never recomputed here.
  const save = offer ? (offer.percent != null ? `${offer.percent}% off` : `${inr(offer.discount)} off`) : '';
  let fill = 0;
  let headline: ReactNode = null;
  let sub: string | null = null;
  let done = false; // a reward has been reached → green; otherwise brand (still progressing)

  if (applied) {
    // A coupon is already on the basket — celebrate it; the bar is complete.
    fill = 100; done = true;
    headline = <>You saved <b className="font-bold">{inr(applied.amount)}</b> with {applied.code}</>;
  } else if (!met && mov) {
    // Below the order minimum: that is the first gate (checkout is blocked under it), so it leads the
    // bar, and the nearest coupon is named as the next reward beyond it.
    fill = mov.required > 0 ? Math.min(100, Math.round((basis / mov.required) * 100)) : 0;
    headline = <>Add <b className="font-bold">{inr(mov.shortfall)}</b> to reach the minimum order</>;
    if (offer) sub = offer.shortfall > 0 ? `${inr(offer.shortfall)} away from ${save} with ${offer.code}` : `${save} ready with ${offer.code}`;
  } else if (offer) {
    // Minimum met — progress toward the nearest eligible coupon.
    const target = offer.minOrder > 0 ? offer.minOrder : basis;
    fill = target > 0 ? Math.min(100, Math.round((basis / target) * 100)) : 100;
    if (offer.shortfall > 0) {
      headline = <>Add <b className="font-bold">{inr(offer.shortfall)}</b> to unlock {save} with {offer.code}</>;
    } else {
      done = true;
      headline = <>{save} unlocked with {offer.code}</>;
      sub = 'Apply it in your cart';
    }
  } else {
    return null; // minimum met, no coupon to chase — keep the drawer quiet
  }

  return (
    <div className="mb-3 rounded-xl border border-surface-border bg-surface-alt px-3 py-2.5">
      <div className="mb-1.5 flex items-start gap-1.5 text-[12px] font-medium text-ink">
        <svg className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${done ? 'text-success' : 'text-brand'}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20.59 13.41 11 3.83A2 2 0 0 0 9.59 3H4a1 1 0 0 0-1 1v5.59A2 2 0 0 0 3.83 11l9.58 9.59a2 2 0 0 0 2.83 0l4.35-4.35a2 2 0 0 0 0-2.83Z" /><circle cx="7.5" cy="7.5" r="1" fill="currentColor" stroke="none" /></svg>
        <span>{headline}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-strong" role="progressbar" aria-valuenow={fill} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full transition-all ${done ? 'bg-success' : 'bg-brand'}`} style={{ width: `${fill}%` }} />
      </div>
      {sub && <p className="mt-1 text-[11px] text-ink-muted">{sub}</p>}
    </div>
  );
}
