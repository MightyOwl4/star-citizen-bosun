-- 014 Settings sync: account-side settings as key/value rows (plain
-- relational; values are strings, sanitized on read — a corrupt row
-- degrades to the default). Anonymous visitors keep localStorage; on
-- authentication the frontend copy migrates here once (backend empty)
-- or is wiped (backend wins). Theme + font keep a first-paint mirror
-- in localStorage that the app clobbers from these rows on load.

create table user_settings (
  user_id uuid not null references users (id) on delete cascade,
  key text not null,
  value text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- ============================================================ RLS ===
-- Post-00016 style: own rows via auth.uid(), authenticated-only.

alter table user_settings enable row level security;
create policy "own rows" on user_settings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on user_settings to authenticated;
