-- Integrations (feature 010): per-user external-tool connections,
-- SCMDB Sync Sink first. A row is created on first enable and KEPT on
-- disable — row existence is the "ever used" signal that silences the
-- promo panel forever. sink_token is the capability secret inside the
-- user's personal sink URL (the edge function resolves it to a user).

create table integrations (
  user_id uuid not null references users (id) on delete cascade,
  kind text not null check (kind in ('scmdb')),
  enabled boolean not null default true,
  sink_token text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);

-- Delivery is fire-and-forget and may duplicate or reorder — every
-- accepted event is remembered by id for dedupe. Service-role only
-- (the edge function); clients have no business here.
create table integration_events (
  event_id text primary key,
  user_id uuid not null references users (id) on delete cascade,
  kind text not null,
  event text not null,
  ts bigint not null,
  received_at timestamptz not null default now()
);

-- ============================================================ RLS ===
-- Post-00016 style: own rows via auth.uid(), authenticated-only.

alter table integrations enable row level security;
create policy "own rows" on integrations
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on integrations to authenticated;

-- RLS on, zero policies, zero client grants: service-role only
-- (same posture as _migrations).
alter table integration_events enable row level security;
