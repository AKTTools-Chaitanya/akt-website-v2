/**
 * "Order again" history meta — the per-card line "4 orders · Mar 2026".
 *
 * Port of the New App's `buyAgainMeta` (nextGenApp/src/features/home/useBuyAgainProducts.ts). Kept a
 * pure string helper so it is trivially unit-tested and carries no React/date dependency.
 *
 * Deliberately NOT `Date`/`toLocaleDateString`: `last_bought` is a raw MySQL datetime written by a box
 * running several clocks, so the YYYY-MM prefix is read as text and never becomes a Date (no month can
 * shift across a timezone boundary, and no `Intl` call is on the render path). Returns null rather than
 * a half-sentence when it has nothing — a card with no history line is the resting state, not degraded.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function buyAgainMeta(buys: number | null, lastBought: string | null): string | null {
  const parts: string[] = [];
  if (buys != null && buys > 0) parts.push(buys === 1 ? '1 order' : `${buys} orders`);
  const m = lastBought ? /^(\d{4})-(\d{2})/.exec(lastBought) : null;
  if (m) {
    const mon = MONTHS[Number(m[2]) - 1];
    if (mon) parts.push(`${mon} ${m[1]}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}
