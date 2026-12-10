# Website V2 — live-staging HTTP contract suite (Phase E)

These tests exercise Website V2's **own BFF adapters** (`lib/*.ts`) against the **shared react-api on
STAGING**, proving V2 reads/writes the shared backend contract the same way the New App does. They
mirror the New App's `test/e2e/*.staging.e2e.test.ts`.

## Safety

- **Staging only, never production.** Point `API_BASE_URL` at the staging react-api host.
- Every file self-gates on `AKT_E2E=1` (`describe.skip` otherwise), so a normal `npm test` run
  **discovers but skips** them — no network, no credentials, no writes.
- The committed tests here are **read-only, public** (home, catalog) — no token, no mutations.
- Secrets (tokens, OTPs) are read from env *commands* and never logged, same as the New App.

## Run

```bash
# read-only staging contract (no credentials)
API_BASE_URL=https://<staging-host> AKT_E2E=1 npx vitest run --project e2e
```

## Files

| File | Adapter under test | Asserts |
|---|---|---|
| `home.staging.e2e.test.ts` | `lib/home.ts getHomeView` | normalized sections; product rails carry server-priced, linkable items; no personalised leak; hero links internally |
| `catalog.staging.e2e.test.ts` | `lib/api.ts getProducts` / `getProductBySlug` | listing returns server-priced linkable items; slug round-trips to the same product |

## Adding authenticated contract tests (cart / orders / checkout)

Follow the New App's pattern: take a throwaway **staging** customer, read its token/OTP from the
staging DB through a read-only command, and pass it via env — never hard-code or log it:

```bash
API_BASE_URL=https://<staging-host> \
AKT_E2E=1 \
AKT_E2E_TOKEN_CMD='ssh … php7.1 …/sq.php "SELECT app_access_token …"' \
npx vitest run --project e2e
```

Checkout/payment contract tests must use the **Cashfree sandbox** only (never live keys), consistent
with the Phase-2 boundaries.
