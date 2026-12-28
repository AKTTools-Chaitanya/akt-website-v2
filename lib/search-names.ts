import type { NormalizedSection } from './home';

/** How many names each Hot Selling list gives to the moving search text. */
const TAKE = [
  ['hot_selling_tools', 4],
  ['hot_selling_spare', 3],
  ['hot_selling_stencil', 3],
] as const;
const MAX = 32;

/** A product name short enough for the search box: no "-Copy" ending, cut at a word. */
export function shortName(name: string): string {
  let s = name.replace(/\s+/g, ' ').trim().replace(/[\s_-]+copy(\s*\(?\d+\)?)?$/i, '');
  if (s.length > MAX) {
    const cut = s.slice(0, MAX + 1);
    s = cut.includes(' ') ? cut.slice(0, cut.lastIndexOf(' ')) : s.slice(0, MAX);
  }
  if (s.lastIndexOf('(') > s.lastIndexOf(')')) s = s.slice(0, s.lastIndexOf('('));
  return s.replace(/(\s+(for|with|and|of|in|to|by|the)|[\s,;:/&+(-]+)+$/i, '');
}

/** The words that tell two products apart; sizes and model numbers only count when little else is left. */
function words(name: string): Set<string> {
  const all = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const plain = all.filter((w) => w.length > 1 && !/\d/.test(w));
  return new Set(plain.length > 1 ? plain : all);
}
function alike(a: string, b: string): boolean {
  const x = words(a);
  const y = words(b);
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared / Math.min(x.size, y.size) >= 0.75;
}

/** The names the search box types, from the Hot Selling lists on this home page, best seller first. */
export function searchNames(sections: NormalizedSection[]): string[] {
  const out: string[] = [];
  for (const [key, take] of TAKE) {
    let left: number = take;
    for (const p of sections.find((s) => s.key === key)?.products ?? []) {
      if (!left) break;
      const name = shortName(p.pro_name ?? '');
      if (!name || out.some((o) => alike(o, name))) continue;
      out.push(name);
      left--;
    }
  }
  return out;
}
