/** The tags the shop lets through in an article. Anything else is dropped; the words inside stay. */
const TAGS = new Set(('p br hr h1 h2 h3 h4 h5 h6 strong b em i u s sub sup small span mark ul ol li dl dt dd blockquote pre code '
  + 'a img figure figcaption table caption colgroup col thead tbody tfoot tr th td').split(' '));

/** Where a link may go: a web page, this website, a place on the page, an e-mail or a phone number. */
const LINK = /^(https?:\/\/|\/|#|mailto:|tel:)/i;

const START = /<(\/?)([a-z][a-z0-9]*)(?=[\s/>])/iy;
const ATTRIBUTE = /[\s/]*(=?[^\s/>=]+|=)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>][^\s>]*))?/y;
const END = /[\s/]*>/y;

/**
 * An article's HTML written again from what a browser would read in it, without scripts and without links that are
 * not links. The shop already cleans it; this is the second lock, for what slips through there.
 * In the result every "<" begins a tag, also inside a value, so parseArticle may look for tags with text patterns.
 */
export function safeHtml(html: string): string {
  const source = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|object|embed|form|noscript)\b[\s\S]*?<\/\1\s*>/gi, '');
  let out = '';
  let at = 0;
  const read = (re: RegExp) => {
    re.lastIndex = at;
    const m = re.exec(source);
    if (m) at = re.lastIndex;
    return m;
  };
  for (;;) {
    const next = source.indexOf('<', at);
    if (next < 0) return out + source.slice(at);
    out += source.slice(at, next);
    at = next;
    const start = read(START);
    if (!start) { out += '&lt;'; at += 1; continue; } // a plain "<" in the text
    const attributes: string[] = [];
    for (let m = read(ATTRIBUTE); m; m = read(ATTRIBUTE)) {
      const name = m[1].toLowerCase();
      const value = (m[2] ?? '').replace(/^(["'])([\s\S]*)\1$/, '$2');
      if (!/^[a-z][a-z0-9-]*$/.test(name) || name.startsWith('on') || (name === 'href' && !LINK.test(value.trim()))) continue;
      attributes.push(` ${name}="${value.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}"`);
    }
    if (!read(END)) return out; // a tag that never ends: a browser shows nothing of it either
    const tag = start[2].toLowerCase();
    if (TAGS.has(tag)) out += start[1] ? `</${tag}>` : `<${tag}${attributes.join('')}>`;
  }
}
