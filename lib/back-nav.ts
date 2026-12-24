/**
 * AKT-BACKNAV — a global "only Home exits" back model for the web, mirroring the New App's exitGuard
 * (nextGenApp/src/app/navigation/exitGuard.ts): the app may close only from Home; from anywhere else
 * Back stays in-app and pops toward Home.
 *
 * THE PROBLEM. On the web there is no persistent navigation stack — Back walks the browser history,
 * which is only ever whatever the entry created. When the site is opened straight to a deep route (a
 * WhatsApp Custom Tab, a shared link, a typed URL, a fresh tab), that history is just `[landing]`, so
 * the very first Back leaves the browser (back to WhatsApp / closes the tab). The New App never does
 * this because it keeps Home at the root of its stack and builds every entry — deep links included — as
 * `[Home, target]`. This module is the web analogue: decide when to seed Home beneath such an entry.
 *
 * The seeding + the popstate navigation live in <BackGuard> (components/BackGuard.tsx), which depends on
 * the DOM; the DECISION is here, pure and unit-tested.
 */
export const HOME_PATH = '/';

/** Marker stored on the seeded Home history entry so the guard recognises it on popstate. */
export const HOME_FLOOR_MARKER = 'aktHomeFloor';

/** Session flag: this tab has already been rooted, so we never seed twice in one tab. */
export const ROOTED_KEY = 'akt_nav_rooted';

/**
 * Should we seed a Home entry beneath the current page so Back stays in-app?
 *
 *   - Never on Home itself — Home IS the one place Back may exit.
 *   - Never twice in a tab (`alreadyRooted`).
 *   - Otherwise seed when this is a FRESH entry from outside the app (empty referrer = typed/opened/
 *     deep link, or a non-origin referrer like a WhatsApp Custom Tab) OR the history has no in-app step
 *     to go back to (`historyLength <= 1` — the next Back would leave the browser).
 *
 * Internal navigations (referrer carries our own origin and there is real history) are left completely
 * alone: their natural history already runs Checkout → Cart → Home.
 */
export function shouldSeedHomeGuard(args: {
  path: string;           // window.location.pathname
  referrer: string;       // document.referrer
  origin: string;         // window.location.origin
  alreadyRooted: boolean; // we already seeded this tab
  historyLength: number;  // window.history.length
}): boolean {
  const { path, referrer, origin, alreadyRooted, historyLength } = args;
  if (path === HOME_PATH) return false;
  if (alreadyRooted) return false;
  const external = referrer === '' || !referrer.startsWith(origin);
  return external || historyLength <= 1;
}
