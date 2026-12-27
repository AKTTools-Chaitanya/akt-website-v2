import type { Product } from './types';

/**
 * Country of origin for the product page. The owner confirmed (27 Dec 2026) that the products are made in
 * China. Where that is not certain we say nothing: a missing row is better than a wrong country.
 */
export const DEFAULT_ORIGIN = 'China';

/** The team's answers for single products (27 Dec 2026). These win over every rule below. */
const CONFIRMED_ORIGIN = new Map([[7862, 'India'], [11164, 'India'], [11165, 'India'], [31, 'China'], [1849, 'China']]);

/** Bought from sellers in India, so AKT is not their importer: never show the importer row. */
const NOT_IMPORTED_BY_AKT = new Set([30, 31, 1849, 1946, 7862, 11164, 11165]);

/** No row for these: 30 and 1946 come from China per the team but their own pages say Japan (to settle),
 *  12844 says India, 13264 is a digital licence,
 *  3746 and 11419 say "made by … America's leading supplier" (team to confirm),
 *  3044 says "Established Indian brand", 195 is the small size of 2998, which says India. */
const NO_ORIGIN_ROW = new Set([30, 1946, 12844, 13264, 3746, 11419, 3044, 195]);

/** AKT's own products: some say "100% Indian Production", and we do not know about the rest. */
const AKT_BRAND_ID = 1;
const AKT_NAME = /\bakt(?![a-z])|\bakttools\b/i;

/** Subcategory "Software Activation Codes": codes and licences, nothing physical. */
const ACTIVATION_CODES_SCAT = 55;

const CHINA = /\b(china|chinese|p\.?r\.?c)\b/i;
const OTHER_COUNTRY =
  /\b(india|indian|japan|japanese|germany|german|korea|korean|taiwan|taiwanese|hong ?kong|usa|u\.s\.a?|united states|america|american|uk|united kingdom|england|italy|italian|france|french|switzerland|swiss|spain|poland|netherlands|sweden|austria|czech|turkey|russia|ukraine|israel|singapore|malaysia|thailand|vietnam|indonesia|philippines|bangladesh|pakistan|sri lanka|nepal|dubai|uae|brazil|mexico|canada|australia)\b/i;

/** "Country of origin", "Made in" and the like, as a table label or at the start of a line. */
const ORIGIN_LABEL = /^(country of (origin|manufactur\w*)|origin|country|made in|manufactured in)$/i;
const ORIGIN_PHRASE = /\b(?:country of (?:origin|manufactur\w*)|made in|manufactured in|assembled in|imported from|product of|origin)\b[\s:|–-]*(.{0,30})/gi;
/** "Indian production" and the like. Not "Indian market", "across India" or "Indian plug". */
const INDIAN_MADE = /\bindian[\s-]+(production|brand|made|manufacturer)s?\b/i;
const PLACEHOLDER = /\b(verify|specified|confirm|unknown|varies|mentioned|available|applicable|n\/?a|tbd|tba)\b|\bnot (confirmed|provided|verified)\b|\b(refer|check)\b.*\bpackag|^[\s.–-]*$/i;

const plain = (html: unknown) =>
  String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;|\u00a0/gi, ' ').replace(/\s+/g, ' ');

function namesOtherCountry(p: Product): boolean {
  // In a name, "Indian plug" is the plug's shape, not where it is made; UK/US are tip and plug types.
  const name = plain(p.pro_name).replace(/\bindian plug\b/gi, '').replace(/\b(uk|usa)\b/gi, '');
  if (OTHER_COUNTRY.test(name)) return true;
  const text = `${plain(p.pro_short_description)} . ${plain(p.pro_description)}`;
  if (INDIAN_MADE.test(text)) return true;
  return [...text.matchAll(ORIGIN_PHRASE)].some((m) => OTHER_COUNTRY.test(m[1] ?? ''));
}

function isDigital(p: Product): boolean {
  if (Number(p.scat_id) === ACTIVATION_CODES_SCAT) return true;
  const name = String(p.pro_name ?? '');
  // "Battery Activation Board" and "Dongle With 1 Year Activation" are things we ship.
  return /\b(activation|activate|licen[cs]e|renew(al)?)\b/i.test(name) && !/\b(board|bourd|panel|dongle|box|cable|tester)\b/i.test(name);
}

/** AKT's own product, by brand or by name ("AKT2600", "AKT-V4"). */
function isAktOwn(p: Product): boolean {
  return Number(p.brand_id) === AKT_BRAND_ID || AKT_NAME.test(String(p.pro_name ?? ''));
}

/** The country to show, or null when we should not state one. */
export function countryOfOrigin(p: Product): string | null {
  const confirmed = CONFIRMED_ORIGIN.get(Number(p.pro_id));
  if (confirmed) return confirmed;
  return NO_ORIGIN_ROW.has(Number(p.pro_id)) || isAktOwn(p) || isDigital(p) || namesOtherCountry(p) ? null : DEFAULT_ORIGIN;
}

/** The importer row's text, or null: details not filled in yet, no origin row, or not imported by AKT. */
export function importerText(p: Product, importer: { name: string; address: string }): string | null {
  if (!importer.name || !importer.address || NOT_IMPORTED_BY_AKT.has(Number(p.pro_id)) || !countryOfOrigin(p)) return null;
  return `${importer.name}, ${importer.address}`;
}

/** An origin row that only says "Not specified" / "Please verify…". A row naming any country is never one. */
export function isOriginPlaceholder(label: string, value: string): boolean {
  return ORIGIN_LABEL.test(label.replace(/[\s:]+$/, '').trim()) && !CHINA.test(value) && !OTHER_COUNTRY.test(value) && PLACEHOLDER.test(value);
}
