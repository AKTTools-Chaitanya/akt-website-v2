import type { ProductDetailData } from './types';
import { priceView, allImages } from './price';
import { isPhotoUrl } from './media';
import { countryOfOrigin, isOriginPlaceholder } from './origin';

/**
 * PDP structured-content adapter — a faithful PORT of the New App's proven parser
 * (nextGenApp/src/api/adapters/product.ts). Same algorithm, re-implemented for the web so the two
 * frontends present identical structure without a shared runtime.
 *
 * SECURITY / SANITIZATION: `pro_description` is admin-provided HTML. This adapter never passes that
 * HTML through to the DOM — `toPlainText`/`inlineText` STRIP every tag and decode entities, so each
 * block carries only plain text. The PDP renders that text as React children (auto-escaped) inside
 * our own semantic tags. There is therefore no HTML-injection surface at all — strictly stronger
 * than an allowlist sanitizer, and no `dangerouslySetInnerHTML` anywhere. Nothing is invented: a
 * product with plain copy yields plain paragraphs; a product with no table yields no specs.
 */

const NAMED: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  ndash: '–', mdash: '—', hellip: '…', middot: '·', bull: '•',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  deg: '°', times: '×', plusmn: '±', micro: 'µ', trade: '™', reg: '®', copy: '©',
};

function codePoint(n: number): string {
  return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
}

/** Strip HTML tags + decode entities → plain text. The one place admin HTML is neutralised. */
export function toPlainText(html: string | null | undefined): string | null {
  if (!html) return null;
  const text = html
    .replace(/\r\n?/g, '\n')
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&([a-z]+);/gi, (m, name: string) => NAMED[name.toLowerCase()] ?? m)
    .replace(/&#(\d+);/g, (_m, n: string) => codePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n: string) => codePoint(parseInt(n, 16)))
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text || null;
}

function inlineText(html: string): string {
  return (toPlainText(html) ?? '').replace(/\n+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

export interface PdpSpec {
  label: string;
  value: string;
}
export type PdpBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'para'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'table'; rows: PdpSpec[] };

/** `pro_description` HTML → ordered plain-text blocks (headings, lists, a spec table, paragraphs). */
export function toRichBlocks(html: string | null | undefined, title?: string): PdpBlock[] {
  if (!html) return [];
  const src = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const skip = title ? norm(title) : '';
  const blocks: PdpBlock[] = [];

  const BLOCK = /<(h[1-6])[^>]*>([\s\S]*?)<\/\1>|<ul[^>]*>([\s\S]*?)<\/ul>|<ol[^>]*>([\s\S]*?)<\/ol>|<table[^>]*>([\s\S]*?)<\/table>|<p[^>]*>([\s\S]*?)<\/p>/gi;
  for (let m = BLOCK.exec(src); m !== null; m = BLOCK.exec(src)) {
    const [, hTag, hBody, ulBody, olBody, tableBody, pBody] = m;
    if (hTag) {
      const text = inlineText(hBody ?? '');
      if (text && norm(text) !== skip) blocks.push({ kind: 'heading', text });
      continue;
    }
    const listBody = ulBody ?? olBody;
    if (listBody != null) {
      const items = [...listBody.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((li) => inlineText(li[1] ?? '')).filter(Boolean);
      if (items.length) blocks.push({ kind: 'list', items });
      continue;
    }
    if (tableBody != null) {
      const body = tableBody.replace(/<thead[\s\S]*?<\/thead>/gi, '');
      const rows = [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
        .map((tr) => [...(tr[1] ?? '').matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => inlineText(c[1] ?? '')))
        .filter((cells) => cells.length >= 2 && (cells[0] || cells[1]))
        .map((cells) => ({ label: cells[0] ?? '', value: cells.slice(1).filter(Boolean).join(' · ') }));
      if (rows.length) blocks.push({ kind: 'table', rows });
      continue;
    }
    if (pBody != null) {
      const text = inlineText(pBody);
      if (text) blocks.push({ kind: 'para', text });
    }
  }
  return blocks;
}

const sameProse = (a: string, b: string) =>
  a.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === b.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function splitRichBlocks(blocks: PdpBlock[]): { specs: PdpSpec[]; features: string[]; sections: PdpBlock[] } {
  const specsAt = blocks.findIndex((b) => b.kind === 'table');
  const featsAt = blocks.findIndex((b) => b.kind === 'list');
  const lifted = new Set<number>();
  for (const at of [specsAt, featsAt]) {
    if (at < 0) continue;
    lifted.add(at);
    if (at > 0 && blocks[at - 1]!.kind === 'heading') lifted.add(at - 1);
  }
  const specsBlock = specsAt >= 0 ? blocks[specsAt] : undefined;
  const featsBlock = featsAt >= 0 ? blocks[featsAt] : undefined;
  return {
    specs: specsBlock?.kind === 'table' ? specsBlock.rows.filter((r) => r.label && r.value) : [],
    features: featsBlock?.kind === 'list' ? featsBlock.items.filter(Boolean) : [],
    sections: blocks.filter((_b, i) => !lifted.has(i)),
  };
}

const IDENTITY = new Set(['product name', 'brand', 'model', 'sku', 'product code', 'product type']);
const AFFIRMATIVE = new Set(['yes', 'available', 'supported', 'included']);
const NEGATIVE = new Set(['no', 'none', 'n/a', 'na', '-', 'not available', 'not supported']);
const HIGHLIGHT_MAX = 28;
const SHORT_BULLET_MAX = 40;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function isBulletList(lines: string[]): boolean {
  return lines.length >= 3 && lines.every((l) => l.length > 0 && l.length <= SHORT_BULLET_MAX);
}

/** ≤4 short phrases taken VERBATIM from the product's own copy. Derived, never authored. */
export function toHighlights(
  { features, specs, description, title }: { features: string[]; specs: PdpSpec[]; description: string | null; title: string },
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const skip = norm(title);
  const take = (raw: string) => {
    const text = raw.trim();
    if (out.length === 4) return;
    if (text.length < 2 || text.length > HIGHLIGHT_MAX) return;
    const key = norm(text);
    if (!key || key === skip || seen.has(key)) return;
    seen.add(key);
    out.push(text);
  };
  for (const f of features) take(f);
  for (const { label, value } of specs) {
    const l = label.trim();
    const v = value.trim();
    if (!l || !v || IDENTITY.has(l.toLowerCase()) || NEGATIVE.has(v.toLowerCase())) continue;
    take(AFFIRMATIVE.has(v.toLowerCase()) ? l : v);
  }
  const lines = (description ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
  if (isBulletList(lines)) for (const l of lines) take(l);
  return out.length >= 2 ? out : [];
}

export interface ProductDetailView {
  gallery: string[];
  description: string | null;
  specs: PdpSpec[];
  features: string[];
  highlights: string[];
  sections: PdpBlock[];
  brandId: number | null;
  categoryPath: string[];
  sku: string | null;
  /** MOQ the customer needs: first add = min, steps of jump, cap = max (null when effectively 1). */
  pack: { min: number; jump: number; max: number | null };
  /** True only when BOTH prices are 0 (data anomaly) — the PDP must not render a ₹0 price or Offer. */
  priceUnavailable: boolean;
  /** Country to state in Additional information; null when we are not sure of it (lib/origin). */
  origin: string | null;
}

/** Drop "Country of origin: please verify" rows and lines, so they never sit beside the real one. */
function dropOriginPlaceholders(blocks: PdpBlock[]): PdpBlock[] {
  const isLine = (t: string) => {
    const at = t.indexOf(':');
    return at > 0 && isOriginPlaceholder(t.slice(0, at), t.slice(at + 1));
  };
  return blocks.flatMap((b): PdpBlock[] => {
    if (b.kind === 'table') {
      const rows = b.rows.filter((r) => !isOriginPlaceholder(r.label, r.value));
      return rows.length ? [{ ...b, rows }] : [];
    }
    if (b.kind === 'list') {
      const items = b.items.filter((t) => !isLine(t));
      return items.length ? [{ ...b, items }] : [];
    }
    return b.kind === 'para' && isLine(b.text) ? [] : [b];
  });
}

/** Build the structured PDP view from the shared api-product-detail response. */
export function toProductDetailView(data: ProductDetailData): ProductDetailView {
  const d = data.product;
  const name = String(d.pro_name || '').trim();
  const pv = priceView(d);

  // Gallery = pro_image(s) + product_images, deduped, order preserved (first = primary).
  const gallery = [...allImages(d.pro_image), ...data.product_images.map((i) => String(i.image_name || '').trim())]
    .map((u) => u.trim())
    .filter((u, i, all) => isPhotoUrl(u) && all.indexOf(u) === i);

  const shortText = toPlainText(d.pro_short_description);
  const origin = countryOfOrigin(d);
  const blocks = toRichBlocks(d.pro_description, name);
  const { specs, features: longFeatures, sections } = splitRichBlocks(origin ? dropOriginPlaceholders(blocks) : blocks);

  const shortLines = (shortText ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
  const liftShort = !longFeatures.length && isBulletList(shortLines);
  const features = liftShort ? shortLines : longFeatures;
  const description = liftShort ? null : shortText;
  const sections2 =
    description && sections[0]?.kind === 'para' && sameProse(sections[0].text, description) ? sections.slice(1) : sections;

  const cat = String((d as { cat?: unknown }).cat ?? '');
  const path = cat.split(',').map((s) => s.trim()).filter(Boolean).sort((a, b) => b.length - a.length)[0];
  const brandId = Number((d as { brand_id?: unknown }).brand_id) || 0;
  const min = Math.max(1, Number(d.min_order) || 1);
  const jump = Math.max(1, Number((d as { jump_value?: unknown }).jump_value) || 1);
  const max = Number(d.max_order) || 0;

  return {
    gallery,
    description,
    specs,
    features,
    highlights: toHighlights({ features, specs, description, title: name }),
    sections: sections2,
    brandId: brandId > 0 ? brandId : null,
    categoryPath: path ? path.split('>').map((s) => s.trim()).filter(Boolean) : [],
    sku: (String(d.sku || '').trim()) || null,
    pack: { min, jump, max: max > 1 ? max : null },
    // Both prices 0 → genuinely no price. priceView already falls back to MRP when only the discount is 0.
    priceUnavailable: pv.price <= 0,
    origin,
  };
}
