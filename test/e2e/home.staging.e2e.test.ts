/**
 * LIVE contract test for Website V2's server-driven Home against STAGING (never production).
 * Runs ONLY with AKT_E2E=1; otherwise the whole block is skipped (no network in a normal run).
 *
 * It drives the SAME adapter the SSR homepage uses — `lib/home.ts getHomeView` — against the shared
 * react-api, proving Website V2 reads the shared backend's home contract exactly as the New App does
 * (mirrors the New App's test/e2e/home.staging.e2e.test.ts). Read-only, public, no token, no writes.
 *
 *   API_BASE_URL=https://<staging-host> AKT_E2E=1 npx vitest run --project e2e
 */
import { describe, it, expect } from 'vitest';
import { getHomeView } from '@/lib/home';

const d = process.env.AKT_E2E === '1' ? describe : describe.skip;

d('Home against staging (V2 adapter → shared react-api)', () => {
  it('returns normalized sections; every product rail carries server-priced, linkable items', async () => {
    const view = await getHomeView();
    expect(Array.isArray(view.sections)).toBe(true);
    expect(view.sections.length).toBeGreaterThan(0);

    for (const rail of view.sections.filter((s) => s.kind === 'products')) {
      for (const p of rail.products ?? []) {
        expect(Number(p.pro_id)).toBeGreaterThan(0);
        expect(String(p.pro_url).length).toBeGreaterThan(0);
        // The price is the server's; the card must have one to show.
        expect(Number(p.pro_discounted_price) > 0 || Number(p.pro_actual_price) > 0).toBe(true);
      }
    }
  });

  it('never leaks a personalised section into the anonymous home, and the hero (if any) links INTERNALLY', async () => {
    const view = await getHomeView();
    expect(view.sections.every((s) => s.personalised !== true)).toBe(true);
    if (view.hero) {
      expect(String(view.hero.image).length).toBeGreaterThan(0);
      // Hero href is a resolved internal path or undefined — never a raw external URL (sanitisation).
      if (view.hero.href) expect(view.hero.href.startsWith('/')).toBe(true);
    }
  });
});
