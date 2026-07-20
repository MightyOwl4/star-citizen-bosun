-- Blueprint flags (crafting polish, scmdb-style): per-user "favorite"
-- and "owned" marks on blueprints, filterable in the library. One row
-- per (user, blueprint); a row with both flags off is deleted by the
-- app rather than kept. No FK into the versioned catalog (a --force
-- re-sync must never touch user data) — blueprint_uuid is the stable
-- game guid.

create table blueprint_flags (
  user_id uuid not null references users (id) on delete cascade,
  blueprint_uuid uuid not null,
  favorite boolean not null default false,
  owned boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, blueprint_uuid)
);

-- ============================================================ RLS ===
-- Post-00016 style: own rows via auth.uid(), authenticated-only.

alter table blueprint_flags enable row level security;
create policy "own rows" on blueprint_flags
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on blueprint_flags to authenticated;
