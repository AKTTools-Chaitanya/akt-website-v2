import { expect, it, vi } from 'vitest';
import { getArticle, getGuides, parseArticle, parseGuides } from '../guide';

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
    guides: [{ title: "IC Guide '26 <b>", href: '/blog/ic-guide', image: { src: 'https://shop.test/a.png', alt: 'IC & codes' }, category: 'Mobile Phone Ic', by: 'Keshav Bharti’s · SEP 12, 2026', excerpt: 'Types & codes…' }],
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

const article = (content: string, more = '') => `<title>IC Guide | AKT</title>
<meta name="description" content="All &amp; more"><link rel="canonical" href="https://shop.test/blog/wrong-address"><meta property="og:image" content="https://shop.test/og.png">
<script type="application/ld+json">{"@type":"Article","headline":"IC Guide","mainEntityOfPage":{"@id":"https://shop.test/blog/wrong-address"}}</script>
<span class="badge">Tools</span> <h1>IC Guide &#039;26</h1><div class="meta"> Keshav &middot; SEP 12, 2026 </div>
<img class="hero" src="https://shop.test/a.png" alt="IC &amp; codes" loading="eager">
<div class="content">${content}</div>${more}</div>`;

it('reads an article: its text as written, everything around it as plain text', () => {
  const a = parseArticle(article('<h2>One &amp; two</h2><p>₹18,998</p>', '<div class="related"><ul><li><a href="https://shop.test/blog/next-one">Next &amp; last</a></li></ul></div>'), 'ic-guide')!;
  expect(a).toMatchObject({
    title: "IC Guide '26", metaTitle: 'IC Guide | AKT', description: 'All & more', category: 'Tools', by: 'Keshav · SEP 12, 2026',
    hero: { src: 'https://shop.test/a.png', alt: 'IC & codes' }, shareImage: 'https://shop.test/og.png',
    body: '<h2>One &amp; two</h2><p>₹18,998</p>', related: [{ title: 'Next & last', href: '/blog/next-one' }],
  });
  expect(a.schema.headline).toBe('IC Guide');
});

it('keeps link addresses, only without the shop name in front', () => {
  const { body } = parseArticle(article('<a href="https://akinfotools.com/product/details/x-0.5x?a=1&amp;b=2">x</a><a href="https://akinfotools.com">home</a><a href="https://other.test/blog">other</a>'), 's')!;
  expect(body).toBe('<a href="/product/details/x-0.5x?a=1&amp;b=2">x</a><a href="/">home</a><a href="https://other.test/blog">other</a>');
});

it('gives a photo inside the text its own address, and a wide table its own box', () => {
  const a = parseArticle(article('<img alt="" src="data:image/png;base64,QUJD" /><table><tr><th>1</th><th>2</th><th>3</th><th>4</th></tr></table><table><tr><td>1</td><td>2</td></tr></table><script>alert(1)</script>'), 's')!;
  expect(a.photos).toEqual([{ type: 'image/png', base64: 'QUJD' }]);
  expect(a.body).toContain('<img loading="lazy" alt="" src="/api/guide-photo/s/0" />');
  expect(a.body).toContain('<div class="guide-table guide-wide" tabindex="0" role="region" aria-label="Table"><table>');
  expect(a.body).toContain('<div class="guide-table"><table>');
  expect(a.body).not.toContain('alert');
});

it('an unknown article is null; a fault or another page is an error, never "not found"', async () => {
  const answer = (body: string, status: number) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));
  answer('', 404);
  expect(await getArticle('gone')).toBeNull();
  expect(await getArticle('../admin')).toBeNull();
  answer('busy', 503);
  await expect(getArticle('one')).rejects.toThrow('unavailable (503)');
  answer('<h1>Other</h1>', 200);
  await expect(getArticle('two')).rejects.toThrow('unavailable');
  vi.unstubAllGlobals();
});
