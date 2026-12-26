import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getDocuments } = vi.hoisted(() => ({ getDocuments: vi.fn() }));
vi.mock('meilisearch', () => ({ MeiliSearch: class { index() { return { getDocuments }; } } }));

import { getAllProductSlugs } from '../search';

const page = (n: number, total: number, from = 0) => ({
  results: Array.from({ length: n }, (_, i) => ({ pro_id: from + i, pro_url: `p-${from + i}` })),
  total,
});

describe('reading every product from the search index', () => {
  beforeEach(() => { getDocuments.mockReset(); });
  afterEach(() => vi.useRealTimers());

  it('reads page after page until it has them all', async () => {
    getDocuments.mockResolvedValueOnce(page(1000, 1500)).mockResolvedValueOnce(page(500, 1500, 1000));
    expect(await getAllProductSlugs()).toHaveLength(1500);
  });

  it('fails rather than return a short list', async () => {
    getDocuments.mockResolvedValueOnce(page(1000, 2500)).mockResolvedValueOnce(page(500, 2500, 1000));
    await expect(getAllProductSlugs()).rejects.toThrow('only 1500');
  });

  it('fails when the index was replaced halfway through', async () => {
    getDocuments.mockResolvedValueOnce(page(1000, 1500)).mockResolvedValueOnce(page(500, 1500, 700));
    await expect(getAllProductSlugs()).rejects.toThrow('changed while being read');
  });

  it('gives up when an answer never finishes', async () => {
    vi.useFakeTimers();
    getDocuments.mockReturnValue(new Promise(() => {}));
    const check = expect(getAllProductSlugs()).rejects.toThrow('took too long');
    await vi.advanceTimersByTimeAsync(20_000);
    await check;
  });
});
