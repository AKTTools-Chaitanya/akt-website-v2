import { config } from './config';
import { NEW_YEAR_END } from './new-year';

/**
 * The WhatsApp Channel: its address and every word about it. An empty `url` hides it everywhere.
 * The team posts new stock and new shipments only (owner, 31 Dec 2026): promise nothing else here.
 * News only. Customer support is `legal.whatsapp`.
 */
export const channel = {
  url: 'https://whatsapp.com/channel/0029Va9X2LjBfxo720H8fs1n', // confirmed by the owner, 31 Dec 2026
  /** The scanner picture, e.g. '/whatsapp-channel-qr.png' in public/. Empty: no scanner and no space for it. */
  qr: '/whatsapp-channel-qr.png',
  name: 'WhatsApp Channel',
  posts: 'New stock and new shipments',
  line: { phone: 'Stock updates on WhatsApp', computer: 'Get new stock updates on WhatsApp' },
  card: { title: ['34,000+ people follow us', 'on WhatsApp'], text: ['New stock and new shipments.', 'Free, leave anytime.'], button: 'Follow channel' },
  paid: { title: 'Get stock updates', text: ['on our WhatsApp Channel'] },
  contact: { heading: 'Stock updates', title: 'WhatsApp Channel', text: ['New stock and new shipments.', 'News only, no chat.'] },
  follow: 'Follow',
  opens: ', opens WhatsApp in a new tab',
  scan: ['Scan with', 'your phone'],
} as const;

/** Where a view or tap came from, for Google Analytics. */
export type ChannelPlace = 'home_top' | 'homepage' | 'order_success' | 'footer' | 'account' | 'contact';

/* ---- The homepage top line: it takes the New Year strip's place when that strip ends ---- */

const DAY = 86_400_000;
export const LINE_START = NEW_YEAR_END;
export const HIDE_AFTER_CLOSE = 30 * DAY;
export const HIDE_AFTER_FOLLOW = 183 * DAY;
const LONGEST = HIDE_AFTER_FOLLOW + DAY; // a date further away is a wrong clock, not a customer's choice
const KEY = 'akt_wa_line_hide_until';
const PREVIEW = 'akt_wa_line_preview';

/** Test sites only (never the public site): /?wa-line=show shows the line before its first day, in that tab. */
const canPreview = !config.indexable;

/**
 * Runs in <head>, before the first paint, like PAGE_MARKS: the cached HTML cannot know the date or who closed
 * the line. Without the mark (or without scripts) the line stays hidden, so nothing moves for anyone.
 */
export const LINE_MARK = `(function(){var h=document.documentElement,t=Date.now(),p=0,u=0;try{${
  canPreview
    ? `if(/[?&]wa-line=show(&|$)/.test(location.search)){sessionStorage.setItem('${PREVIEW}','1');localStorage.removeItem('${KEY}');history.replaceState(null,'',location.pathname)}p=sessionStorage.getItem('${PREVIEW}');`
    : ''
}u=+localStorage.getItem('${KEY}')}catch(e){}if(p)h.setAttribute('data-wa-preview','');if((p||t>=${LINE_START})&&!(u>t&&u<t+${LONGEST}))h.setAttribute('data-wa-line','')})()`;

let hiddenUntil = 0; // for browsers that block storage

export function hideLine(ms: number) {
  hiddenUntil = Date.now() + ms;
  try { localStorage.setItem(KEY, String(hiddenUntil)); } catch { /* remembered until the page is reloaded */ }
}

/** The same rule as LINE_MARK, for a page that stays open. */
export function markLine() {
  const now = Date.now();
  let until = 0;
  try { until = Number(localStorage.getItem(KEY)); } catch { /* storage blocked */ }
  const chosen = [until, hiddenUntil].some((u) => u > now && u < now + LONGEST);
  const started = now >= LINE_START || document.documentElement.hasAttribute('data-wa-preview');
  document.documentElement.toggleAttribute('data-wa-line', started && !chosen);
}
