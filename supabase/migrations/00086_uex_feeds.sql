-- 00086 (045): a UEX marketplace listing fed by a lens line. UEX added
-- POST marketplace_listings_stock on 2026-11-19 (whole stock, 0 = sold
-- out, retries safe), so the one hand step left in the lens → UEX ad
-- flow — the stock counter — can follow the lens's release.
--
-- Two tables and one trust rule:
--   · uex_accounts — the player's UEX secret key, ENCRYPTED by the
--     relay edge function (AES-256-GCM under its own secret; the
--     harbor watch inherits the same secret later). Written by the
--     relay only (service role); a client may read the row WITHOUT
--     the key column and may delete it ("forget").
--   · uex_feeds — the tie between a lens line (subject, quality,
--     unit) and a listing. The owner's client writes what it WANTS
--     the stock to be (Tier 1: exposure stays client-computed, 037);
--     the pusher — the relay today, the daemon later — writes what
--     it PUSHED and any UEX error. Column-scoped UPDATE keeps the two
--     halves apart.

create table uex_accounts (
  user_id uuid primary key references users (id) on delete cascade,
  -- 'v1.<iv>.<ciphertext>' base64url, never the plaintext
  secret_key_enc text not null check (char_length(secret_key_enc) between 20 and 200),
  uex_user_id integer,
  uex_username text check (char_length(uex_username) <= 80),
  -- 'ok' or the UEX status the last check/push answered with
  status text not null default 'ok' check (char_length(status) <= 40),
  checked_at timestamptz not null default now(),
  -- the per-player daily push cap, kept by the relay
  pushes_day date,
  pushes_today integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table uex_accounts enable row level security;
create policy "own rows" on uex_accounts
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
-- the key column is the relay's alone: no SELECT on it, no INSERT or
-- UPDATE at all from clients
grant select (user_id, uex_user_id, uex_username, status, checked_at,
              pushes_day, pushes_today, created_at, updated_at)
  on uex_accounts to authenticated;
grant delete on uex_accounts to authenticated;

create table uex_feeds (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references users (id) on delete cascade,
  lens_id bigint not null references lenses (id) on delete cascade,
  -- the lens line: material (today) or item (when stash lines join)
  subject_uuid uuid not null,
  quality integer check (quality between 0 and 1000),
  unit text not null check (unit in ('scu', 'count')),
  -- the UEX side, as the public lookup showed it at tie time (the
  -- client refreshes title/unit/quality/expiry on later lookups)
  listing_id integer not null check (listing_id > 0),
  listing_slug text check (char_length(listing_slug) <= 120),
  listing_title text check (char_length(listing_title) <= 160),
  listing_unit text check (char_length(listing_unit) <= 20),
  listing_quality integer,
  listing_expires timestamptz,
  -- what the pushed integer counts
  measure text not null check (measure in ('scu', 'boxes', 'pieces')),
  -- the owner's client: the stock it wants the listing to show
  wanted_stock integer check (wanted_stock >= 0),
  wanted_at timestamptz,
  -- the pusher: what UEX last accepted, or why it refused
  pushed_stock integer,
  pushed_at timestamptz,
  error text check (char_length(error) <= 80),
  created_at timestamptz not null default now(),
  -- a listing is fed by at most one line
  unique (user_id, listing_id)
);
-- …and a line feeds at most one listing (null quality counts as one)
create unique index uex_feeds_one_per_line
  on uex_feeds (lens_id, subject_uuid, coalesce(quality, -1), unit);
create index uex_feeds_by_user on uex_feeds (user_id);

alter table uex_feeds enable row level security;
create policy "own rows" on uex_feeds
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from lenses l
                 where l.id = lens_id and l.user_id = (select auth.uid()))
  );
grant select, insert, delete on uex_feeds to authenticated;
-- the client's half of the row only; pushed_* and error are the pusher's
grant update (measure, wanted_stock, wanted_at,
              listing_title, listing_unit, listing_quality, listing_expires)
  on uex_feeds to authenticated;

create trigger uex_feeds_cap before insert on uex_feeds
  for each row execute function assert_row_cap('user_id', '50', 'Feed cap reached: up to fifty UEX feeds per account.');
