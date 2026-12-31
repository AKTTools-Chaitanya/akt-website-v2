'use client';

/**
 * DeliverySheet — the New App delivery picker (src/features/checkout/DeliveryOptions → DeliverySheet),
 * as a web sheet.
 *
 * It PRESENTS; it does not decide. Every pick routes through the host's `onChoose`, which sets the
 * shipping method and lets the server re-price (api-show-courier-charges stays the only source of a
 * charge). Nothing here computes a rate, ranks a courier into or out of sight, or changes how shipping
 * is quoted. Ranking decides ORDER only — every option the server returned is rendered.
 *
 * AKT-CKDELIVCTA / AKT-CKDELIVROW parity: on checkout the delivery block is ONE row and the pay button
 * ("Select delivery option") is a second way in; both open this one sheet, so the two can never
 * disagree about whether it is showing. Nothing is pre-selected — which courier and what it costs is
 * the customer's decision, and no charge is shown on the page until they have made it.
 */

import { Sheet } from '@/components/ui/Sheet';
import type { ShippingOption } from '@/lib/cart-types';
import { deliveryPromise } from '@/lib/legal';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const rate = (paise: number) => (paise === 0 ? 'Free' : inr(paise / 100));

/**
 * Order only, never what is shown: cheapest first, so the list reads consistently however Shiprocket
 * returned it (Product.php appends the courier array with no sort). The charge on every row is still
 * the server's.
 */
export function rankOptions(options: ShippingOption[]): ShippingOption[] {
  return [...options].sort((a, b) => a.rate_paise - b.rate_paise);
}

/**
 * One honest badge: the lowest-charge courier. The server sends no speed class on the web contract
 * ({id,name,rate_paise,eta}), so there is no "Fastest" to mark — we never infer one from an ETA
 * string. Only when there are at least two options is "Cheapest" meaningful.
 */
export function badgesFor(ranked: ShippingOption[]): Record<string, string> {
  if (ranked.length < 2) return {};
  const cheapest = ranked.reduce((lo, o) => (o.rate_paise < lo.rate_paise ? o : lo), ranked[0]);
  return { [cheapest.id]: 'Cheapest' };
}

export function DeliverySheet({ open, onClose, options, selectedId, onChoose, busy = false, notice }: {
  open: boolean;
  onClose: () => void;
  options: ShippingOption[];
  selectedId: string | null;
  onChoose: (id: string) => void;
  busy?: boolean;
  /** why the customer is asked to choose (again) — AKT-COURIERGONE */
  notice?: string | null;
}) {
  const ranked = rankOptions(options);
  const badges = badgesFor(ranked);
  const pick = (id: string) => { onChoose(id); onClose(); };

  return (
    <Sheet open={open} onClose={onClose} labelledBy="delivery-sheet-title" panelClassName="flex max-h-[88dvh] flex-col">
      <header className="flex items-center gap-2 border-b border-surface-border px-4 py-3.5">
        <h2 id="delivery-sheet-title" className="flex-1 text-[15px] font-semibold text-ink">
          {ranked.length > 1 ? 'All delivery options' : 'Delivery option'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close delivery options"
          className="rounded p-1 text-ink-muted transition hover:text-ink"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>

      {notice && <p role="alert" className="border-b border-surface-border bg-brand-50 px-4 py-3 text-[13px] font-semibold text-ink">{notice}</p>}

      <div className="flex-1 overflow-y-auto p-4" role="radiogroup" aria-label="Delivery option">
        {ranked.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-ink-muted">No delivery options for this address.</p>
        ) : (
          <div className="space-y-2">
            {ranked.map((o) => {
              const on = o.id === selectedId;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={busy}
                  onClick={() => pick(o.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition disabled:opacity-60 ${
                    on ? 'border-brand bg-brand-50' : 'border-surface-border hover:border-ink-muted'
                  }`}
                >
                  <span
                    className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${
                      on ? 'border-brand' : 'border-surface-strong'
                    }`}
                    aria-hidden="true"
                  >
                    {on && <span className="h-2 w-2 rounded-full bg-brand" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[13.5px] font-bold text-ink">{o.name}</span>
                      {badges[o.id] && (
                        <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[10.5px] font-bold text-brand">
                          {badges[o.id]}
                        </span>
                      )}
                    </span>
                    {o.eta && <span className="mt-0.5 block text-[11.5px] text-ink-soft">{o.eta}</span>}
                  </span>
                  <span className="shrink-0 text-[13.5px] font-bold tabular-nums text-ink">{rate(o.rate_paise)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      {ranked.some((o) => o.eta) && <p className="border-t border-surface-border px-4 py-3 text-[12px] text-ink-muted">{deliveryPromise.except}</p>}
    </Sheet>
  );
}
