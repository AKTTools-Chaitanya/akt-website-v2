// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ChannelPlace } from '@/lib/whatsapp';

// Loaded fresh for every test: a new page load remembers only what the browser stored.
let { ChannelLink, WhatsAppCard, WhatsAppContactBox, WhatsAppLine, WhatsAppPaidRow } = {} as typeof import('../WhatsAppChannel');
let { LINE_MARK, channel } = {} as typeof import('@/lib/whatsapp');
const newPage = async () => {
  vi.resetModules();
  ({ LINE_MARK, channel } = await import('@/lib/whatsapp'));
  ({ ChannelLink, WhatsAppCard, WhatsAppContactBox, WhatsAppLine, WhatsAppPaidRow } = await import('../WhatsAppChannel'));
};

const KEY = 'akt_wa_line_hide_until';
const FOLLOW = 'akt_wa_followed';
const DAY = 86_400_000;
const START = Date.parse('2027-01-02T00:00:00+05:30');
const root = document.documentElement;
const shown = () => root.hasAttribute('data-wa-line');
const followed = () => root.hasAttribute('data-wa-followed');
const MARKS = ['data-wa-line', 'data-wa-preview', 'data-wa-followed'];
const noMarks = () => MARKS.forEach((m) => root.removeAttribute(m));
/** The customer goes to WhatsApp and comes back. */
const away = () => act(() => { document.dispatchEvent(new Event('visibilitychange')); });
/** What a fresh page load decides, before anything is painted. */
const load = (at = Date.now(), url = '/') => {
  vi.setSystemTime(at);
  noMarks();
  history.replaceState(null, '', url);
  new Function(LINE_MARK)();
  return shown();
};

let sent: [string, unknown][];
let see: (ratio: number) => void;
beforeEach(async () => {
  vi.useFakeTimers({ now: START + DAY });
  sent = [];
  (window as any).gtag = (_: string, name: string, params: unknown) => sent.push([name, params]);
  (globalThis as any).IntersectionObserver = class {
    constructor(cb: (e: unknown[]) => void) { see = (r) => cb([{ intersectionRatio: r }]); }
    observe() {} disconnect() { see = () => {}; }
  };
  localStorage.clear(); sessionStorage.clear();
  await newPage();
});
afterEach(() => { cleanup(); noMarks(); vi.useRealTimers(); });
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

it('starts the moment the New Year strip ends', () => {
  expect(load(START - 1)).toBe(false);
  expect(load(START)).toBe(true);
});

it('close hides it for 30 days, and nothing brings it back before', () => {
  load(START); render(<WhatsAppLine />);
  fireEvent.click(screen.getByRole('button', { name: /close/i }));
  expect(shown()).toBe(false);
  expect(sent).toEqual([['whatsapp_channel_promo_dismiss', { placement: 'home_top' }]]);
  expect(followed()).toBe(false); // the other places stay
  expect(load(START + 30 * DAY - 1)).toBe(false);
  expect(followed()).toBe(false);
  expect(load(START + 30 * DAY)).toBe(true);
});

it('Follow opens the channel, leaves the page still, then hides it for good', () => {
  load(START); render(<WhatsAppLine />);
  fireEvent.click(screen.getByRole('link'));
  expect(sent).toEqual([['whatsapp_channel_join_click', { placement: 'home_top' }]]);
  expect(shown()).toBe(true); // no jump under the finger
  away();
  expect(shown()).toBe(false);
  for (const days of [182, 183, 3650]) expect(load(START + days * DAY)).toBe(false);
});

it('a broken or far-away saved date does not hide it for ever; blocked storage does not break it', () => {
  for (const v of ['x', '9999999999999']) { localStorage.setItem(KEY, v); expect(load(START)).toBe(true); }
  const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  expect(load(START)).toBe(true);
  render(<WhatsAppLine />);
  fireEvent.click(screen.getByRole('button', { name: /close/i }));
  expect(shown()).toBe(false);
  get.mockRestore(); set.mockRestore();
});

it('the early look works on a test site only', async () => {
  const early = START - 2 * DAY;
  expect(load(early)).toBe(false);
  expect(load(early, '/?wa-line=show')).toBe(true);
  expect(location.search).toBe('');
  expect(load(early)).toBe(true); // the same tab
  vi.resetModules();
  vi.doMock('@/lib/config', () => ({ config: { indexable: true } }));
  const live = await import('@/lib/whatsapp');
  vi.doUnmock('@/lib/config');
  expect(live.LINE_MARK).not.toMatch(/_preview|wa-line=show/);
  noMarks();
  history.replaceState(null, '', '/?wa-line=show');
  new Function(live.LINE_MARK)();
  expect(shown()).toBe(false);
});

it('a view counts once: half on the screen, for one second', () => {
  render(<WhatsAppCard />);
  see(0.4); wait(3000); see(0.6); wait(900); see(0.1); wait(3000);
  expect(sent).toEqual([]);
  see(0.6); wait(1000); see(0); see(1); wait(5000);
  expect(sent).toEqual([['whatsapp_channel_promo_view', { placement: 'homepage' }]]);
});

it('every link goes to the one channel, in a safe new tab, with a clear name', () => {
  const names: string[] = [];
  for (const el of [<WhatsAppLine key="1" />, <WhatsAppCard key="2" />, <WhatsAppPaidRow key="3" />, <WhatsAppContactBox key="4" />]) {
    render(el);
    const a = screen.getByRole('link');
    expect(a).toHaveAttribute('href', 'https://whatsapp.com/channel/0029Va9X2LjBfxo720H8fs1n');
    expect(a).toHaveAttribute('target', '_blank');
    expect(a).toHaveAttribute('rel', 'noopener noreferrer');
    names.push(a.textContent!);
    for (const img of document.querySelectorAll('img')) {
      expect(img).toHaveAttribute('src', '/whatsapp-channel-qr.png');
      expect(img).toHaveAttribute('loading', 'lazy'); // hidden on phones, so never downloaded there
    }
    cleanup();
  }
  for (const n of names) expect(n).toMatch(/Follow.*opens WhatsApp in a new tab$/);
});

it('promises only new stock and new shipments', () => {
  expect(JSON.stringify(channel)).not.toMatch(/price|offer|deal|exclusive|discount/i);
});

it('the page hides the line unless it is marked', () => {
  expect(readFileSync('app/globals.css', 'utf8')).toMatch(/html:not\(\[data-wa-line\]\) \.wa-line,\s*html\[data-wa-preview\] \.new-year-strip \{ display: none; \}/);
});

const PLACES: ChannelPlace[] = ['home_top', 'homepage', 'order_success', 'footer', 'account', 'contact'];
it.each(PLACES)('Follow from %s hides every reminder for good, after the customer left the page', (place) => {
  load(START); render(<ChannelLink place={place}>Follow</ChannelLink>);
  fireEvent.click(screen.getByRole('link'));
  expect([shown(), followed()]).toEqual([true, false]); // nothing vanishes under the finger
  away();
  expect([shown(), followed()]).toEqual([false, true]);
  expect(sent).toEqual([['whatsapp_channel_join_click', { placement: place }]]); // counted once
  for (const at of [START - 400 * DAY, START + 184 * DAY, START + 3650 * DAY]) { // the clock does not matter
    load(at);
    expect([shown(), followed()]).toEqual([false, true]);
  }
});

it('X after a Follow does not bring anything back', () => {
  load(START); render(<WhatsAppLine />);
  fireEvent.click(screen.getByRole('link'));
  fireEvent.click(screen.getByRole('button', { name: /close/i }));
  load(START + 100 * DAY); // long after the 30 days
  expect([shown(), followed()]).toEqual([false, true]);
});

it('a Follow saved by the last version as a date counts, and no longer ends', () => {
  localStorage.setItem(KEY, String(START + 183 * DAY));
  load(START + DAY);
  expect([shown(), followed()]).toEqual([false, true]); // before the first paint
  render(<WhatsAppLine />); // the open page agrees and saves it without a date
  expect([shown(), followed()]).toEqual([false, true]);
  load(START + 200 * DAY);
  expect([shown(), followed()]).toEqual([false, true]);
});

it('an X, new or saved by the last version, is never taken for a Follow', () => {
  localStorage.setItem(KEY, String(START + 30 * DAY));
  load(START); render(<WhatsAppLine />);
  expect([shown(), followed()]).toEqual([false, false]);
  expect(localStorage.getItem(FOLLOW)).toBeNull();
});

it('a broken or far-away date is not a Follow', () => {
  for (const v of ['x', '9999999999999']) {
    localStorage.setItem(KEY, v); load(START); render(<WhatsAppLine />);
    expect([shown(), followed()]).toEqual([true, false]);
    cleanup();
  }
});

it('blocked storage: Follow is remembered while the page is open', () => {
  const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  load(START); render(<ChannelLink place="footer">Follow</ChannelLink>);
  fireEvent.click(screen.getByRole('link')); away();
  expect([shown(), followed()]).toEqual([false, true]);
  get.mockRestore(); set.mockRestore();
});

it('Back to a kept page, and another open tab, show the new state', () => {
  load(START); render(<WhatsAppLine />);
  localStorage.setItem(FOLLOW, '1'); // tapped on another page
  act(() => { window.dispatchEvent(new Event('pageshow')); });
  expect([shown(), followed()]).toEqual([false, true]);
});

it('the paid order row keeps its space on the open page and is gone on the next paid order', () => {
  load(START);
  const { unmount } = render(<WhatsAppPaidRow />);
  fireEvent.click(screen.getByRole('link')); away();
  expect(screen.getByRole('link')).toBeInTheDocument();
  unmount();
  const { container } = render(<WhatsAppPaidRow />);
  expect(container).toBeEmptyDOMElement();
});

it('the card and the Contact box stay after Follow', () => {
  localStorage.setItem(FOLLOW, '1'); load();
  render(<><WhatsAppCard /><WhatsAppContactBox /></>);
  expect(screen.getAllByRole('link')).toHaveLength(2);
  expect(document.querySelector('.wa-line, .wa-account, .wa-paid-row')).toBeNull();
});

it('the early look on a test site also forgets Follow', () => {
  localStorage.setItem(FOLLOW, '1');
  expect(load(START - DAY, '/?wa-line=show')).toBe(true);
  expect(followed()).toBe(false);
});

it('the styles hide My Account\'s entry, and only blank the row of an open paid page', () => {
  const css = readFileSync('app/globals.css', 'utf8');
  expect(css).toContain('html[data-wa-followed] .wa-account { display: none; }');
  expect(css).toContain('html[data-wa-followed] .wa-paid-row { visibility: hidden; }');
  expect(readFileSync('app/account/page.tsx', 'utf8').match(/place="account" className="wa-account /g)).toHaveLength(2);
});
