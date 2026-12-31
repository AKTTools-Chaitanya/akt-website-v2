import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ path: '/search', q: 'iron' as string | null, push: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.q === null ? '' : { q: nav.q }),
  useRouter: () => ({ push: nav.push }),
}));
const search = vi.hoisted(() => vi.fn());
vi.mock('@/lib/gtm', () => ({ track: { search } }));
import { SearchAutocomplete } from '../SearchAutocomplete';

const suggest = vi.fn(async () => ({ ok: true, json: async () => ({ suggestions: [{ label: 'iron tip', href: '/search?q=iron%20tip' }] }) }));
const box = () => screen.getByRole<HTMLInputElement>('combobox');
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('fetch', suggest); nav.path = '/search'; nav.q = 'iron'; vi.clearAllMocks(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('shows the searched words on the results page, without opening suggestions over them', async () => {
  const { rerender } = render(<SearchAutocomplete />);
  expect(box().value).toBe('iron');
  expect(screen.queryByTestId('moving-search')).toBeNull();
  nav.q = 'glue & "tape" 100%'; // another search, or Back
  rerender(<SearchAutocomplete />);
  expect(box().value).toBe('glue & "tape" 100%');
  await wait(1000);
  expect(suggest).not.toHaveBeenCalled();
  expect(search).not.toHaveBeenCalled();
});

it('keeps what is typed while the results load, but Back shows the words of that search', async () => {
  const { rerender } = render(<SearchAutocomplete />);
  fireEvent.change(box(), { target: { value: 'glue' } });
  fireEvent.submit(screen.getByRole('search'));
  fireEvent.change(box(), { target: { value: 'glue gun' } });
  nav.q = 'glue'; // the results open
  rerender(<SearchAutocomplete />);
  expect(box().value).toBe('glue gun');
  await wait(300);
  expect(suggest).toHaveBeenCalledOnce(); // still typing, so suggestions still come
  fireEvent(window, new PopStateEvent('popstate'));
  nav.q = 'iron';
  rerender(<SearchAutocomplete />);
  expect(box().value).toBe('iron');
});

it('a link to another search replaces words that were never sent', () => {
  nav.path = '/'; nav.q = null;
  const { rerender } = render(<SearchAutocomplete />);
  fireEvent.change(box(), { target: { value: 'unsent' } });
  nav.path = '/search'; nav.q = 'microscope';
  rerender(<SearchAutocomplete />);
  expect(box().value).toBe('microscope');
});

it('leaves the words alone when the customer moves on to another page', () => {
  const { rerender } = render(<SearchAutocomplete />);
  nav.path = '/cart'; nav.q = null;
  rerender(<SearchAutocomplete />);
  expect(box().value).toBe('iron');
});

it('clears with one tap, stays clear and is ready to type', () => {
  const { rerender } = render(<SearchAutocomplete />);
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  rerender(<SearchAutocomplete />);
  expect(box().value).toBe('');
  expect(document.activeElement).toBe(box());
  expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
});

it('a typed search counts once and no late suggestion opens over the results', async () => {
  nav.path = '/'; nav.q = null;
  render(<SearchAutocomplete />);
  fireEvent.change(box(), { target: { value: 'iron t' } });
  fireEvent.submit(screen.getByRole('search'));
  await wait(1000);
  expect(nav.push).toHaveBeenCalledWith('/search?q=iron%20t');
  expect(search).toHaveBeenCalledOnce();
  expect(suggest).not.toHaveBeenCalled();
  expect(box().value).toBe('iron t');
});

it('picking a suggestion puts its name in the box, and the phone sheet closes', async () => {
  nav.path = '/'; nav.q = null;
  const onClose = vi.fn();
  render(<SearchAutocomplete layout="panel" onClose={onClose} />);
  fireEvent.change(box(), { target: { value: 'iro' } });
  await wait(300);
  fireEvent.click(screen.getByRole('button', { name: 'iron tip' }));
  expect(box().value).toBe('iron tip');
  expect(nav.push).toHaveBeenCalledWith('/search?q=iron%20tip');
  expect(onClose).toHaveBeenCalledOnce();
});
