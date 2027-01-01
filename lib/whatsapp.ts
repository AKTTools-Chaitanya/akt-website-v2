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

/* ---- What this browser remembers ----
 * Closed with X: the homepage top line rests for 30 days, nothing else changes.
 * Tapped Follow, in any place: the top line, the paid order's row and the My Account entry are gone for good.
 * The homepage card, the Contact page and the footer link always stay.
 */

const DAY = 86_400_000;
/** The top line takes the New Year strip's place when that strip ends. */
export const LINE_START = NEW_YEAR_END;
const HIDE_AFTER_CLOSE = 30 * DAY;
const LINE_KEY = 'akt_wa_line_hide_until';
const FOLLOW_KEY = 'akt_wa_followed';
/**
 * Release F saved a Follow on the top line as a date six months ahead, under LINE_KEY. X never saves one this far
 * away, so such a date is a Follow (a day of room for the clock). Further than LONGEST is a wrong clock, not a choice.
 */
const OLD_FOLLOW = HIDE_AFTER_CLOSE + DAY;
const LONGEST = 184 * DAY;
const PREVIEW = 'akt_wa_line_preview';

/** Test sites only (never the public site): /?wa-line=show shows the line before its first day, in that tab, and forgets X and Follow. */
const canPreview = !config.indexable;

/**
 * Runs in <head>, before the first paint, like PAGE_MARKS: the cached HTML cannot know the date or who closed
 * the line or tapped Follow. Without the line's mark (or without scripts) the line stays hidden, so nothing moves for anyone.
 */
export const LINE_MARK = `(function(){var h=document.documentElement,t=Date.now(),p=0,u=0,f=0;try{${
  canPreview
    ? `if(/[?&]wa-line=show(&|$)/.test(location.search)){sessionStorage.setItem('${PREVIEW}','1');localStorage.removeItem('${LINE_KEY}');localStorage.removeItem('${FOLLOW_KEY}');history.replaceState(null,'',location.pathname)}p=sessionStorage.getItem('${PREVIEW}');`
    : ''
}u=+localStorage.getItem('${LINE_KEY}');f=localStorage.getItem('${FOLLOW_KEY}')}catch(e){}if(!(u>t&&u<t+${LONGEST}))u=0;f=f||u>t+${OLD_FOLLOW};if(p)h.setAttribute('data-wa-preview','');if(f)h.setAttribute('data-wa-followed','');if((p||t>=${LINE_START})&&!f&&!u)h.setAttribute('data-wa-line','')})()`;

// For browsers that block storage: remembered until the page is reloaded.
let followed = false;
let closedUntil = 0;

/** Follow was tapped, in any place. Nothing moves until markChannel runs. */
export function rememberFollow() {
  followed = true;
  try { localStorage.setItem(FOLLOW_KEY, '1'); } catch { /* storage blocked */ }
}

/** X on the top line. */
export function rememberClose() {
  closedUntil = Date.now() + HIDE_AFTER_CLOSE;
  try { localStorage.setItem(LINE_KEY, String(closedUntil)); } catch { /* storage blocked */ }
}

/** The same rules as LINE_MARK, for a page that stays open. */
function remembered() {
  const now = Date.now();
  let until = 0;
  try {
    until = Number(localStorage.getItem(LINE_KEY));
    if (localStorage.getItem(FOLLOW_KEY)) followed = true;
  } catch { /* storage blocked */ }
  const dates = [until, closedUntil].filter((u) => u > now && u < now + LONGEST);
  if (!followed && dates.some((u) => u > now + OLD_FOLLOW)) rememberFollow(); // saved again, without an end
  return { followed, closed: dates.length > 0 };
}

export const hasFollowed = () => remembered().followed;

export function markChannel() {
  const h = document.documentElement;
  const now = remembered();
  const started = Date.now() >= LINE_START || h.hasAttribute('data-wa-preview');
  h.toggleAttribute('data-wa-followed', now.followed);
  h.toggleAttribute('data-wa-line', started && !now.followed && !now.closed);
}
