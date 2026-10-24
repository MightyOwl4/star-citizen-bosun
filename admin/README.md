# Bosun admin console

A **local-only** moderation and ops panel: the
[runbook](../docs/moderation-runbook.md) as buttons. It talks to the
database directly with the owner's own `DATABASE_URL`, so there is no
auth, no roles, nothing deployable about it — the compose file binds
both ports to 127.0.0.1 and it must stay that way.

## Run

```sh
cd admin
export DATABASE_URL="$(sed -n 's/^DATABASE_URL=//p' ../tools/data-sync/.env.hosted | tr -d '\r')"  # prod
# or ../tools/data-sync/.env.dev for the dev database
docker compose up
```

UI: <http://localhost:8701> (api on :8700). The banner names the host
and database you are pointed at — read it before clicking anything red.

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
docker compose run --rm admin sh -c "npm install && npx tsc -b"
```
