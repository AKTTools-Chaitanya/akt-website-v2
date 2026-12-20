/**
 * AKT-RESTOREPLAN (website port) — what an Outcome-B restoration (`api-reorder` DELETE+insert, then
 * backend cart reconciliation) will ACTUALLY leave in the cart, computed BEFORE anything is posted.
 *
 * Ported verbatim-in-spirit from the New App source of truth
 * (`src/features/orders/restorePlan.ts` + the classifiers in `src/features/orders/useOrders.ts`,
 * AKT-RESTOREPLAN 2026-11-28). Pure — no React, no network — so it is tested directly.
 *
 * WHY (unchanged from the New App): `api-reorder` DELETEs the cart then inserts the order's lines
 * with NO stock filtering; cart reconciliation (`common_helper.php:2840`) then deletes zero-stock
 * rows and clamps short rows to `min`. Two consequences — a partially-available order could never
 * restore "completely", and (the serious one) **an order whose every line is out of stock destroys
 * the cart and puts nothing back** (DELETE first, reconciliation removes the inserts). So the caller
 * must be able to establish that at least one line can be restored WHILE the cart is still intact.
 * The predictor is live `qty` alone (what reconciliation compares); `availability` is deliberately
 * NOT used (it folds in the "Coming Soon" override reconciliation ignores).
 *
 * WIRING STATUS (V2, honest): V2 today preserves an in-flight basket/order/reservation via the
 * backend idempotency ref model (`lib/checkout-identity.ts` → `resolveIdentity`), NOT via the New
 * App's Outcome-B reorder path. This module ports the reorder-path planning so the resume-from-Orders
 * flow (the documented WIRING GAP in `lib/resume.ts`, Phase C) has the same fail-closed stock guard
 * the New App proved on staging. It is pure, tested, and ready to wire; no screen calls it yet.
 */

export type PlannedLine = { productId: number; qty: number };

export type RestorePlan = {
  /** What the cart will hold once reconciliation has run. Empty means a restoration is pointless. */
  planned: PlannedLine[];
  /** Lines with no stock at all — reconciliation will delete these. */
  dropped: { productId: number; name: string; want: number }[];
  /** Lines with some stock but not enough — reconciliation will clamp these down to `got`. */
  reduced: { productId: number; name: string; want: number; got: number }[];
  /** True when the cart will end up holding the order exactly: nothing dropped, nothing clamped. */
  complete: boolean;
};

type OrderLineish = { productId: number; name: string; qty: number };

/**
 * Build the plan from the order's lines and live stock. `stock` is keyed by product id; a product
 * the catalogue did not return is treated as stock 0 (deleted/hidden → reconciliation drops its row).
 */
export function planRestoration(lines: OrderLineish[], stock: Map<number, number>): RestorePlan {
  const planned: PlannedLine[] = [];
  const dropped: RestorePlan['dropped'] = [];
  const reduced: RestorePlan['reduced'] = [];

  for (const line of lines) {
    const want = Math.max(0, Math.trunc(line.qty));
    // `?? 0` is the deleted-product case; the clamp mirrors the helper (compares qty, writes min).
    const have = Math.max(0, Math.trunc(stock.get(line.productId) ?? 0));
    const got = Math.min(want, have);

    if (got <= 0) { dropped.push({ productId: line.productId, name: line.name, want }); continue; }
    planned.push({ productId: line.productId, qty: got });
    if (got < want) reduced.push({ productId: line.productId, name: line.name, want, got });
  }

  return { planned, dropped, reduced, complete: dropped.length === 0 && reduced.length === 0 };
}

/** One short sentence about what the customer is NOT getting, or null when they are getting it all. */
export function restorationNotice(plan: RestorePlan): string | null {
  if (plan.complete) return null;

  const parts: string[] = [];
  const onlyDropped = plan.dropped.length === 1 ? plan.dropped[0] : undefined;
  const onlyReduced = plan.reduced.length === 1 ? plan.reduced[0] : undefined;

  if (onlyDropped) {
    parts.push(`${onlyDropped.name} is out of stock, so it was not added to your cart.`);
  } else if (plan.dropped.length > 1) {
    parts.push(`${plan.dropped.length} products from this order are out of stock, so they were not added to your cart.`);
  }

  if (onlyReduced) {
    const r = onlyReduced;
    parts.push(`Only ${r.got} of ${r.want} ${r.name} ${r.got === 1 ? 'is' : 'are'} available, so your cart has ${r.got}.`);
  } else if (plan.reduced.length > 1) {
    parts.push(`${plan.reduced.length} products are available in smaller quantities than you ordered, so your cart has what is in stock.`);
  }

  return parts.length > 0 ? parts.join(' ') : null;
}

/** What to say when NOTHING can be restored — the case that must never reach `api-reorder`. */
export function nothingRestorableMessage(cartHoldsSomething: boolean): string {
  const head = 'Everything in this order is out of stock right now, so there is nothing we can add to your cart.';
  return cartHoldsSomething ? `${head} Your cart has not been changed.` : head;
}

/* ------------------------------------------------------------------ restoreCart safety classifiers */

/** The minimal error shape the restore classifiers key on (the website's fetch client supplies it). */
export interface RestoreErrorShape {
  /** transport-level code: TIMEOUT / NETWORK means "no HTTP response arrived" (outcome unknown). */
  code?: string;
  /** the backend's own `error_code`, used to recognise a refusal that left the cart untouched. */
  serverCode?: string;
}

/** AKT-RESTORELATCH: the outcome is UNKNOWN only when no HTTP response arrived (TIMEOUT/NETWORK). */
const UNCONFIRMED_CODES: readonly string[] = ['TIMEOUT', 'NETWORK'];
export function isUnconfirmedRestore(e: RestoreErrorShape | null | undefined): boolean {
  return !!e && typeof e.code === 'string' && UNCONFIRMED_CODES.includes(e.code);
}

/**
 * A determinate refusal the backend makes BEFORE touching the cart (its advisory lock / scope check).
 * Keyed on the server code, never message text — the cart is intact, so the retry budget is not spent
 * and the shared "may have been emptied" copy must not be shown.
 */
const CART_UNTOUCHED_CODES: readonly string[] = ['REORDER_IN_PROGRESS', 'CART_SCOPE_INVALID'];
export function isCartUntouchedRefusal(e: RestoreErrorShape | null | undefined): boolean {
  return !!e && typeof e.serverCode === 'string' && CART_UNTOUCHED_CODES.includes(e.serverCode);
}
