'use client';

/**
 * Recently-viewed products — a per-viewer convenience kept in localStorage (no account needed, works
 * for signed-out and signed-in alike). Recorded on each PDP mount, read by the home rail. All access
 * is wrapped in try/catch so a private window or blocked storage never breaks the page.
 */
export type RecentItem = { id: string; name: string; price: number; mrp?: number; image?: string; slug: string };

const KEY = 'akt_recently_viewed';
const MAX = 12;

export function addRecentlyViewed(item: RecentItem): void {
  if (!item?.id || !item?.slug) return;
  try {
    const list = getRecentlyViewed().filter((x) => x.id !== item.id);
    list.unshift(item);
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* storage blocked — recently-viewed is a convenience, never required */
  }
}

export function getRecentlyViewed(): RecentItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? (list.filter((x) => x && x.id && x.slug) as RecentItem[]) : [];
  } catch {
    return [];
  }
}
