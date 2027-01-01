import { beforeEach, expect, it, vi } from 'vitest';
import { createEvent, fireEvent, render, screen } from '@testing-library/react';

const push = vi.hoisted(() => vi.fn());
const router = { push };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import { GuideBody } from '../GuideBody';

const show = (html: string) => render(<GuideBody><div dangerouslySetInnerHTML={{ __html: html }} /></GuideBody>);
beforeEach(() => vi.clearAllMocks());

/** Did the browser still open the link itself? */
const clickOpens = (name: string, init = {}) => {
  const link = screen.getByText(name);
  link.addEventListener('click', (e) => { setTimeout(() => e.preventDefault()); });
  const e = createEvent.click(link, { button: 0, ...init });
  fireEvent(link, e);
  return !e.defaultPrevented;
};

it('opens our own pages inside the website, with the whole address', () => {
  show('<a href="/product/details/x-0.5x?a=1"><strong>one</strong></a><a href="/">home</a>');
  expect(clickOpens('one')).toBe(false);
  expect(clickOpens('home')).toBe(false);
  expect(push.mock.calls).toEqual([['/product/details/x-0.5x?a=1'], ['/']]);
});

it('leaves other pages, other sites and new tabs to the browser', () => {
  show('<a href="/product/popular">old</a><a href="https://other.test/blog/x">other</a><a href="/blog/x">tab</a>');
  expect(clickOpens('old')).toBe(true);
  expect(clickOpens('other')).toBe(true);
  expect(clickOpens('tab', { metaKey: true })).toBe(true);
  expect(push).not.toHaveBeenCalled();
});

it('an e-mail, a phone number, a place on this page and a link taken away do nothing else', () => {
  history.scrollRestoration = 'manual';
  show('<a href="mailto:a@b.test">mail</a><a href="tel:+91123">call</a><a href="#part">part</a><a>gone</a>');
  for (const name of ['mail', 'call', 'part', 'gone']) expect(clickOpens(name)).toBe(true);
  expect(push).not.toHaveBeenCalled();
  expect(history.scrollRestoration).toBe('manual');
});

it('takes a picture away that cannot be loaded', () => {
  show('<img src="/a.png" alt="A">');
  fireEvent.error(screen.getByAltText('A'));
  expect(screen.getByAltText('A')).not.toBeVisible();
});
