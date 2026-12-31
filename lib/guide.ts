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

/** Reads the list out of the shop's own guide page. Null when it is not that page. */
export function parseGuides(html: string): GuidePage | null {
  if (!html.includes(`<h1>${GUIDE.title.replace('&', '&amp;')}</h1>`)) return null;
  const guides = (html.match(/<article class="card">[\s\S]*?<\/article>/g) ?? []).flatMap((card): Guide[] => {
    const title = pick(card, /<h2>([\s\S]*?)<\/h2>/);
    const href = web(pick(card, /<h2><a href="([^"]*)"/));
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
  const res = await fetch(`${config.apiBase}/index.php/blog${page > 1 ? `?page=${page}` : ''}`, {
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(5000),
  });
  const list = res.ok ? parseGuides(await res.text()) : null;
  // Never an empty page: Google would take it for the real one.
  if (!list?.guides.length) throw new Error(`Repair guide unavailable (${res.status})`);
  return list;
}
