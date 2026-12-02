# Deployment & configuration requirements

The website is a Next.js BFF over the existing shared New-App react-api. It introduces no backend of
its own. Set these environment variables per environment (see `.env.example` for the full list).

## Required in production

| Variable | Requirement |
|---|---|
| `AUTH_COOKIE_SECRET` | **Mandatory.** A real secret, **≥ 16 chars**, and **not** the dev fallback `dev-only-insecure-secret`. Generate with `openssl rand -hex 32`. |
| `API_BASE_URL` | The production react-api origin (`https://akinfotools.com`). |
| `API_READ_ONLY` | `false` (or unset) in an environment that must place orders; `true` only for read-only catalog work. |
| `API_ALLOW_SELF_SIGNED` | **Unset / false** in production (prod has a valid cert). `true` only for the self-signed staging cert. |
| `COOKIE_SECURE` | Leave unset (defaults to `Secure` in a production build). Set explicitly only from trusted **server** config, never from a browser-supplied `X-Forwarded-Proto`. |
| `NEXT_PUBLIC_INDEXABLE` | `true` only on the public production deployment. |

## AUTH_COOKIE_SECRET — fail-closed behaviour (F1)

The signed checkout-identity cookie is the ownership gate for the auth-exempt payment-status read.
To prevent a forgeable identity, `lib/checkout-identity.ts` **fails closed** when no real secret is
configured in production:

- If `AUTH_COOKIE_SECRET` is **missing / empty / too short / equal to the dev fallback** while
  `NODE_ENV === 'production'`, the app **does not sign and does not trust** any checkout identity. A
  clear one-line error is logged (the secret itself is never logged).
- Consequence of a misconfiguration: order resume and the payment-status ownership gate are
  **unavailable** (they deny), rather than operating on a cookie that anyone could forge. Checkout
  placement still works, but without cross-request identity persistence.
- Outside production (`NODE_ENV !== 'production'`), an explicit dev-only fallback is used so local and
  staging development keep working.

Rotating the secret invalidates existing identity cookies (customers simply get a fresh basket
identity on their next checkout action) — this is safe and expected.
