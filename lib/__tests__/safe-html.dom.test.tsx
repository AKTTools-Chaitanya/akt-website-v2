import { describe, expect, it } from 'vitest';
import { parseArticle } from '../guide';
import { safeHtml } from '../safe-html';

/** The article as the page shows it: cleaned, and then changed by parseArticle. */
const article = (content: string) => parseArticle(`<h1>T</h1><div class="content">${content}</div>`, 's')!.body;

/** What a browser really builds from the cleaned text. */
describe('safeHtml', () => {
  it('leaves a normal article as it is', () => {
    const html = '<h2>One &amp; two</h2><p style="text-align: center;">₹18,998 <strong>now</strong><br></p><a href="https://akinfotools.com/x?a=1&amp;b=2">x</a><img alt="A" src="https://shop.test/a.png"><table><tr><th scope="col">1</th></tr></table>';
    expect(safeHtml(html)).toBe(html);
  });
  it.each(['https://a.test/x', 'http://a.test', '/blog/x', '//a.test/x', '#part', 'mailto:a@b.test', 'tel:+91123', 'HTTPS://a.test'])('keeps the link %s', (to) => {
    expect(safeHtml(`<a href="${to}">x</a>`)).toBe(`<a href="${to}">x</a>`);
  });
  it.each(['javascript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:alert(1)', '&#106;avascript:alert(1)', '&#106avascript:alert(1)', 'javascript&colon;alert(1)', 'data:text/html,x', 'vbscript:x', 'x.html', ''])('takes away the link %j, and keeps its words', (to) => {
    expect(safeHtml(`<a href="${to}">words</a>`)).toBe('<a>words</a>');
    expect(safeHtml(`<a href='${to}'>words</a>`)).toBe('<a>words</a>');
  });
  it.each([
    '<img src="/a.png" onerror="x()">', "<img src='/a.png' ONERROR='x()'>", '<img src="/a.png"onerror=x()>', '<img/onerror="x()"/src="/a.png">',
    '<img src="/a.png" onerror = "x()" >', '<img src="/a.png" onerror>', '<img\nonerror="x()"\nsrc="/a.png"/>',
  ])('drops what would run a program: %j', (html) => expect(safeHtml(html)).toBe('<img src="/a.png">'));
  it('drops other tags, and scripts with their content', () => {
    expect(safeHtml('a<script>alert(1)</script>b<style>p{}</style><svg onload=x()><p>c</p></svg><iframe src="/x"></iframe><!-- <b> -->')).toBe('ab<p>c</p>');
    expect(safeHtml('<script src="/x">')).toBe('');
  });
  it('a plain "<" is text, and a tag without an end is nothing', () => {
    expect(safeHtml('<p>1 < 2 <3</p>')).toBe('<p>1 &lt; 2 &lt;3</p>');
    expect(safeHtml('<p>a</p><img src="/a.png" onerror="x()')).toBe('<p>a</p>');
  });
  it('a tag written inside a value stays text, also after the article page has changed the HTML', () => {
    expect(safeHtml('<img src="/a.png" alt="1 < 2 > 0">')).toBe('<img src="/a.png" alt="1 &lt; 2 &gt; 0">');
    for (const inner of ['<img onerror=x() ', '<table onclick=x() ', '<a href=x onclick=x() ', '</table><img onerror=x() ']) {
      for (const html of [`<img src="/a.png" alt="${inner}">`, `<p title='${inner}'>t</p>`, `<table title="${inner}"><tr><td>1</td></tr></table>`]) {
        const doc = new DOMParser().parseFromString(article(html), 'text/html');
        const all = [...doc.querySelectorAll('*')];
        expect(all.flatMap((e) => e.getAttributeNames()).filter((n) => n.startsWith('on')), html).toEqual([]);
        expect(all.some((e) => [e.getAttribute('alt'), e.getAttribute('title')].includes(inner)), html).toBe(true);
      }
    }
  });
  it('odd quotes cannot hide a tag: no program in what the browser builds', () => {
    const bad = ['<p a=b"c="><img src=x onerror=x()>">', `<p a'><img src=x onerror=x()>'>`, `<p a=b" c=' "><img src=x onerror=x()>' >`, '<a title=x" onclick=x() y=">z</a>', '<p title="<img src=x onerror=x()>">t</p>', '<<img src=x onerror=x()>', '</p onclick=x()>'];
    for (const html of bad) {
      const doc = new DOMParser().parseFromString(safeHtml(html), 'text/html');
      const attributes = [...doc.querySelectorAll('*')].flatMap((e) => e.getAttributeNames());
      expect(attributes.filter((n) => n.startsWith('on')), html).toEqual([]);
    }
  });
});
