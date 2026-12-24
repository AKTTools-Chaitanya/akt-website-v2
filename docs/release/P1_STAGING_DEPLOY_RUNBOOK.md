# P1 cart-clear — staging deploy runbook (`fix/cart-clear-on-paid`)

Prepared 2026-12-20. **Staging only. The KVM8 box `82.112.236.237` also hosts production — this deploy is container-scoped and must stay so.**

- **Branch:** `fix/cart-clear-on-paid` (pushed) · **commit** `a491b7d`
- **Image:** `ghcr.io/akttools-chaitanya/akt-website-v2:sha-a491b7d` (built by Actions run 50635221169)
- **Target:** `aktv2-web` container on the CloudPanel KVM8 box, served at `https://v2.mrtechnobaba.co.in`

> This deploys **one feature image to the `web` container only**. It deliberately **deviates from the CI `deploy` job**, which runs `docker compose ... up -d --remove-orphans` — forbidden here because `--remove-orphans` would delete production's own containers on this shared box. We touch only `web`.

---

## 1. Build the image — DONE (CI)
`gh workflow run deploy.yml --ref fix/cart-clear-on-paid` was triggered → the `build-and-push` job builds and pushes `sha-a491b7d` to GHCR with the correct staging build-args (`NEXT_PUBLIC_INDEXABLE=false`, Cashfree **sandbox**, staging origin). The run's `deploy` job fails/pends on the unset SSH secrets **by design — do not approve it**; only the image matters.

Confirm the tag exists before deploying:
```bash
gh api /users/AKTTools-Chaitanya/packages/container/akt-website-v2/versions --jq '.[].metadata.container.tags[]' | grep sha-a491b7d
```

## 2. Deploy on the box (manual SSH) — needs your go-ahead
SSH to the KVM8 box as the deploy user, then:

```bash
cd /opt/akt-website-v2

# a) Authenticate to GHCR (PAT with read:packages)
echo "$GHCR_TOKEN" | docker login ghcr.io -u <gh-user> --password-stdin

# b) Pull the exact feature image by sha (not :latest)
docker compose -f docker-compose.yml -f docker-compose.prod.yml pull web 2>/dev/null; \
docker pull ghcr.io/akttools-chaitanya/akt-website-v2:sha-a491b7d

# c) Pin ONLY the web service to that sha via an override file (leaves GHCR :latest and the
#    server's current :latest image untouched, so rollback is just deleting this file).
cat > /opt/akt-website-v2/docker-compose.deploy.yml <<'YAML'
services:
  web:
    image: ghcr.io/akttools-chaitanya/akt-website-v2:sha-a491b7d
YAML

# d) Recreate the web container ONLY — never meilisearch, never --remove-orphans
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.deploy.yml \
  up -d --no-deps --force-recreate web

# e) Health check
curl -I http://127.0.0.1:3000        # expect HTTP/1.1 200 OK
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps web   # expect running
```
Then open `https://v2.mrtechnobaba.co.in/cart` in the browser.

### Must NOT do
- ❌ `--remove-orphans` (deletes production's containers on this shared box)
- ❌ any `up` without `--no-deps web` (would recreate the shared `aktv2-meili`, read by production search)
- ❌ `scripts/reindex.mjs` / any reindex (shared prod `products` index; indexing is never part of a deploy)

## 3. Rollback (instant)
```bash
rm -f /opt/akt-website-v2/docker-compose.deploy.yml
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --no-deps --force-recreate web
```
This recreates `web` from the server's existing `:latest` (the current main image). The next `main` deploy also supersedes the feature image automatically.

---

## 4. The E2E verification (human — the step I cannot do)
Once `web` is on `sha-a491b7d`:
1. Open `https://v2.mrtechnobaba.co.in`, sign in (test account **9693127455** / OTP **123456**), add items past ₹699.
2. Checkout → complete **one Cashfree SANDBOX payment** (UPI simulator). *You must do this — I'm barred from entering payment details, even sandbox.*
3. **PASS:** the order shows **Confirmed** AND the cart badge drops to **0** (cart empties).
4. **Negative check:** start another checkout and **cancel/fail** the payment → the cart must stay **intact** (no clear on a non-PAID outcome).
5. Also confirm a resumed/ACTIVE order still shows its items (retry path preserved).

Report the badge count + order status after each; that closes the one blocker the unit tests can't.
