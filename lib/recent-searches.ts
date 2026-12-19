/**
 * Recent search history — per-device, stored in localStorage (never sent to the server, never tied to
 * an account). Mirrors the New App's "Recent" chips on the search screen: most-recent-first, de-duped
 * case-insensitively, capped. Every accessor is SSR-safe and swallows storage faults (private windows,
 * blocked site data), so a render never throws and simply falls back to "no history".
 */
const KEY = 'akt_recent_searches';
const MAX = 8;

function read(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

function write(list: string[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* storage unavailable — history is a convenience, never required */
  }
}

/** Current history, most-recent-first. */
export function getRecentSearches(): string[] {
  return read();
}

/** Record a searched term at the front (de-duped, case-insensitive), capped at MAX. Returns the new list. */
export function pushRecentSearch(term: string): string[] {
  const t = term.trim();
  if (!t) return read();
  const next = [t, ...read().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, MAX);
  write(next);
  return next;
}

/** Remove one term (case-insensitive). Returns the new list. */
export function removeRecentSearch(term: string): string[] {
  const next = read().filter((x) => x.toLowerCase() !== term.trim().toLowerCase());
  write(next);
  return next;
}

/** Clear all history. */
export function clearRecentSearches(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY);
  } catch {
    /* no-op */
  }
}
