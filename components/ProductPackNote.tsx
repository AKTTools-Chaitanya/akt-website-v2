import { formatINR } from '@/lib/price';
import { isPack, minimumLabel } from '@/lib/pack-label';

/**
 * "Sold in packs of N" (or "Minimum N" when any number from N up can be bought) — the New App's ProductPack block, spoken once in the one place a wholesale
 * customer needs it. Rendered only when the product is sold from a minimum above one (min > 1); a per-unit item
 * never shows it. The per-pack figure is the unit price × the pack minimum — the same two numbers
 * the stepper and cart already use, so nothing here can disagree with what the customer is charged.
 */
export function ProductPackNote({
  pack,
  unitPrice,
}: {
  pack: { min: number; jump: number; max: number | null };
  unitPrice: number;
}) {
  if (pack.min <= 1 || unitPrice <= 0) return null;
  const sold = isPack(pack.min, pack.jump);
  const packPrice = unitPrice * pack.min;
  return (
    <div className="mt-4 flex items-center gap-3 rounded-xl border border-surface-border bg-surface px-4 py-3">
      <svg
        className="h-5 w-5 shrink-0 text-ink"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
        <path d="m3.3 7 8.7 5 8.7-5" />
        <path d="M12 22V12" />
      </svg>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{sold ? `Sold in packs of ${pack.min}` : minimumLabel(pack.min, pack.jump)}</p>
        <p className="text-[13px] text-ink-soft">
          {formatINR(unitPrice)} each · {formatINR(packPrice)} {sold ? `per pack · add ${pack.jump} at a time` : `for ${pack.min}`}
        </p>
      </div>
    </div>
  );
}
