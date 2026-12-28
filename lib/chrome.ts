/**
 * Central, route-aware MOBILE chrome config — the website's equivalent of the New App's single source
 * of truth, `akt-nextgen-app/src/app/shell/chrome.ts` (@ release/akt-v53-five-workstreams, 4f408f7).
 *
 * Before this, the mobile Header drew a full-width search input and a cart icon on EVERY route, and
 * BottomNav hid only on /checkout — so search appeared where it did not belong (cart, checkout,
 * account, login), the cart affordance was duplicated with the bottom Cart tab everywhere, and the
 * bottom bar followed the customer into focused flows. This table makes "what chrome does route X get"
 * answerable in one place, matching the New App's per-screen decisions.
 *
 * DESKTOP IS UNAFFECTED: this only drives the `sm:hidden` mobile components (MobileTopBar,
 * MobileSearchSlot, BottomNav). The desktop header (logo + inline search + account/cart + SmartTopNav)
 * is a separate, web-first layout and keeps its persistent search.
 */
export type MobileSearch =
  | 'none'   // no header search (Home: search lives in the hero/content; cart/checkout/account/login: no search)
  | 'icon'   // a search ICON in the top bar (PDP — keep the gallery high, like the New App's Product screen)
  | 'pill'   // a tappable search PILL that opens /search (browse screens)
  | 'input'; // the live SearchAutocomplete input (the /search screen itself)

export interface Chrome {
  /** Mobile search presentation for this route. */
  search: MobileSearch;
  /** Show the cart icon in the mobile top bar? (The Cart bottom-tab is always present regardless.) */
  headerCart: boolean;
  /** Show the mobile bottom tab bar? False only on the checkout funnel; the whole /account section
   *  keeps it (a deliberate AKT product decision — see the RULES comment below). */
  bottomNav: boolean;
}

type Rule = { test: (p: string) => boolean; chrome: Chrome };
const exact = (path: string) => (p: string) => p === path;
const under = (prefix: string) => (p: string) => p === prefix || p.startsWith(prefix.endsWith('/') ? prefix : prefix + '/');

// Browsing surfaces: contextual search + header cart + bottom bar (mirrors Categories/Brands/Listing/Collection/Product).
const BROWSE_PILL: Chrome = { search: 'pill', headerCart: true, bottomNav: true };
const BROWSE_ICON: Chrome = { search: 'icon', headerCart: true, bottomNav: true }; // PDP
// Tab roots / list surfaces that keep the bottom bar but carry no header search/cart.
const TAB_PLAIN: Chrome = { search: 'none', headerCart: false, bottomNav: true };
// Focused flows: no bottom bar, no header search/cart.
const FOCUSED: Chrome = { search: 'none', headerCart: false, bottomNav: false };

/**
 * First match wins, so the specific `/account/*` exceptions are listed before the `/account/` catch-all.
 */
const RULES: Rule[] = [
  { test: exact('/'), chrome: { search: 'none', headerCart: false, bottomNav: true } }, // Home — search in hero/content
  { test: exact('/search'), chrome: { search: 'input', headerCart: false, bottomNav: true } }, // Search — the live input
  { test: exact('/cart'), chrome: { search: 'none', headerCart: false, bottomNav: true } }, // Cart — no search, no dup cart icon
  { test: under('/checkout'), chrome: FOCUSED }, // focused funnel

  { test: under('/product/details'), chrome: BROWSE_ICON }, // PDP → search icon
  { test: under('/product-category'), chrome: BROWSE_PILL },
  { test: exact('/categories'), chrome: BROWSE_PILL },
  { test: exact('/brands'), chrome: BROWSE_PILL },
  { test: under('/collections'), chrome: BROWSE_PILL },

  // Account: the WHOLE account section keeps the persistent bottom tab bar (AKT product decision —
  // a consistent app-like nav across account; a deliberate deviation from the New App, which hides
  // the tab bar on its pushed task screens and relies on the header back arrow). Account pages add
  // extra mobile bottom padding so their content clears the fixed nav.
  { test: under('/account'), chrome: TAB_PLAIN }, // hub + orders, addresses, wallet, delete, support, wishlist, buy-again (+children)

  // Static/info pages (web-specific, no New App analog): ordinary browsing chrome, no search box.
  { test: under('/about-us'), chrome: TAB_PLAIN },
  { test: under('/contact-us'), chrome: TAB_PLAIN },
  { test: under('/privacy-policy'), chrome: TAB_PLAIN },
  { test: under('/return-policy'), chrome: TAB_PLAIN },
  { test: under('/terms-conditions'), chrome: TAB_PLAIN },
  { test: under('/shipping-payment-policy'), chrome: TAB_PLAIN },
];

/** Cart, checkout and payment: nothing seasonal or moving beside them. */
export const isBuyingPage = (pathname: string | null | undefined) => under('/cart')(pathname || '/') || under('/checkout')(pathname || '/');

/** Default for any unmatched route: ordinary browsing (bottom bar on, no header search/cart). */
const DEFAULT: Chrome = TAB_PLAIN;

export function chromeFor(pathname: string | null | undefined): Chrome {
  const p = pathname || '/';
  return RULES.find((r) => r.test(p))?.chrome ?? DEFAULT;
}
