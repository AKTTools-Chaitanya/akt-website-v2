# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci --prefer-offline --no-audit --no-fund

COPY . .

# NEXT_PUBLIC_* are inlined into the client bundle at BUILD time, so they must be present
# here (passed via --build-arg from the workflow / docker compose build args). The private
# server env (MEILI_*, AUTH_COOKIE_SECRET) is read at RUNTIME, not baked in.
ARG NEXT_PUBLIC_SITE_URL
# Analytics tag IDs (old-site parity: GA4 + Meta Pixel, every visitor, no consent gate). Set ONLY on the
# public apex build; left empty on staging (V2) and V3 so test traffic never reaches the live accounts.
ARG NEXT_PUBLIC_GA4_ID
ARG NEXT_PUBLIC_META_PIXEL_ID
ARG NEXT_PUBLIC_INDEXABLE
# Cashfree Web SDK environment selector ONLY (never a credential). Defaults to sandbox; a production
# deploy must set it to `production` explicitly. Keys live in the shared backend, never in the browser.
ARG NEXT_PUBLIC_CASHFREE_MODE=sandbox
# Look switches (lib/theme.ts), off by default: the card design, and the winter snow on top of it.
ARG NEXT_PUBLIC_UI_CARDS=false
ARG NEXT_PUBLIC_UI_SNOW=false
# The shop whose data fills the pages made at build time (home, categories, brands). Visitors see that copy
# until its first refresh, so a public build must name the live shop. The running container has its own value.
ARG API_BASE_URL=https://mrtechnobaba.co.in
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_GA4_ID=$NEXT_PUBLIC_GA4_ID \
    NEXT_PUBLIC_META_PIXEL_ID=$NEXT_PUBLIC_META_PIXEL_ID \
    NEXT_PUBLIC_INDEXABLE=$NEXT_PUBLIC_INDEXABLE \
    NEXT_PUBLIC_CASHFREE_MODE=$NEXT_PUBLIC_CASHFREE_MODE \
    NEXT_PUBLIC_UI_CARDS=$NEXT_PUBLIC_UI_CARDS \
    NEXT_PUBLIC_UI_SNOW=$NEXT_PUBLIC_UI_SNOW \
    API_BASE_URL=$API_BASE_URL

RUN if [ "$NEXT_PUBLIC_INDEXABLE" = "true" ] && [ "$API_BASE_URL" != "https://akinfotools.com" ]; then \
      echo "A public build needs --build-arg API_BASE_URL=https://akinfotools.com" >&2; exit 1; \
    fi
RUN npm run build

# ── Runtime stage ─────────────────────────────────────────────────────────────
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

# Slim standalone server + assets.
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
# Meilisearch (re)index script — its only dep (meilisearch) is traced into the standalone
# node_modules, so `node scripts/reindex.mjs` runs in-container with the compose-injected env.
COPY --from=builder /app/scripts ./scripts

RUN chown -R appuser:appgroup /app
USER appuser

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]
