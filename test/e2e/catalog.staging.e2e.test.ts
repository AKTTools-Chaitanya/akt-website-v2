/**
 * LIVE contract test for Website V2's catalog read path against STAGING (never production).
 * Runs ONLY with AKT_E2E=1 (else skipped). Drives `lib/api.ts` getProducts + getProductBySlug — the
 * same adapters the listing/PDP pages use — against the shared react-api (mirrors the New App's
 * test/e2e/search.staging.e2e.test.ts). Read-only, public, no token, no writes.
 *
 *   API_BASE_URL=https://<staging-host> AKT_E2E=1 npx vitest run --project e2e
 */
import { describe, it, expect } from 'vitest';
import { getProducts, getProductBySlug } from '@/lib/api';

const d = process.env.AKT_E2E === '1' ? describe : describe.skip;

d('Catalog against staging (V2 adapter → shared react-api)', () => {
  it('getProducts returns server-priced, linkable items', async () => {
    const products = await getProducts({ type: 'all', limit: 12 });
    expect(products.length).toBeGreaterThan(0);
    for (const p of products) {
      expect(String(p.pro_url).length).toBeGreaterThan(0);
      expect(Number(p.pro_id)).toBeGreaterThan(0);
    }
  });

  it('a listed product resolves by its slug — the detail round-trips to the SAME product', async () => {
    const [first] = await getProducts({ type: 'all', limit: 1 });
    expect(first).toBeTruthy();
    const detail = await getProductBySlug(String(first.pro_url));
    expect(detail?.product?.pro_url).toBe(first.pro_url);
    // Detail prices are the server's; the slug is stable identity, not a price.
    expect(Number(detail?.product?.pro_discounted_price) >= 0).toBe(true);
  });
});
