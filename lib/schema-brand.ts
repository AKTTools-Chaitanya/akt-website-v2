/**
 * The brand of a product for Google's hidden page data (JSON-LD) only. What customers see keeps the catalogue's
 * own brand. The file for Google Merchant Center has its own list on the server and can differ for some products.
 */

/** Makers we are sure of: first word(s) of a product name, in small letters, and the name to send. Add new ones here. */
export const MAKERS: Record<string, string> = {
  '2uul': '2UUL', aisilin: 'AISILIN', akt: 'AKT', amaoe: 'Amaoe', baku: 'Baku', 'borneo schematics': 'Borneo Schematics',
  'cheetah tool': 'Cheetah Tool', creationspace: 'CREATIONSPACE', ego: 'EGO', falcon: 'FALCON', goot: 'goot', hebide: 'HEBIDE',
  ifixes: 'IFIXES', isoft: 'iSOFT', jcid: 'JCID', jitongxue: 'JTX', jtx: 'JTX', jxkj: 'JXKJ', jyd: 'JYD', kaisi: 'Kaisi',
  kobo: 'KoBo', koocu: 'Koocu', korad: 'KORAD', lanrui: 'Lanrui', liulon: 'LiuLon', luowei: 'LUOWEI', maant: 'MaAnt',
  martview: 'Martview',
  'max gold': 'MAX GOLD', // not "max" alone: names like "MAX 77849" are chips
  mechanic: 'Mechanic', nbl: 'NBL', nexfort: 'Nexfort', 'oss team': 'OSS Team', pragmafix: 'Pragmafix', qianli: 'Qianli',
  relife: 'Relife', rigol: 'RIGOL', sj: 'SJ', soptop: 'SOPTOP', sugon: 'Sugon', sunshine: 'Sunshine', tbk: 'TBK', toni: 'TONI',
  tuoli: 'TUOLI', umt: 'UMT', welsolo: 'Welsolo', wemon: 'WEMON', wuxinji: 'WUXINJI', ycs: 'YCS', youkiloon: 'Youkiloon',
  zhanlida: 'ZHANLIDA',
};

/** Brands of the catalogue whose name there is not the maker's own. */
const CLEAN: Record<string, string> = {
  '2uul brand': '2UUL', 'liulon brand': 'LiuLon', 'akt brands': 'AKT', 'ego brand': 'EGO', 'mechanic stencil': 'Mechanic', rf4: 'RF4',
};

/** Entries of the catalogue's brand list that are not a brand. */
const PLACEHOLDERS = new Set(['', 'other', 'combo offer', 'refurbished', 'black stencil']);

/** Stencils named after both makers are sent as Amaoe; for the AD series and the 11/PRO/MAX no brand is sent. */
const TWO_NAME_STENCIL = /^mechanic amaoe /;
const NO_BRAND_STENCIL = /^mechanic amaoe (ad\d|11 pro max )/;

/** A chip, not the maker UMT: "UMT 9620 IC". */
const CHIP = /^umt \d{3}/;

const COPY = /\b(copy|duplicate|replica)\b/i;
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Small letters and single spaces only, so that whole words can be compared. */
const words = (s: string) => `${s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** The maker, only when the product name starts with one we are sure of, names no second one and is not a copy. */
function makerInName(productName: string): string | undefined {
  if (COPY.test(productName)) return undefined;
  const name = words(productName);
  if (CHIP.test(name)) return undefined;
  if (TWO_NAME_STENCIL.test(name)) return NO_BRAND_STENCIL.test(name) ? undefined : 'Amaoe';
  const found = Object.keys(MAKERS).filter((word) => ` ${name}`.includes(` ${word} `));
  const first = found.find((word) => name.startsWith(`${word} `));
  return first && new Set(found.map((word) => MAKERS[word])).size === 1 ? MAKERS[first] : undefined;
}

/** `listed` is the catalogue's brand. No answer means: send no brand at all. */
export function schemaBrand(listed: string | null | undefined, productName: string): string | undefined {
  const name = productName ?? '';
  const brand = tidy(listed ?? '');
  const key = brand.toLowerCase();
  if (PLACEHOLDERS.has(key)) return makerInName(name);
  const clean = CLEAN[key] ?? brand;
  return clean === 'Mechanic' && TWO_NAME_STENCIL.test(words(name)) ? makerInName(name) : clean;
}
