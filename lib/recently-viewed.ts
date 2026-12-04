'use client';

/**
 * Recently-viewed products — the device remembers only product IDs (most-recent-first, deduped), the
 * same contract as the New App. The rail turns those ids into live prices/stock on each load, so a
 * remembered price is never shown stale. No names, prices or personal data are stored. All access is
 * wrapped in try/catch so a private window or blocked storage never breaks the page.
 */
const KEY = 'akt_recently_viewed_ids';
const MAX = 20;

export function addRecentlyViewedId(id: number): void {
  if (!Number.isInteger(id) || id <= 0) return;
  try {
    const ids = [id, ...getRecentlyViewedIds().filter((x) => x !== id)].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* storage blocked — recently-viewed is a convenience, never required */
  }
}

export function getRecentlyViewedIds(): number[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0) : [];
  } catch {
    return [];
  }
}
