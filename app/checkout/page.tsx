'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { mediaUrl } from '@/lib/media';
import { Skeleton, TrustStrip, StickyBar } from '@/components/checkout/Primitives';
import { PurchaseTracker } from '@/components/PurchaseTracker';
import { track, type AnalyticsItem, type EcommerceExtras } from '@/lib/gtm';
import { itemFromCartLine, useTrackOnce } from '@/lib/analytics';
import type { Address } from '@/lib/addresses-api';
import type { CheckoutSummary } from '@/lib/cart-types';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const REASON: Record<string, string> = {
  address_required: 'Select a delivery address',
  not_serviceable: 'We don’t deliver to this pincode yet',
  mov_not_met: 'Cart is below the minimum order value',
  unavailable_items: 'Some items are no longer available — review your cart',
};

export default function CheckoutPage() {
  const { mode, ready, summary: cart } = useCart();
  const { openLogin } = useAuthModal();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState<number | null>(null);
  const [changingAddr, setChangingAddr] = useState(false);
  const [itemsOpen, setItemsOpen] = useState(false);
  const [needGst, setNeedGst] = useState(false);
  const [gstCompany, setGstCompany] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [useWallet, setUseWallet] = useState(false);
  const [summary, setSummary] = useState<CheckoutSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [placeErr, setPlaceErr] = useState('');
  const [placed, setPlaced] = useState<{ order_id: string; amount: number; items: AnalyticsItem[]; extras: EcommerceExtras } | null>(null);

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

  async function placeOrder() {
    if (!addressId || placing) return;
    setPlaceErr(''); setPlacing(true);
    const r = await fetch('/api/checkout/place', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idempotency_key: idemKey, address_id: addressId, shipping_method: summary?.shipping?.id ?? 'standard',
        cart_hash: cart?.cart_hash, use_wallet: useWallet,
        ...(needGst && gstNumber ? { gst_number: gstNumber, gst_company: gstCompany } : {}),
      }),
    });
    const j = await r.json();
    setPlacing(false);
    if (!r.ok || !j.ok) {
      if (j.code === 'cart_changed') { setPlaceErr('Your cart changed — totals refreshed. Please review.'); loadSummary(); }
      else setPlaceErr(j.message || 'Could not place the order.');
      return;
    }
    // Capture the item set + shipping/tax/coupon NOW (the cart clears after placing) — used by the
    // purchase event, which only fires once the backend confirms PAID. value = Σ item price×qty.
    setPlaced({
      order_id: j.data.order_id,
      amount: j.data.payable.amount_paise / 100,
      items: (summary?.items ?? []).map(itemFromCartLine),
      extras: {
        ...(summary?.totals ? { shipping: summary.totals.shipping_paise / 100, tax: summary.totals.tax_paise / 100 } : {}),
        ...(summary?.coupon?.code ? { coupon: summary.coupon.code } : {}),
      },
    });
  }

  if (placed) return <SuccessScreen orderId={placed.order_id} amount={placed.amount} items={placed.items} extras={placed.extras} />;
  if (ready && mode !== 'server') return <Gate title="Checkout"><p className="text-sm text-ink-muted">Sign in to continue to a secure checkout.</p><button onClick={openLogin} className="mt-6 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-white active:scale-[0.98]">Sign in</button></Gate>;
  if (ready && mode === 'server' && cart && cart.count === 0) return <Gate title="Checkout"><p className="text-sm text-ink-muted">Your cart is empty.</p><Link href="/categories" className="mt-6 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-white">Browse parts</Link></Gate>;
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
            {/* GST invoice — optional, tucked */}
            <div className="mt-3 border-t border-surface-border pt-3">
              <label className="flex items-center gap-2 text-[12.5px] text-ink-soft">
                <input type="checkbox" checked={needGst} onChange={(e) => setNeedGst(e.target.checked)} className="accent-brand" /> I need a GST invoice
              </label>
              {needGst && (
                <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  <input value={gstCompany} onChange={(e) => setGstCompany(e.target.value)} placeholder="Company name" className="rounded-xl border border-surface-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-brand" />
                  <input value={gstNumber} onChange={(e) => setGstNumber(e.target.value.toUpperCase())} placeholder="GSTIN (15 chars)" className="rounded-xl border border-surface-border bg-surface px-3 py-2.5 text-sm uppercase outline-none focus:border-brand" />
                  {gstNumber.length > 0 && summary && !summary.gst.valid && <p className="text-[12px] text-danger sm:col-span-2">Enter a valid 15-character GSTIN.</p>}
                </div>
              )}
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

function SuccessScreen({ orderId, amount, items, extras }: { orderId: string; amount: number; items: AnalyticsItem[]; extras: EcommerceExtras }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center">
      {/* GA4 purchase — fires only on backend-confirmed PAID, deduped by order id. Reserved/unpaid → nothing. */}
      <PurchaseTracker orderId={orderId} items={items} extras={extras} />
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-brand/[0.08] text-brand">
        <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l4 4L19 7" /></svg>
      </div>
      <h1 className="text-xl font-semibold text-ink">Order placed</h1>
      <p className="mt-1.5 text-sm text-ink-muted">Order <span className="font-semibold text-ink">{orderId}</span> · {inr(amount)}</p>
      <div className="mt-6 w-full rounded-2xl border border-surface-border bg-surface-alt p-4 text-left text-[13px] text-ink-soft">
        <p className="font-medium text-ink">What’s next</p>
        <p className="mt-1">You’ll get an order confirmation shortly. Online payment is being wired in the next release; your order is reserved.</p>
      </div>
      <div className="mt-6 flex w-full gap-2">
        <Link href="/account/orders" className="flex-1 rounded-xl border border-surface-border py-3 text-center text-sm font-semibold text-ink active:border-brand">Track order</Link>
        <Link href="/categories" className="flex-1 rounded-xl bg-brand py-3 text-center text-sm font-semibold text-white active:scale-[0.98]">Keep shopping</Link>
      </div>
    </div>
  );
}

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
