import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

const nav = vi.hoisted(() => ({ path: '/list' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path }));
import { ScrollRestorer } from '../ScrollRestorer';

let y = 0;
const scrollTo = vi.fn((_x: number, to: number) => { y = to; });
let page: ReturnType<typeof render>;
const open = (path: string) => { history.pushState(null, '', path); nav.path = path.split('?')[0]; page.rerender(<ScrollRestorer />); };
/** Back or Forward: the address changes first, the page follows. */
const travel = async (path: string) => {
  history.replaceState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  nav.path = path.split('?')[0];
  page.rerender(<ScrollRestorer />);
  await new Promise((r) => requestAnimationFrame(() => r(null)));
};

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('scrollTo', scrollTo);
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y);
  vi.spyOn(document.body, 'scrollHeight', 'get').mockReturnValue(9000);
  history.replaceState(null, '', '/list'); nav.path = '/list'; y = 0; scrollTo.mockClear();
  page = render(<ScrollRestorer />);
});
afterEach(() => { fireEvent.pointerDown(window); cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('Back returns to the place in the list; Forward opens the product at its top', async () => {
  y = 586;
  fireEvent.click(document.body);
  open('/product'); y = 0;
  await travel('/list');
  expect(y).toBe(586);
  await travel('/product');
  expect(y).toBe(0);
  await travel('/list');
  expect(y).toBe(586);
});

it('Forward returns to the place where the customer was reading', async () => {
  y = 586; fireEvent.click(document.body);
  open('/product'); y = 300; fireEvent.click(document.body);
  await travel('/list');
  await travel('/product');
  expect(y).toBe(300);
});

it('moves nothing when the page stays the same (a filter, a photo, a payment window)', async () => {
  y = 400;
  await travel('/list?brand=x');
  expect(scrollTo).not.toHaveBeenCalled();
  expect(y).toBe(400);
});
