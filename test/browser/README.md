# Website V2 — Playwright browser regression (Phase C)

Browser-level regression for the dimensions a jsdom component test cannot reach: real SSR + hydration,
responsive layout, cookies/consent, client navigation + history, and (against staging) cart persistence
and payment-return behaviour.

## Two modes

**Hermetic (default — no backend, no credentials).** The Playwright `webServer` starts `next dev` with
`API_BASE_URL` pointed at a dead port, so backend fetches fail fast and the app degrades to an empty
catalogue by design. This is deterministic and runs anywhere:

```bash
npx playwright test            # desktop + mobile projects
npx playwright test --project=desktop
```

Covers: SSR title/description/lang/JSON-LD, a11y `main` landmark, hydration (no mismatch error / uncaught
exception), **no horizontal overflow** at 1280 and 375, the **consent banner** (privacy-preserving default;
Decline persists across reload), client navigation + Back history, and a real **404** shell.

**Staging (data-dependent flows).** `staging-flows.spec.ts` is skipped unless pointed at a real backend:

```bash
API_BASE_URL=https://<staging-host> AKT_PW_STAGING=1 npx playwright test
```

Covers cart persistence across reload and the payment-return / visibility-return behaviour. Checkout and
payment steps must use the **Cashfree sandbox** only (never live keys), per the Phase-2 boundaries.

## Notes

- Uses the **bundled chromium** (no `channel: 'chrome'`), so no system Google Chrome is needed.
- Not part of `npm test` (vitest) — run it explicitly with `npx playwright test`.
- `reuseExistingServer` is on, so a dev server already on the port is reused.
