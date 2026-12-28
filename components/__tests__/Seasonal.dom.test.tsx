// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const nav = vi.hoisted(() => ({ path: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useRouter: () => ({ push: vi.fn() }) }));

import { NewYearStrip } from '../NewYearStrip';
import { SearchAutocomplete } from '../SearchAutocomplete';
import { SearchNames } from '../MovingSearchText';
import { setMovingText } from '@/lib/moving-text';
import { PAGE_MARKS } from '@/lib/new-year';

const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const less = (matches: boolean) => { window.matchMedia = (() => ({ matches })) as never; };
const strip = () => screen.queryByRole('region', { name: 'New Year holiday' });
const box = () => screen.getByRole('combobox', { name: 'Search products' }) as HTMLInputElement;
const moving = () => screen.queryByTestId('moving-search')?.textContent;

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-30T12:00:00+05:30') });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 300 });
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  nav.path = '/';
  less(false);
});
afterEach(() => { cleanup(); act(() => setMovingText({ names: [], paused: false })); vi.useRealTimers(); });

it('the strip shows the three messages in turn, and pause holds them', () => {
  render(<NewYearStrip />);
  const seen = () => ['Closed on 1 January for New Year', 'You can still order online', 'Open again Saturday, 2 January'].findIndex((t) => screen.queryByText(t));
  expect(seen()).toBe(0);
  wait(4800); expect(seen()).toBe(1);
  wait(4500); expect(seen()).toBe(2);
  fireEvent.click(screen.getByRole('button', { name: 'Pause moving text' }));
  wait(20000); expect(seen()).toBe(2);
  fireEvent.click(screen.getByRole('button', { name: 'Play moving text' }));
  wait(4800); expect(seen()).toBe(0);
});

it('the strip is not on cart or checkout, and not a link', () => {
  for (const p of ['/cart', '/checkout', '/checkout/pay']) { nav.path = p; render(<NewYearStrip />); expect(strip()).toBeNull(); cleanup(); }
  nav.path = '/account/orders';
  render(<NewYearStrip />);
  expect(strip()).toBeInTheDocument();
  expect(screen.queryByRole('link')).toBeNull();
});

it('a page left open loses the strip at the end of 1 January, India time', () => {
  vi.setSystemTime(Date.parse('2027-01-01T23:59:30+05:30'));
  render(<NewYearStrip />);
  wait(29_000); expect(strip()).toBeInTheDocument();
  wait(1_100); expect(strip()).toBeNull();
});

it('the strip still goes when the clock is a little behind the timer at midnight', () => {
  vi.setSystemTime(Date.parse('2027-01-01T23:59:30+05:30'));
  render(<NewYearStrip />);
  wait(29_000);
  vi.setSystemTime(Date.now() - 20);
  wait(1_000); expect(strip()).toBeInTheDocument(); // 23:59:59.980
  wait(1_100); expect(strip()).toBeNull();
});

it('a cached page opened after the holiday hides the strip before the first paint', () => {
  const marks = (now: string) => { vi.setSystemTime(Date.parse(now)); document.documentElement.removeAttribute('data-ny-over'); new Function(PAGE_MARKS)(); return document.documentElement.hasAttribute('data-ny-over'); };
  expect(marks('2027-01-01T23:59:59+05:30')).toBe(false);
  expect(marks('2027-01-02T00:00:00+05:30')).toBe(true);
  document.documentElement.removeAttribute('data-ny-over');
});

it('with reduced motion nothing moves until play is pressed, and the search box keeps its normal text', () => {
  less(true);
  render(<><SearchNames names={['Eagle Blade']} /><NewYearStrip /><SearchAutocomplete /></>);
  wait(20000);
  expect(screen.getByText('Closed on 1 January for New Year')).toBeInTheDocument();
  expect(moving()).toBe('Search tools, parts or brands…');
  fireEvent.click(screen.getByRole('button', { name: 'Play moving text' }));
  wait(4600);
  expect(screen.getByText('You can still order online')).toBeInTheDocument();
  expect(moving()).toBe('Search tools, parts or brands…');
});

it('the search box types the names, never as its value, and stops on focus or typing', () => {
  render(<><SearchNames names={['Eagle Blade', 'Doctor Tape']} /><SearchAutocomplete /></>);
  expect(moving()).toBe('Search tools, parts or brands…');
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) { wait(80); seen.add(moving()!); expect(box().value).toBe(''); }
  expect(seen).toContain('Search Eagle Blade');
  expect(seen).toContain('Search Doctor Tape');
  const again = new Set<string>(); // the names keep looping
  for (let i = 0; i < 200; i++) { wait(80); again.add(moving()!); }
  expect(again).toContain('Search Eagle Blade');
  fireEvent.focus(box());
  expect(moving()).toBeUndefined();
  fireEvent.change(box(), { target: { value: 'relife' } });
  fireEvent.blur(box());
  wait(5000);
  expect(moving()).toBeUndefined();
  expect(box().value).toBe('relife');
});

it('the search box shows the normal text without names, on search results and while buying', () => {
  render(<SearchAutocomplete />);
  wait(5000); expect(moving()).toBe('Search tools, parts or brands…');
  cleanup();
  for (const p of ['/search', '/cart', '/checkout']) { nav.path = p; render(<><SearchNames names={['Eagle Blade']} /><SearchAutocomplete /></>); wait(5000); expect(moving()).toBe('Search tools, parts or brands…'); cleanup(); }
});
