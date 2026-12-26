import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getDocuments } = vi.hoisted(() => ({ getDocuments: vi.fn() }));
vi.mock('meilisearch', () => ({ MeiliSearch: class { index() { return { getDocuments }; } } }));

import { getAllProductSlugs } from '../search';

const page = (n: number, total: number) => ({ results: Array.from({ length: n }, (_, i) => ({ pro_url: `p-${i}` })), total });

describe('reading every product from the search index', () => {
  beforeEach(() => getDocuments.mockReset());

  it('reads page after page until it has them all', async () => {
    getDocuments.mockResolvedValueOnce(page(1000, 1500)).mockResolvedValueOnce(page(500, 1500));
    expect(await getAllProductSlugs()).toHaveLength(1500);
  });

  it('fails rather than return a short list', async () => {
    getDocuments.mockResolvedValueOnce(page(1000, 2500)).mockResolvedValueOnce(page(500, 2500));
    await expect(getAllProductSlugs()).rejects.toThrow('only 1500');
  });
});
