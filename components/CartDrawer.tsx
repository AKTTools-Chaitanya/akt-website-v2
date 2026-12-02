'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/cart';
import { mediaUrl } from '@/lib/media';
import { track } from '@/lib/gtm';
import { itemFromCartItem } from '@/lib/analytics';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Slide-over mini-cart. Opens from the header cart button; server-synced when logged in. */
export function CartDrawer() {
  const { items, count, subtotal, summary, drawerOpen, closeDrawer, setQty, remove, syncing } = useCart();

  // Close on Escape.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDrawer();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, closeDrawer]);

  // GA4 view_cart — once per drawer open, once items are present. Resets on close. A ref latch (not a
  // was-open flag) avoids the race where the drawer opens a render BEFORE the optimistic add lands.
  const firedForOpen = useRef(false);
  useEffect(() => {
    if (!drawerOpen) { firedForOpen.current = false; return; }
    if (!firedForOpen.current && items.length > 0) {
      firedForOpen.current = true;
      const value = summary?.totals ? summary.totals.grand_paise / 100 : subtotal;
      track.viewCart(items.map(itemFromCartItem), value);
    }
  }, [drawerOpen, items, subtotal, summary]);

  const removeItem = (it: { id: string; name: string; price: number; qty: number }) => {
    track.removeFromCart(itemFromCartItem(it));
    remove(it.id);
  };

  return (
    <div
      className={`fixed inset-0 z-50 ${drawerOpen ? '' : 'pointer-events-none'}`}
      aria-hidden={!drawerOpen}
    >
      {/* overlay */}
      <div
        onClick={closeDrawer}
        className={`absolute inset-0 bg-ink/40 transition-opacity duration-200 ${drawerOpen ? 'opacity-100' : 'opacity-0'}`}
      />
      {/* panel */}
      <aside
        role="dialog"
        aria-label="Cart"
        className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-surface shadow-xl transition-transform duration-200 ${
          drawerOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <header className="flex items-center justify-between border-b border-ink/10 px-5 py-4">
          <h2 className="text-base font-semibold text-ink">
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
                const atMax = it.maxOrder ? it.qty >= it.maxOrder : false;
                const atStock = it.available != null ? it.qty >= it.available : false;
                return (
                  <div key={it.id} className="flex gap-3 py-4">
                    <Link href={`/product/details/${it.slug}`} onClick={closeDrawer} className="h-16 w-16 shrink-0 overflow-hidden rounded-md border border-ink/10 bg-white">
                      {it.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={mediaUrl('', it.image)} alt={it.name} className="h-full w-full object-contain" />
                      ) : null}
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link href={`/product/details/${it.slug}`} onClick={closeDrawer} className="line-clamp-2 text-[13px] font-medium text-ink hover:text-brand">
                        {it.name}
                      </Link>
                      {it.lowStock && it.available != null && (
                        <p className="mt-0.5 text-[11px] font-semibold text-signal">Only {it.available} left</p>
                      )}
                      <div className="mt-2 flex items-center justify-between">
                        <div className="inline-flex h-8 items-center rounded-lg border border-ink/15">
                          <button onClick={() => setQty(it.id, it.qty - 1)} aria-label="Decrease" className="flex h-full w-8 items-center justify-center text-ink-muted hover:text-ink">−</button>
                          <span className="w-8 text-center text-[13px] font-semibold tabular-nums">{it.qty}</span>
                          <button onClick={() => setQty(it.id, it.qty + 1)} disabled={atMax || atStock} aria-label="Increase" className="flex h-full w-8 items-center justify-center text-ink-muted hover:text-ink disabled:opacity-30">+</button>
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

              {summary?.unavailable?.length ? (
                <div className="py-4 text-[12px] text-signal">
                  {summary.unavailable.length} item(s) are no longer available and were not included.
                </div>
              ) : null}
            </div>

            <footer className="border-t border-ink/10 px-5 py-4">
              {summary && summary.totals.savings_paise > 0 && (
                <div className="mb-2 rounded-lg bg-brand/[0.06] px-3 py-1.5 text-center text-[12px] font-semibold text-brand">
                  You’re saving {inr(summary.totals.savings_paise / 100)}
                </div>
              )}
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="text-ink-muted">Subtotal{summary ? ' (incl. GST)' : ''}</span>
                <span className="font-semibold tabular-nums text-ink">{inr(subtotal)}</span>
              </div>
              {summary && !summary.mov.met && summary.mov.required_paise > 0 && (
                <p className="mb-3 text-[12px] text-signal">
                  Add {inr(summary.mov.shortfall_paise / 100)} more to reach the minimum order.
                </p>
              )}
              <div className="flex gap-2">
                <Link href="/cart" onClick={closeDrawer} className="flex-1 rounded-lg border border-ink/20 py-2.5 text-center text-sm font-semibold text-ink hover:border-ink">
                  View cart
                </Link>
                <Link
                  href="/checkout"
                  onClick={closeDrawer}
                  aria-disabled={summary ? !summary.mov.met : false}
                  className={`flex-1 rounded-lg py-2.5 text-center text-sm font-semibold text-white ${
                    summary && !summary.mov.met ? 'pointer-events-none bg-brand/40' : 'bg-brand hover:bg-brand-700'
                  }`}
                >
                  Checkout
                </Link>
              </div>
              {syncing && <p className="mt-2 text-center text-[11px] text-ink-muted">Updating…</p>}
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}
