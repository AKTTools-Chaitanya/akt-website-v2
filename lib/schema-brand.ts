/**
 * The brand of a product for Google's hidden page data (JSON-LD) only. What customers see keeps the catalogue's
 * own brand. The file for Google Merchant Center follows the same rule, so the two agree.
 */

/** Makers we are sure of: first word(s) of a product name, in small letters, and the name to send. Add new ones here. */
export const MAKERS: Record<string, string> = {
  '2uul': '2UUL', akt: 'AKT', amaoe: 'Amaoe', baku: 'Baku', ego: 'EGO', goot: 'goot', ifixes: 'IFIXES', jcid: 'JCID',
  jitongxue: 'JTX', jtx: 'JTX', kaisi: 'Kaisi', koocu: 'Koocu', korad: 'KORAD', lanrui: 'Lanrui', liulon: 'LiuLon',
  luowei: 'LUOWEI', maant: 'MaAnt', martview: 'Martview', mechanic: 'Mechanic', nexfort: 'Nexfort', 'oss team': 'OSS Team',
  qianli: 'Qianli', relife: 'Relife', rigol: 'RIGOL', soptop: 'SOPTOP', sugon: 'Sugon', sunshine: 'Sunshine',
  welsolo: 'Welsolo', youkiloon: 'Youkiloon',
};

/** Brands of the catalogue whose name there is not the maker's own. */
const CLEAN: Record<string, string> = {
  '2uul brand': '2UUL', 'liulon brand': 'LiuLon', 'akt brands': 'AKT', 'ego brand': 'EGO', 'mechanic stencil': 'Mechanic', rf4: 'RF4',
};

/** Entries of the catalogue's brand list that are not a brand. */
const PLACEHOLDERS = new Set(['', 'other', 'combo offer', 'refurbished', 'black stencil']);

const COPY = /\b(copy|duplicate|replica)\b/i;
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The maker, only when the product name starts with one we are sure of, names no second one and is not a copy. */
function makerInName(productName: string): string | undefined {
  if (COPY.test(productName)) return undefined;
  const name = ` ${tidy(productName).toLowerCase().replace(/^["' -]+/, '').replace(/[^a-z0-9]+/g, ' ')} `;
  const found = Object.keys(MAKERS).filter((word) => name.includes(` ${word} `));
  const first = found.find((word) => name.startsWith(` ${word} `));
  return first && new Set(found.map((word) => MAKERS[word])).size === 1 ? MAKERS[first] : undefined;
}

/** `listed` is the catalogue's brand. No answer means: send no brand at all. */
export function schemaBrand(listed: string | null | undefined, productName: string): string | undefined {
  const brand = tidy(listed ?? '');
  const key = brand.toLowerCase();
  return PLACEHOLDERS.has(key) ? makerInName(productName ?? '') : CLEAN[key] ?? brand;
}
