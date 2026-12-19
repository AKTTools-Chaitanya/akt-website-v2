'use client';

/**
 * CouponSheet — the New App coupon picker (src/features/checkout/CouponSheet), as a web bottom sheet.
 *
 * It PRESENTS; it does not decide. Every apply still goes through the host's `onApply`, which posts to
 * the same `api-apply-coupon` the manual box always used, and the server remains the only thing that
 * says yes. Nothing here validates a coupon, computes a discount, or changes how one is reserved or
 * consumed. The list is already filtered to coupons valid today (api-coupon-codes minus expiry); this
 * file only sorts into tabs and greys what the server would refuse, with the shortfall as a hint.
 *
 * Replaces the cart's always-visible CouponBox and the checkout's inline coupon panel: in the New App
 * the cart has NO dedicated coupon section — the offer lives in the RewardsTrack, and "View all" opens
 * THIS sheet. Shared by cart and checkout so the two can never drift.
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import type { EligibleCoupon } from '@/lib/cart-types';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const GENERIC_FAILURE = 'That coupon could not be applied.';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2026-10-31` → `31 Oct 2026`; null for anything not a well-formed Y-m-d (so a blank omits the line). */
export function formatValidTill(ymd: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd ?? '').trim());
  if (!m) return null;
  const [, y, mo, d] = m;
  const month = MONTHS[Number(mo) - 1];
  if (!month || Number(d) < 1 || Number(d) > 31) return null;
  return `${Number(d)} ${month} ${y}`;
}

type Tab = 'all' | 'available' | 'applied' | 'used';

/** What a fixed coupon saves (the backend has no percent column, but honour one if it ever appears). */
function discountOf(c: EligibleCoupon, basis: number): number {
  return c.type === 'percent'
    ? Math.round(Math.min(c.max ?? Infinity, (Math.max(basis, c.min_order) * c.value) / 100))
    : c.value;
}

export function CouponSheet({
  open, onClose, coupons, basis, applied, busy = false, loading = false, onApply, onRemove,
}: {
  open: boolean;
  onClose: () => void;
  coupons: EligibleCoupon[];
  /** pre-coupon goods basis (taxable + GST) — what the backend tests min_order against */
  basis: number;
  applied: { code: string; amount: number } | null;
  busy?: boolean;
  loading?: boolean;
  onApply: (code: string) => Promise<{ ok: boolean; error?: string }>;
  onRemove: () => void;
}) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('all');
  const [busyCode, setBusyCode] = useState<string | null>(null);
  // Synchronous double-tap guard: two presses in one tick both read pre-render state as idle.
  const inFlight = useRef(false);
  const writing = busyCode !== null || busy;

  const isApplied = useCallback((m: EligibleCoupon) => applied?.code === m.code, [applied]);
  const isSpent = useCallback((m: EligibleCoupon) => m.already_used === true, []);
  const shortfallOf = useCallback((m: EligibleCoupon) => Math.max(0, m.min_order - basis), [basis]);

  const counts = useMemo(() => {
    const used = coupons.filter(isSpent).length;
    return {
      all: coupons.length - used,
      available: coupons.filter((m) => !isApplied(m) && !isSpent(m) && shortfallOf(m) === 0).length,
      applied: coupons.filter(isApplied).length,
      used,
    };
  }, [coupons, isApplied, isSpent, shortfallOf]);

  const shown = useMemo(() => {
    if (tab === 'applied') return coupons.filter(isApplied);
    if (tab === 'used') return coupons.filter(isSpent);
    if (tab === 'available') return coupons.filter((m) => !isApplied(m) && !isSpent(m) && shortfallOf(m) === 0);
    // "All": applied first, then usable, then needs-a-bigger-basket. Spent coupons have their own tab.
    return coupons.filter((m) => !isSpent(m)).sort((a, b) => {
      const rank = (m: EligibleCoupon) => (isApplied(m) ? 0 : shortfallOf(m) === 0 ? 1 : 2);
      return rank(a) - rank(b);
    });
  }, [coupons, tab, isApplied, isSpent, shortfallOf]);

  const tryCode = useCallback(async (v: string) => {
    const t = v.trim().toUpperCase();
    if (t.length === 0 || inFlight.current || writing) return;
    inFlight.current = true;
    setBusyCode(t);
    setError(null);
    try {
      const r = await onApply(t);
      if (r.ok) { setCode(''); return; }
      setError(r.error ?? GENERIC_FAILURE);
    } finally {
      inFlight.current = false;
      setBusyCode(null);
    }
  }, [onApply, writing]);

  const manualDisabled = code.trim().length < 3 || writing;

  const TABS: { key: Tab; label: string; n: number }[] = [
    { key: 'all', label: 'All', n: counts.all },
    { key: 'available', label: 'Available', n: counts.available },
    { key: 'applied', label: 'Applied', n: counts.applied },
    { key: 'used', label: 'Used', n: counts.used },
  ];

  return (
    <Sheet open={open} onClose={onClose} labelledBy="coupon-sheet-title" panelClassName="flex max-h-[88dvh] flex-col">
      {/* grabber + header */}
      <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-surface-strong" aria-hidden />
      <div className="flex items-center gap-3 px-4 pb-3 pt-3">
        <h2 id="coupon-sheet-title" className="flex-1 text-[15px] font-semibold text-ink">Coupons</h2>
        <button
          onClick={onClose}
          aria-label="Close coupons"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-alt text-ink-muted"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
      </div>

      {/* Manual entry — first and always available, including when the list is empty (most likely
          the moment a customer has a code in hand). */}
      <div className="flex gap-2 px-4">
        <input
          value={code}
          onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !manualDisabled) void tryCode(code); }}
          placeholder="Enter a coupon code"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          disabled={writing}
          aria-label="Coupon code"
          className={`h-12 flex-1 rounded-xl border px-3 text-[14px] tracking-wide text-ink outline-none transition placeholder:text-ink-muted ${error ? 'border-danger focus:border-danger focus:ring-2 focus:ring-danger/15' : 'border-surface-border focus:border-ink focus:ring-2 focus:ring-ink/10'}`}
        />
        <button
          onClick={() => void tryCode(code)}
          disabled={manualDisabled}
          className={`min-w-[84px] rounded-xl px-4 text-[14px] font-semibold ${manualDisabled ? 'bg-surface-strong text-ink-muted' : 'bg-brand text-white'}`}
        >
          {busyCode !== null && busyCode === code.trim().toUpperCase() ? 'Applying…' : 'Apply'}
        </button>
      </div>

      {error ? (
        <div className="flex items-start gap-2 px-4 pt-2" role="alert">
          <svg className="mt-0.5 h-4 w-4 shrink-0 text-danger" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></svg>
          <p className="flex-1 text-[12.5px] text-danger">{error}</p>
        </div>
      ) : null}

      {/* Applied banner — only ever shown once the host's totals carry the coupon (the server
          confirming it, not this sheet assuming it). */}
      {applied ? (
        <div className="mx-4 mt-3 flex items-center gap-2 rounded-xl bg-success/[0.08] p-3">
          <svg className="h-[18px] w-[18px] shrink-0 text-success" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 14-4-4 1.4-1.4L11 13.2l4.6-4.6L17 10z" /></svg>
          <p className="flex-1 text-[12.5px] font-medium text-success">
            {applied.code} applied{applied.amount > 0 ? ` · you saved ${inr(applied.amount)} on this order` : ''}
          </p>
          <button onClick={onRemove} disabled={writing} className="shrink-0 text-[12px] font-bold text-brand disabled:opacity-50">REMOVE</button>
        </div>
      ) : null}

      {/* tabs */}
      {coupons.length > 0 ? (
        <div className="flex gap-2 overflow-x-auto px-4 pt-3" role="tablist" aria-label="Coupon filters">
          {TABS.map((t) => {
            const on = tab === t.key;
            return (
              <button
                key={t.key}
                role="tab"
                aria-selected={on}
                onClick={() => setTab(t.key)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-bold ${on ? 'border-brand bg-brand text-white' : 'border-surface-border bg-surface text-ink-soft'}`}
              >
                {t.label} ({t.n})
              </button>
            );
          })}
        </div>
      ) : null}

      {/* list */}
      <div className="flex-1 space-y-2 overflow-y-auto p-4">
        {loading && coupons.length === 0 ? (
          <p className="text-[12.5px] text-ink-muted">Loading offers…</p>
        ) : null}

        {!loading && coupons.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <svg className="h-7 w-7 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M20 12 12 4H4v8l8 8 8-8z" /><circle cx="7.5" cy="7.5" r="1.3" /></svg>
            <p className="text-[12.5px] text-ink-muted">No coupons available right now.</p>
          </div>
        ) : null}

        {coupons.length > 0 && shown.length === 0 ? (
          <p className="py-6 text-center text-[12.5px] text-ink-muted">
            {tab === 'applied' ? 'No coupon applied yet.' : tab === 'used' ? 'No used coupons.' : 'No coupon can be used on this order yet.'}
          </p>
        ) : null}

        {shown.map((m) => {
          const on = isApplied(m);
          const spent = isSpent(m);
          const short = shortfallOf(m);
          const eligible = short === 0 && !spent;
          const isBusy = busyCode === m.code;
          const till = formatValidTill(m.valid_till);
          return (
            <div key={m.code} className={`overflow-hidden rounded-xl border ${on ? 'border-success bg-success/[0.06]' : 'border-surface-border bg-surface'}`}>
              <div className="flex items-center gap-3 p-3">
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${on ? 'bg-surface text-success' : 'bg-brand/10 text-brand'}`}>
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M20 12 12 4H4v8l8 8 8-8z" /><circle cx="7.5" cy="7.5" r="1.3" /></svg>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-semibold tracking-wide text-ink">{m.code}</span>
                    {on ? <span className="rounded bg-success px-1.5 py-0.5 text-[10px] font-bold text-white">Applied</span> : null}
                  </div>
                  <div className="text-[12px] font-semibold text-ink-soft">{inr(discountOf(m, basis))} off</div>
                  {m.min_order > 0 ? <div className="text-[11.5px] text-ink-muted">Min order {inr(m.min_order)}</div> : null}
                  {till ? (
                    <div className="flex items-center gap-1 text-[11.5px] text-ink-muted">
                      <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M3 10h18M8 2v4M16 2v4" /></svg>
                      Valid till {till}
                    </div>
                  ) : null}
                </div>
                {on ? (
                  <svg className="h-6 w-6 shrink-0 text-success" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 14-4-4 1.4-1.4L11 13.2l4.6-4.6L17 10z" /></svg>
                ) : (
                  <button
                    onClick={() => void tryCode(m.code)}
                    disabled={writing || !eligible}
                    aria-label={eligible ? `Apply ${m.code}` : spent ? `${m.code} already used` : `${m.code} needs ${inr(short)} more`}
                    className={`min-w-[80px] shrink-0 rounded-full border px-3 py-2 text-[13px] font-semibold ${
                      !eligible ? 'border-surface-strong bg-surface-strong text-ink-muted' : 'border-brand/40 bg-brand/[0.08] text-brand'
                    } ${writing && !isBusy ? 'opacity-50' : ''}`}
                  >
                    {isBusy ? 'Applying…' : spent ? 'Used' : 'Apply'}
                  </button>
                )}
              </div>
              {!on && !eligible ? (
                <div className="flex items-center gap-2 bg-surface-alt px-3 py-2 text-[11.5px] text-ink-soft">
                  {spent ? (
                    <span>You have already used this coupon</span>
                  ) : (
                    <span>Add {inr(short)} more to use this coupon</span>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}

        {coupons.length > 0 ? (
          <div className="mt-1 flex items-start gap-2 rounded-xl bg-surface-alt p-3">
            <svg className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12c.6.6 1 1.2 1 2h6c0-.8.4-1.4 1-2a7 7 0 0 0-4-12z" /></svg>
            <div>
              <p className="text-[12px] font-semibold text-ink">No applicable coupons are hidden from you</p>
              <p className="mt-0.5 text-[11.5px] text-ink-muted">Expired coupons aren’t shown, so everything here is still valid today. Coupons you’ve already used are under Used.</p>
            </div>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
