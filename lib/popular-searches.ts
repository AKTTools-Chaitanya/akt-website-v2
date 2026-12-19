/**
 * Popular search seeds — one source of truth, shared by the mobile search sheet's empty state
 * (SearchAutocomplete, panel layout) and the PopularSearches strip. Product-specific terms that each
 * resolve to a real /search result, so the suggestions teach the search-first habit (New-App parity).
 */
export const POPULAR_SEARCHES = [
  'iPhone 15 Screen',
  'Qianli Tools',
  'Hot Air Station',
  'Microscope',
  'PCB Holder',
  'Charging IC',
  'Solder Wire',
  'BGA Rework',
] as const;
