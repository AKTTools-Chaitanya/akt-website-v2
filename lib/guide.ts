import { config } from './config';

/** The repair guide's heading and first line, exactly as the shop's own guide page has them. */
export const GUIDE = {
  title: 'Mobile Repairing Guides & Tool Reviews',
  intro: 'Practical guides, tool reviews and repair tips from AK Info Tools.',
};

export interface Guide {
  title: string;
  href: string;
  image?: { src: string; alt: string };
  category: string;
  /** Writer and date, as written by the shop. */
  by: string;
  excerpt: string;
}
export interface GuidePage {
  guides: Guide[];
  page: number;
  totalPages: number;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', rarr: '→', larr: '←' };
const text = (html = '') =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
      const n = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : (NAMED[name] ?? all);
    })
    .replace(/\s+/g, ' ')
    .trim();
const pick = (html: string, re: RegExp) => text(html.match(re)?.[1]);
const web = (url: string) => (/^https?:\/\//i.test(url) ? url : '');
/** An article's address on this website, from the full address the shop prints. */
const own = (url: string) => web(url).match(/^https?:\/\/[^/]+(\/blog\/[\w-]+)$/)?.[1] ?? '';

/** Reads the list out of the shop's own guide page. Null when it is not that page. */
export function parseGuides(html: string): GuidePage | null {
  if (!html.includes(`<h1>${GUIDE.title.replace('&', '&amp;')}</h1>`)) return null;
  const guides = (html.match(/<article class="card">[\s\S]*?<\/article>/g) ?? []).flatMap((card): Guide[] => {
    const title = pick(card, /<h2>([\s\S]*?)<\/h2>/);
    const href = own(pick(card, /<h2><a href="([^"]*)"/));
    if (!title || !href) return [];
    const src = web(pick(card, /<img src="([^"]*)"/));
    return [{
      title,
      href,
      image: src ? { src, alt: pick(card, /<img [^>]*alt="([^"]*)"/) || title } : undefined,
      category: pick(card, /<span class="badge">([\s\S]*?)<\/span>/),
      by: pick(card, /<div class="meta">([\s\S]*?)<\/div>/),
      excerpt: pick(card, /<p class="excerpt">([\s\S]*?)<\/p>/),
    }];
  });
  const pager = html.match(/<nav class="pager">([\s\S]*?)<\/nav>/)?.[1] ?? '';
  const page = Number(pager.match(/<span class="on">(\d+)<\/span>/)?.[1]) || 1;
  const linked = [...pager.matchAll(/page=(\d+)/g)].map((m) => Number(m[1]));
  return { guides, page, totalPages: Math.max(page, ...linked) };
}

/**
 * One page of guides. The shop's team writes them in the existing admin, which already prints the list at this
 * address; `/index.php/blog` is that same list, and stays reachable once `/blog` itself opens this website.
 */
export async function getGuides(page: number): Promise<GuidePage> {
  const res = await fetch(`${config.guideBase}/index.php/blog${page > 1 ? `?page=${page}` : ''}`, {
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(5000),
  });
  const list = res.ok ? parseGuides(await res.text()) : null;
  // Never an empty page: Google would take it for the real one.
  if (!list?.guides.length) throw new Error(`Repair guide unavailable (${res.status})`);
  return list;
}

/** Every guide, for the sitemap. */
export async function getAllGuides(): Promise<Guide[]> {
  const first = await getGuides(1);
  const rest = await Promise.all(Array.from({ length: first.totalPages - 1 }, (_, i) => getGuides(i + 2)));
  return [first, ...rest].flatMap((p) => p.guides);
}

export interface Article {
  title: string;
  /** The <title> and description this address already has in Google. */
  metaTitle: string;
  description: string;
  category: string;
  by: string;
  hero?: { src: string; alt: string };
  shareImage?: string;
  /** The shop's own Article data; the page adds its address. */
  schema: Record<string, unknown>;
  /** The shop's HTML: its controller lets only text tags, tables, links and pictures through. */
  body: string;
  /** Photos written into the text itself (one article has 1.4 MB of them); the page loads them on their own. */
  photos: { type: string; base64: string }[];
  related: { title: string; href: string }[];
}

export const guidePhotoUrl = (slug: string, n: number) => `/api/guide-photo/${slug}/${n}`;

/** Reads one article out of the shop's own page. Null when it is not such a page. */
export function parseArticle(html: string, slug: string): Article | null {
  const title = pick(html, /<h1>([\s\S]*?)<\/h1>/);
  // The shop allows no <div> inside an article, so the first closing one ends it.
  const raw = html.match(/<div class="content">([\s\S]*?)<\/div>/)?.[1];
  if (!title || !raw?.trim()) return null;

  const photos: Article['photos'] = [];
  const body = raw
    .replace(/<(script|style|iframe|object|embed|form)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/(<img\b[^>]*?\ssrc=")data:(image\/(?:jpeg|png|webp|gif));base64,([^"]*)"/gi, (_, tag, type, base64) => {
      photos.push({ type: type.toLowerCase(), base64 });
      return `${tag}${guidePhotoUrl(slug, photos.length - 1)}"`;
    })
    .replace(/<img\b(?![^>]*\sloading=)/gi, '<img loading="lazy"')
    // Same address, without the shop's name in front: such a link opens inside this website.
    .replace(/(<a\b[^>]*?\shref=")https?:\/\/(?:www\.)?akinfotools\.com(\/[^"]*)?"/gi, (_, tag, path) => `${tag}${path || '/'}"`)
    // A wide table moves sideways in its own box, never the page.
    .replace(/<table\b[\s\S]*?<\/table>/gi, (t) => {
      const columns = (t.match(/<tr\b[\s\S]*?<\/tr>/i)?.[0].match(/<t[hd]\b/gi) ?? []).length;
      return `<div class="guide-table${columns > 3 ? ' guide-wide" tabindex="0" role="region" aria-label="Table' : ''}">${t}</div>`;
    });

  let schema: Article['schema'] = {};
  try { schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] ?? '{}'); } catch { /* none */ }
  const heroSrc = web(pick(html, /<img class="hero" src="([^"]*)"/));
  const related = html.match(/<div class="related">([\s\S]*?)<\/div>/)?.[1] ?? '';
  return {
    title,
    metaTitle: pick(html, /<title>([\s\S]*?)<\/title>/) || title,
    description: pick(html, /<meta name="description" content="([^"]*)"/),
    category: pick(html, /<span class="badge">([\s\S]*?)<\/span>/),
    by: pick(html, /<div class="meta">([\s\S]*?)<\/div>/),
    hero: heroSrc ? { src: heroSrc, alt: pick(html, /<img class="hero"[^>]*\salt="([^"]*)"/) || title } : undefined,
    shareImage: web(pick(html, /<meta property="og:image" content="([^"]*)"/)) || undefined,
    schema,
    body,
    photos,
    related: [...related.matchAll(/<a href="([^"]*)">([\s\S]*?)<\/a>/g)].flatMap((m) => {
      const href = own(text(m[1]));
      return href ? [{ title: text(m[2]), href }] : [];
    }),
  };
}

/** One article, or null when the shop has none at this address (never for a fault: that throws). */
export async function getArticle(slug: string): Promise<Article | null> {
  if (!/^[\w-]+$/.test(slug)) return null;
  const res = await fetch(`${config.guideBase}/index.php/blog/${slug}`, {
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) return null;
  const article = res.ok ? parseArticle(await res.text(), slug) : null;
  if (!article) throw new Error(`Repair guide article unavailable (${res.status})`);
  return article;
}
