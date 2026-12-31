// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { WhatsAppCard, WhatsAppContactBox, WhatsAppLine, WhatsAppPaidRow } from '../WhatsAppChannel';
import { LINE_MARK, channel, hideLine } from '@/lib/whatsapp';

const KEY = 'akt_wa_line_hide_until';
const DAY = 86_400_000;
const START = Date.parse('2027-01-02T00:00:00+05:30');
const root = document.documentElement;
const shown = () => root.hasAttribute('data-wa-line');
/** What a fresh page load decides, before anything is painted. */
const load = (at = Date.now(), url = '/') => {
  vi.setSystemTime(at);
  root.removeAttribute('data-wa-line'); root.removeAttribute('data-wa-preview');
  history.replaceState(null, '', url);
  new Function(LINE_MARK)();
  return shown();
};

let sent: [string, unknown][];
let see: (ratio: number) => void;
beforeEach(() => {
  vi.useFakeTimers({ now: START + DAY });
  sent = [];
  (window as any).gtag = (_: string, name: string, params: unknown) => sent.push([name, params]);
  (globalThis as any).IntersectionObserver = class {
    constructor(cb: (e: unknown[]) => void) { see = (r) => cb([{ intersectionRatio: r }]); }
    observe() {} disconnect() { see = () => {}; }
  };
  hideLine(-Infinity); // a new page load forgets the last test's choice
  localStorage.clear(); sessionStorage.clear();
});
afterEach(() => { cleanup(); root.removeAttribute('data-wa-line'); root.removeAttribute('data-wa-preview'); vi.useRealTimers(); });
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
  expect(load(START + 30 * DAY - 1)).toBe(false);
  expect(load(START + 30 * DAY)).toBe(true);
});

it('Follow opens the channel, leaves the page still, then hides it for six months', () => {
  load(START); render(<WhatsAppLine />);
  fireEvent.click(screen.getByRole('link'));
  expect(sent).toEqual([['whatsapp_channel_join_click', { placement: 'home_top' }]]);
  expect(shown()).toBe(true); // no jump under the finger
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(shown()).toBe(false);
  expect(load(START + 182 * DAY)).toBe(false);
  expect(load(START + 183 * DAY)).toBe(true);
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
  root.removeAttribute('data-wa-line'); root.removeAttribute('data-wa-preview');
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
