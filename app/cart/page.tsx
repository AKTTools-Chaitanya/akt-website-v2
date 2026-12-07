'use client';

import Link from 'next/link';
import { useCart } from '@/lib/cart';
import { mediaUrl } from '@/lib/media';
import { CouponBox } from '@/components/CouponBox';
import { Skeleton, TrustStrip, StickyBar } from '@/components/checkout/Primitives';
import { track } from '@/lib/gtm';
import { itemFromCartItem, useTrackOnce } from '@/lib/analytics';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Cart — mobile-first, single column, sticky checkout bar. Desktop gets a pinned summary. */
export default function CartPage() {
  const { items, subtotal, summary, ready, mode, syncing, setQty, remove } = useCart();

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
        <p className="mt-1.5 text-sm text-ink-muted">Add the parts you need — dispatched same day from Delhi.</p>
        <Link href="/categories" className="mt-6 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-white active:scale-[0.98]">
          Browse parts
        </Link>
      </div>
    );
  }

  const t = summary?.totals;
  const grand = t ? t.grand_paise / 100 : subtotal;
  const savings = t && t.savings_paise > 0 ? t.savings_paise / 100 : 0;

  return (
    <div className="mx-auto max-w-5xl px-4 pb-36 pt-5 sm:pb-10">
      <div className="mb-4 flex items-baseline gap-2">
        <h1 className="text-lg font-semibold text-ink">Cart</h1>
        <span className="text-sm text-ink-muted">· {summary?.count ?? items.length} item{(summary?.count ?? items.length) > 1 ? 's' : ''}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_21rem]">
        {/* items + coupon */}
        <div className="space-y-4">
          {summary?.notices?.length ? (
            <div className="rounded-xl border border-signal/30 bg-signal-soft/50 px-4 py-2.5 text-[12.5px] text-ink">
              Some quantities were adjusted to what’s in stock.
            </div>
          ) : null}

          <div className="overflow-hidden rounded-2xl border border-surface-border bg-surface">
            {items.map((it, i) => {
              const atMax = it.maxOrder ? it.qty >= it.maxOrder : false;
              const atStock = it.available != null ? it.qty >= it.available : false;
              return (
                <div key={it.id} className={`flex gap-3 p-3.5 ${i > 0 ? 'border-t border-surface-border' : ''}`}>
                  <Link href={`/product/details/${it.slug}`} className="h-[68px] w-[68px] shrink-0 overflow-hidden rounded-xl border border-surface-border bg-white">
                    {it.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={mediaUrl('', it.image)} alt={it.name} className="h-full w-full object-contain" />
                    ) : null}
                  </Link>

                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/product/details/${it.slug}`} className="line-clamp-2 text-[13.5px] font-medium leading-snug text-ink">
                        {it.name}
                      </Link>
                      <button onClick={() => removeItem(it)} aria-label={`Remove ${it.name}`} className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted transition active:text-brand">
                        <Trash />
                      </button>
                    </div>

                    <div className="mt-0.5 flex items-center gap-2 text-[12px] text-ink-muted">
                      <span className="tabular-nums">{inr(it.price)}</span>
                      {it.lowStock && it.available != null && (
                        <span className="rounded bg-signal-soft px-1.5 py-0.5 text-[11px] font-semibold text-signal">Only {it.available} left</span>
                      )}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex h-11 items-center rounded-xl border border-surface-border">
                        <button onClick={() => setQty(it.id, it.qty - 1)} aria-label="Decrease" className="flex h-full w-11 items-center justify-center text-lg text-ink-soft active:text-brand">−</button>
                        <span className="w-8 text-center text-[14px] font-semibold tabular-nums">{it.qty}</span>
                        <button onClick={() => setQty(it.id, it.qty + 1)} disabled={atMax || atStock} aria-label="Increase" className="flex h-full w-11 items-center justify-center text-lg text-ink-soft active:text-brand disabled:opacity-30">+</button>
                      </div>
                      <div className="text-[15px] font-semibold tabular-nums text-ink">{inr(it.price * it.qty)}</div>
                    </div>
                  </div>
                </div>
              );
            })}

            {summary?.unavailable?.length ? (
              <div className="border-t border-surface-border px-3.5 py-3 text-[12.5px] text-signal">
                {summary.unavailable.length} item(s) are no longer available and were removed from your total.
              </div>
            ) : null}
          </div>

          <CouponBox />
          <TrustStrip />
        </div>

        {/* summary (desktop pinned; mobile inline above the sticky bar) */}
        <aside className="h-fit lg:sticky lg:top-24">
          <div className="rounded-2xl border border-surface-border bg-surface-alt p-4">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-ink-muted">Bill details</h2>
            {/* While a quantity change is reconciling with the server, the per-line price updates
                optimistically but these server totals lag ~0.3s. Dim them (not the line) so a
                transiently-stale amount never reads as the final total (C1). Server stays authoritative. */}
            <dl className={`mt-3 space-y-2 text-[13px] transition-opacity ${syncing ? 'opacity-50' : ''}`} aria-busy={syncing || undefined}>
              {t ? (
                <>
                  <Row label="Item total" value={inr(t.subtotal_paise / 100)} />
                  {t.promo_paise + t.coupon_paise > 0 && <Row label="Discount" value={`− ${inr((t.promo_paise + t.coupon_paise) / 100)}`} accent />}
                  <Row label="GST" value="Included" muted />
                </>
              ) : (
                <Row label="Item total" value={inr(subtotal)} />
              )}
            </dl>
            <div className={`mt-3 flex items-center justify-between border-t border-surface-border pt-3 transition-opacity ${syncing ? 'opacity-50' : ''}`} aria-busy={syncing || undefined}>
              <span className="text-sm font-semibold text-ink">To pay</span>
              <span className="text-lg font-bold tabular-nums text-ink">{inr(grand)}</span>
            </div>
            {savings > 0 && (
              <div className="mt-3 rounded-lg bg-brand/[0.06] px-3 py-2 text-center text-[12.5px] font-semibold text-brand">
                You’re saving {inr(savings)} on this order
              </div>
            )}
            {mode === 'server' && summary && !summary.mov.met && summary.mov.required_paise > 0 && (
              <p className="mt-3 text-[12px] text-signal">Add {inr(summary.mov.shortfall_paise / 100)} more to reach the minimum order.</p>
            )}

            {/* Desktop CTA (mobile uses the sticky bar) */}
            <Link
              href="/checkout"
              aria-disabled={summary ? !summary.mov.met : false}
              className={`mt-4 hidden w-full items-center justify-center rounded-xl py-3 text-center text-sm font-semibold text-white sm:flex ${
                summary && !summary.mov.met ? 'pointer-events-none bg-brand/40' : 'bg-brand'
              }`}
            >
              Proceed to checkout
            </Link>
            {mode === 'guest' && <p className="mt-2 hidden text-center text-[11px] text-ink-muted sm:block">You’ll sign in with OTP at checkout.</p>}
          </div>
        </aside>
      </div>

      {/* Mobile sticky checkout bar */}
      <StickyBar
        primaryLabel="Checkout"
        href="/checkout"
        disabled={(summary ? !summary.mov.met : false) || syncing}
        amount={inr(grand)}
        amountLabel="To pay"
        note={savings > 0 ? `Saving ${inr(savings)}` : mode === 'guest' ? 'Sign in at checkout' : undefined}
        busy={syncing} /* dim the amount while totals reconcile (C1) */
        navOffset /* /cart shows the BottomNav — keep the checkout bar above it (F1) */
      />
      {syncing && <span className="sr-only" aria-live="polite">Updating cart</span>}
    </div>
  );
}

function Row({ label, value, muted, accent }: { label: string; value: string; muted?: boolean; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <dt className={muted ? 'text-ink-muted' : 'text-ink-soft'}>{label}</dt>
      <dd className={`tabular-nums ${accent ? 'font-semibold text-brand' : 'text-ink'}`}>{value}</dd>
    </div>
  );
}

function CartSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 pt-5">
      <Skeleton className="mb-4 h-6 w-32" />
      <div className="grid gap-6 lg:grid-cols-[1fr_21rem]">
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
