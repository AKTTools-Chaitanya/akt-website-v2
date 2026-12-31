import { expect, it, vi } from 'vitest';
import { getGuides, parseGuides } from '../guide';

const card = (inner: string) => `<article class="card">${inner}</article>`;
const page = (cards: string, pager = '') => `<h1>Mobile Repairing Guides &amp; Tool Reviews</h1><div class="grid">${cards}</div>${pager}`;
const one = card(`
  <a href="https://shop.test/blog/ic-guide"><img src="https://shop.test/a.png" alt="IC &amp; codes" width="400"></a>
  <div class="body"><span class="badge">Mobile Phone Ic</span>
  <div class="meta">
     Keshav Bharti’s            &middot; SEP 12, 2026   </div>
  <h2><a href="https://shop.test/blog/ic-guide">IC Guide &#039;26 &lt;b&gt;</a></h2>
  <p class="excerpt">Types &amp; codes…</p></div>`);

it('reads a guide exactly as the shop wrote it, as plain text', () => {
  expect(parseGuides(page(one))).toEqual({
    page: 1,
    totalPages: 1,
    guides: [{ title: "IC Guide '26 <b>", href: 'https://shop.test/blog/ic-guide', image: { src: 'https://shop.test/a.png', alt: 'IC & codes' }, category: 'Mobile Phone Ic', by: 'Keshav Bharti’s · SEP 12, 2026', excerpt: 'Types & codes…' }],
  });
});

it('reads the page numbers', () => {
  const at = (pager: string) => { const p = parseGuides(page(one, `<nav class="pager">${pager}</nav>`))!; return [p.page, p.totalPages]; };
  expect(at('<span class="on">1</span><a href="/blog?page=2">2</a><a href="/blog?page=2">Next</a>')).toEqual([1, 2]);
  expect(at('<a href="/blog?page=1">1</a><span class="on">2</span>')).toEqual([2, 2]);
});

it('skips a card without a web address and refuses any other page', () => {
  expect(parseGuides(page(card('<h2><a href="javascript:alert(1)">Bad</a></h2>')))!.guides).toEqual([]);
  expect(parseGuides('<h1>404 Page Not Found</h1>')).toBeNull();
});

it('no guides, another page or an error is a failure, never an empty list', async () => {
  for (const [body, status] of [[page(''), 200], ['<h1>Other</h1>', 200], [page(one), 500]] as const) {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));
    await expect(getGuides(1)).rejects.toThrow('Repair guide unavailable');
  }
  vi.unstubAllGlobals();
});
