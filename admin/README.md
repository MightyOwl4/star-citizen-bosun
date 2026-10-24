# Bosun admin console

A **local-only** moderation and ops panel: the
[runbook](../docs/moderation-runbook.md) as buttons. It talks to the
database directly with the owner's own `DATABASE_URL`, so there is no
auth, no roles, nothing deployable about it — the compose file binds
both ports to 127.0.0.1 and it must stay that way.

## Run

One-time setup: copy `.env.example` to `.env` and fill in both
connection strings (the same ones `tools/data-sync` keeps in its
`.env.hosted` / `.env.dev`); `ADMIN_DEFAULT_ENV` picks which one the
api boots on (dev unless said otherwise).

The admin is part of the repo-root compose stack (behind the local
nginx-proxy; run `certs/generate.sh` once per clone):

```sh
docker compose up          # at the repo root
```

UI: <https://admin.bosun.localhost> (the api never leaves the
container; the proxy binds 127.0.0.1 only). The banner is the status
light — **red, "PROD connected"** or **green, "DEV connected"** — with
a switch to flip environments at runtime. Read it before clicking
anything red.

## What it does

- **Overview** — totals (users, holdings, lenses, share links by mode,
  ship shares), signups per day (30d), holdings activity per day from
  the `holding_changes` ledger (14d).
- **Users** — list/search by handle or exact id; signup date, last
  login (`auth.users.last_sign_in_at`, hosted only), last activity
  (newest holdings write), holdings/share counts. Click through for the
  per-user page: per-table counts, every lens share link and ship
  share with status badges, and the runbook actions — kill one link,
  revoke one ship share, kill all shares, delete the account (type the
  handle to arm it; destructive buttons all take two clicks).

## Verify

```sh
docker compose run --rm admin sh -c "npm install && npx tsc -b"   # at the repo root
```
