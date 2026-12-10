import { defineConfig } from '@playwright/test';

/**
 * Phase-C browser regression. Uses the BUNDLED chromium (no `channel: 'chrome'`, which would need a
 * system Google Chrome). The dev server is started with the backend pointed at a dead local port, so
 * the data-independent dimensions (SSR shell, SEO/meta, hydration, responsive layout, consent, nav,
 * cookies) run hermetically and deterministically — the app degrades gracefully to an empty catalogue
 * on a backend miss by design. Data-dependent flows (cart/checkout/resume) are tagged @staging and
 * run only against a real staging backend (see test/browser/README.md).
 */
const PORT = Number(process.env.PW_PORT ?? 3100);

export default defineConfig({
  testDir: './test/browser',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { browserName: 'chromium', viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    // API_BASE_URL → a dead port so backend fetches fail fast and the app degrades gracefully (hermetic).
    // Override it (and drop --grep-invert @staging) to run the @staging flows against a real backend.
    command: `API_BASE_URL=${process.env.API_BASE_URL ?? 'http://127.0.0.1:9'} npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
