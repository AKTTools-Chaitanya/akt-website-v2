/**
 * STOCKTRUTH (website) — what the SERVER has actually refused, remembered for this browsing session.
 *
 * Mirrors the New App's `src/lib/stockTruth.ts`. Listing and search cards carry `in_stock`/`qty`
 * straight from the Meilisearch index, which is rebuilt only every 15 minutes in production. Between
 * two rebuilds a product can sell out: the card keeps offering "Add", the customer taps, the server
 * reads the live stock table and refuses with "This product is currently out of stock", and — without
 * this — the card silently snaps back to "Add", so the obvious thing to do is tap it again. That
 * silent revert is exactly what reads as "the +/- is not working".
 *
 * This is NOT a cache of stock and must never be used as one. It holds one fact: *the server refused
 * this product for stock during this session*. That is strictly better evidence than the index,
 * because it came from the live table at the moment of the tap. It is one-way and short-lived: a
 * product is never recorded as back in stock, the mark simply expires after `STOCK_REFUSAL_TTL_MS`,
 * by which time the index has been rebuilt and is entitled to answer for itself again.
 */

/**
 * How long a refusal stays better evidence than the index. The production index rebuilds every 15
 * minutes, so after that long the index's answer — in stock or not — is the fresher one.
 */
export const STOCK_REFUSAL_TTL_MS = 15 * 60 * 1000;

/** Is a mark taken at `at` still fresher than the index, or has the index had time to catch up? */
export function refusalIsFresh(at: number | undefined, now: number = Date.now()): boolean {
  return at !== undefined && now - at < STOCK_REFUSAL_TTL_MS;
}

/**
 * Does the server's refusal mean "out of stock", as opposed to anything else it can refuse for?
 *
 * Matched on the server's own wording because the legacy API answers `{status:false, message}` with
 * no code to switch on — the same shape it uses for a minimum order value, a max-order ceiling, a
 * coupon or an expired token. Deliberately narrow: anything unrecognised is left alone, because
 * wrongly fading a product that is actually in stock costs a sale, while missing one only leaves
 * today's behaviour in place.
 *
 * Wordings seen from this backend:
 *   "This product is currently out of stock."
 *   "The available quantity for <name> is: 3"
 */
export function isOutOfStockRefusal(message: string | null | undefined): boolean {
  const m = (message ?? '').toLowerCase();
  return m.includes('out of stock') || m.includes('available quantity');
}
