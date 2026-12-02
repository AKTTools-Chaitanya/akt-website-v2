import { describe, expect, it } from 'vitest';
import { isEmptyBrowse, parseCatalogParams } from '../query';

const P = (sp: Record<string, string | string[] | undefined>) => parseCatalogParams(sp);

describe('isEmptyBrowse (ED-1 redirect guard)', () => {
  it('is TRUE for a bare browse (no q, no filters) — would redirect to /categories', () => {
    expect(isEmptyBrowse(P({}))).toBe(true);
  });

  it('is TRUE for sort-only links (Best sellers / Today\'s deals legacy URLs) — empty query cannot sort into results', () => {
    expect(isEmptyBrowse(P({ sort: 'discount' }))).toBe(true);
    expect(isEmptyBrowse(P({ sort: 'newest' }))).toBe(true);
  });

  it('is FALSE for a real text query', () => {
    expect(isEmptyBrowse(P({ q: 'solder' }))).toBe(false);
  });

  it('is FALSE when a brand / category / in-stock refinement is present (these pin the listing)', () => {
    expect(isEmptyBrowse(P({ brand: 'Relife' }))).toBe(false);
    expect(isEmptyBrowse(P({ category: 'Mobile Screwdriver Sets' }))).toBe(false);
    expect(isEmptyBrowse(P({ instock: '1' }))).toBe(false);
  });
});
