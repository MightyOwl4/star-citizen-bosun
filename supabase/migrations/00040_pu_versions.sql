-- 016 Patch feed: every LIVE version the poller has ever seen — an
-- append-only history (user call 2026-08-13: keep the rollout
-- history, ignore PTU). The newest row IS the current patch; seen_at
-- dates the rollout, so the app can say how long a patch has been
-- live and date patch boundaries. Polled hourly from the public UEX
-- game_versions endpoint by a GitHub Actions job (curl → psql
-- insert-if-new — see .github/workflows/pu-version.yml). The web
-- client reads THIS table, never UEX directly: the browser talks to
-- nothing but Supabase (+ Sentry/auth), and visitor IPs stay out of
-- third-party logs.
--
-- Writes ride the sync credential like every synced table
-- (bosun_sync role when 001/T21 lands).

create table pu_versions (
  -- the short LIVE version ("4.10") — patch identity, not build string
  version text primary key,
  -- when the poller first saw it live (seed rows: when seeded)
  seen_at timestamptz not null default now()
);

alter table pu_versions enable row level security;
create policy "public read" on pu_versions for select using (true);
