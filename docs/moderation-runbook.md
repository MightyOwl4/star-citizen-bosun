# Moderation runbook — user-shared content

What to do when someone reports a share link carrying content that
shouldn't be public (offensive text, impersonation, scams). Scope:
the two public surfaces, lens shares (`/l/:slug`, table `lens_shares`)
and ship shares (`/s/:slug`, table `fleet_share`). Reports arrive in
the [support Discord](https://discord.gg/T8fceZxsze); the terms page's
"Shared content" clause is the policy being enforced.

**The comfortable path is the local admin console** (`admin/` —
`docker compose up` with DATABASE_URL exported, see its README): every
action below is a button there, with user search and share listings
around it. The raw SQL stays here as the fallback and the reference
for what the buttons do.

All actions below run against hosted **prod** with the usual drill —
never echo the URL:

```sh
export DATABASE_URL="$(sed -n 's/^DATABASE_URL=//p' .env.hosted | tr -d '\r')"
docker run -i --rm -e DATABASE_URL postgres:16-alpine \
  sh -c 'psql "$DATABASE_URL"' < action.sql
```

## Kill one lens share link (instant)

Hard delete is the designed revocation — slugs are never reused, the
public page immediately answers "no shared list at this link":

```sql
-- look first
select id, user_id, name, description, created_at
from lens_shares where slug = '<slug>';

delete from lens_shares where slug = '<slug>';
```

The user-written text on a lens share is `name` and `description`
(the note to visitors), plus `discord_name` (their Discord identity,
not free text).

## Kill one ship share link (instant)

Ship shares revoke by tombstone (00052): drop the payload, stamp
`revoked_at` — the page then says "no longer shared":

```sql
select user_id, vehicle_uuid, created_at
from fleet_share where slug = '<slug>';

update fleet_share
set payload = null, revoked_at = now()
where slug = '<slug>';
```

The user-written text on a ship share is the loadout's title inside
the payload.

## Survey an account's shares

When one bad link suggests more:

```sql
select slug, name, description, live, one_off, created_at
from lens_shares where user_id = '<user_id>';

select slug, revoked_at, created_at
from fleet_share where user_id = '<user_id>';
```

Bulk kill: `delete from lens_shares where user_id = '<user_id>';` and
the tombstone update with the same predicate on `fleet_share`.

## Repeat offenders — remove the account

The product's entire moderation policy (per /terms): accounts abusing
the service may be removed. The user-facing `delete_account()` RPC is
auth.uid()-scoped (00018) and only ever deletes the caller — the admin
path is the same four deletes it performs (00117), run directly and in
this order:

```sql
begin;
delete from public.wishlist_entries where user_id = '<user_id>';  -- before their presets (00060 guard)
delete from public.users where id = '<user_id>';                  -- cascades all data
delete from public.holding_changes where user_id = '<user_id>';   -- after: the cascade writes to it
delete from auth.users where id = '<user_id>';                    -- the identity itself
commit;
```

The admin console's delete button runs exactly this. It takes
`lens_shares` and `fleet_share` rows with it.

Do NOT delete the user in the Supabase dashboard (Authentication →
Users) instead: `public.users` has no foreign key to `auth.users`, so
that removes the sign-in and leaves every row of data behind (audit
2026-12-18, F-09).

## What we deliberately do NOT do

Decided 2026-10-24, do not re-litigate: no profanity filters, no LLM
screening, no approval queues, no extra rate limits. The surfaces are
unenumerable slugs (no discovery), React-escaped text (no injection),
digits-only `discord_id` (no link smuggling), `X-Robots-Tag: noindex`
on `/l/*` and `/s/*` (no search residue). Moderation is reactive:
a report, a delete, done.

## Still pending

Nothing — the pack is complete.

- ~~48h post-registration cooldown before an account may create share
  links~~ — DONE 2026-11-03 (00077): a `BEFORE INSERT` trigger on
  `fleet_share` and `lens_shares` (org lens links ride the latter)
  raises a user-facing error while `auth.users.created_at` is younger
  than 48 hours. DB-enforced; the web app surfaces the message
  verbatim. Reviewed in the rls-audit SECDEF whitelist.
