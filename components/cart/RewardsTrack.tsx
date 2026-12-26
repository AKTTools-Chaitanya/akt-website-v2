'use client';

/**
 * RewardsTrack — the cart's one progress track, carrying BOTH thresholds (New App AKT-CARTREWARD).
 *
 * The cart has two numbers a basket must clear and they are not the same: the order minimum
 * (₹699, the server's MOV) and whichever coupon the customer is nearest to unlocking. The coupon
 * can unlock first, so a customer may be coupon-eligible while still unable to order at all. Drawn
 * as ONE track with two markers, the screen says that once: "Add ₹X more to place your order" leads
 * while the order itself is blocked, and the reward is the second line; once the minimum is met the
 * reward becomes the headline.
 *
 * Nothing here decides anything. The server rules on Apply and owns every rupee — `met`/`shortfall`
 * are the server's own (summary.mov), and the coupon shortfall is a DISPLAY hint, never permission.
 */

import type { RewardOffer } from '@/lib/coupon-offer';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

type Props = {
  /** pre-coupon goods basis (taxable + GST) — what min_order is tested against */
  basis: number;
  /** the order minimum, from the server */
  mov: { value: number; met: boolean; shortfall: number } | null;
  /** the coupon worth naming, or null */
  offer: RewardOffer | null;
  /** set once the server confirms a coupon on this basket */
  applied: { code: string; amount: number } | null;
  /** minimums of the coupons BEYOND the named offer, ascending — a footer count, never an invented
   *  ladder (New App furtherRungs). Already filtered of used coupons and the named offer by the host. */
  furtherRungs?: number[];
  busy?: boolean;
  onApply: (code: string) => void;
  onRemove: () => void;
  /** opens the coupon list; omitted for a guest, who must sign in before using a coupon */
  onViewAll?: () => void;
  onExplore: () => void;
};

const pct = (value: number, scale: number) => (scale <= 0 ? 0 : Math.max(0, Math.min(100, (value / scale) * 100)));

export function RewardsTrack({ basis, mov, offer, applied, furtherRungs, busy = false, onApply, onRemove, onViewAll, onExplore }: Props) {
  /* ---- applied state ---- */
  if (applied) {
    return (
      <div className="rounded-2xl border border-success/40 bg-success/[0.06] p-4" data-testid="cart-rewards-applied">
        <div className="flex items-start gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success/15 text-success"><Check /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-success">{applied.code} applied</div>
            <div className="mt-0.5 text-[12px] text-ink-muted">You saved {inr(applied.amount)} on this order</div>
          </div>
          <button onClick={onRemove} disabled={busy} className="shrink-0 text-[12px] font-bold text-brand disabled:opacity-50">REMOVE</button>
        </div>
      </div>
    );
  }

  const movBlocking = !!mov && !mov.met;
  const unlocked = offer ? offer.shortfall <= 0 : false;
  // Nothing to draw when the basket clears the minimum and there is no offer in sight.
  if (!offer && !movBlocking) return null;

  const movValue = mov?.value ?? 0;
  const scale = Math.max(offer ? offer.minOrder : 0, movValue, 1);
  const fill = pct(basis, scale);

  const markers = [
    ...(offer ? [{ at: offer.minOrder, top: inr(offer.minOrder), bottom: `${inr(offer.discount)} off`, reward: true, done: unlocked }] : []),
    ...(movValue > 0 ? [{ at: movValue, top: inr(movValue), bottom: 'minimum order', reward: false, done: mov?.met ?? false }] : []),
  ].sort((a, b) => a.at - b.at);
  const allCleared = markers.every((m) => m.done);

  // "you're here" rides the fill end; dropped when it would sit on top of a marker label, because an
  // overlapping hint is worse than a missing one (the footer still shows the cart total). The gap is
  // measured between where the labels are DRAWN (both are pulled in from the track's ends), and 28%
  // keeps "you're here" and "minimum order" apart on the narrowest phone (a ~254px track at 320px).
  const markerLeft = (at: number) => Math.max(10, Math.min(90, pct(at, scale)));
  const hereLeft = Math.max(6, Math.min(94, fill));
  const hereClear = markers.every((m) => Math.abs(markerLeft(m.at) - hereLeft) > 28);

  return (
    <div className={`rounded-2xl border bg-surface p-4 ${unlocked ? 'border-success/50' : 'border-surface-border'}`} data-testid="cart-rewards-track">
      <div className="flex items-center justify-between">
        {unlocked ? (
          <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-success">UNLOCKED</span>
        ) : (
          <span className="text-[11px] font-bold tracking-wide text-ink-muted">YOUR PROGRESS</span>
        )}
        {onViewAll && <button onClick={onViewAll} className="flex items-center gap-1 text-[11px] font-bold text-brand">VIEW ALL <Chevron /></button>}
      </div>

      {/* The blocker leads; the reward is the second line until the minimum is met. */}
      <p className="mt-2 text-[14px] font-semibold text-ink" data-testid="cart-rewards-headline">
        {movBlocking ? (
          <>Add <span className="text-brand">{inr(mov!.shortfall)}</span> more to place your order</>
        ) : !offer ? null : unlocked ? (
          <><span className="text-success">{inr(offer.discount)} off</span> is yours — {offer.code}</>
        ) : (
          <>Add <span className="text-success">{inr(offer.shortfall)}</span> more to unlock {inr(offer.discount)} off</>
        )}
      </p>
      {movBlocking && offer && (
        <p className="mt-0.5 text-[12px] text-ink-muted">
          {unlocked ? <>{inr(offer.discount)} off is already unlocked — <span className="font-semibold text-success">{offer.code}</span></>
            : <>then <span className="font-semibold text-success">{inr(offer.shortfall)}</span> more unlocks {inr(offer.discount)} off</>}
        </p>
      )}

      {!allCleared && (
        <>
          <div className="relative mt-4 h-1.5 rounded-full bg-surface-strong">
            <div className={`h-full rounded-full ${movBlocking ? 'bg-brand' : 'bg-success'}`} style={{ width: `${fill}%` }} />
            {markers.map((m) => (
              <span
                key={m.at}
                data-testid={`cart-rewards-marker-${m.at}`}
                className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${m.done ? 'border-success bg-success' : 'border-surface-strong bg-surface'}`}
                style={{ left: `${pct(m.at, scale)}%` }}
              />
            ))}
          </div>
          <div className="relative mt-1.5 h-9 text-[11px]">
            {hereClear && (
              <div className="absolute flex -translate-x-1/2 flex-col items-center" style={{ left: `${hereLeft}%` }} data-testid="cart-rewards-here">
                <span className="font-bold text-ink">{inr(basis)}</span>
                <span className="text-ink-muted">you’re here</span>
              </div>
            )}
            {markers.map((m) => (
              <div key={m.at} className="absolute flex w-20 -translate-x-1/2 flex-col items-center text-center" style={{ left: `${markerLeft(m.at)}%` }}>
                <span className={`font-bold ${m.reward && m.done ? 'text-success' : 'text-ink'}`}>{m.top}</span>
                <span className={m.reward ? 'text-success' : 'text-ink-muted'}>{m.bottom}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="mt-3 flex items-center gap-3 border-t border-surface-border pt-3">
        {(() => {
          // The real min_order values of coupons this customer has not spent, beyond the named offer —
          // counted from the same list the sheet shows. With none, fall back to the basket figure
          // rather than implying a ladder that does not exist (New App).
          const further = (furtherRungs ?? []).filter((v) => v > (offer ? offer.minOrder : 0)).sort((a, b) => a - b);
          return (
            <span className="flex-1 text-[12px] text-ink-muted" data-testid="cart-rewards-total">
              {further.length > 0
                ? `${further.length} more reward${further.length > 1 ? 's' : ''} at ${further.slice(0, 2).map(inr).join(' · ')}`
                : `Cart ${inr(basis)}`}
            </span>
          );
        })()}
        {unlocked && offer ? (
          <button onClick={() => onApply(offer.code)} disabled={busy} className="rounded-full bg-success px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-60" data-testid="cart-rewards-apply">
            {busy ? '…' : `Apply ${inr(offer.discount)} off`}
          </button>
        ) : (
          <button onClick={onExplore} className="rounded-full border border-brand/40 px-4 py-2 text-[13px] font-semibold text-brand" data-testid="cart-rewards-explore">
            Add items
          </button>
        )}
      </div>
    </div>
  );
}

function Check() { return (<svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l4 4L19 7" /></svg>); }
function Chevron() { return (<svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>); }
