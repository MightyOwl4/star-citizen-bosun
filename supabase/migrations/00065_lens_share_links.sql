-- 00065: Lens share links v2 (021 share rework, 2026-10-24). The
-- single tombstoned snapshot per lens grows into up to 10 NAMED
-- links per lens, each its own row:
--   · live   — the payload is kept fresh by the OWNER'S CLIENT (the
--              022 reconciler pattern; the engine stays TS, never
--              SQL). A viewer sees the latest the owner pushed.
--   · snapshot — frozen at creation, refreshed only on demand.
--   · one_off — burns on the first read by anyone but the owner
--              (works with both modes). Burned links stay as rows so
--              the owner sees WHEN they were read; re-sharing means
--              a new link.
-- Deleting a link hard-deletes the row — slugs are never reused as
-- tokens, so revocation wipes the data instead of tombstoning (the
-- 00062 tombstone/revive idiom retires with the single-share model;
-- nothing shipped, so the old table goes away whole).

drop function share_lens (bigint, bigint, text, jsonb);
drop function shared_lens (text);
drop table lens_share;

create table lens_shares (
  id bigint generated always as identity primary key,
  lens_id bigint not null references lenses (id) on delete cascade,
  user_id uuid not null default auth.uid(),
  -- short on purpose: it has to sit in the manager's side column
  name text not null check (char_length(name) between 1 and 20),
  description text check (char_length(description) <= 500),
  live boolean not null default false,
  one_off boolean not null default false,
  -- client-generated, 12 chars of base64url entropy (~72 bits)
  slug text not null unique check (char_length(slug) between 8 and 64),
  -- exposure rows, client-computed; size-capped: anon-served blob
  payload jsonb not null check (pg_column_size(payload) <= 65536),
  snapshot_at timestamptz not null default now(),
  game_version_id bigint references game_versions (id),
  -- one_off only: stamped by shared_lens() on the burning read
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index lens_shares_by_lens on lens_shares (lens_id);
create index lens_shares_by_user on lens_shares (user_id);

alter table lens_shares enable row level security;
create policy "own rows" on lens_shares
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from lenses l
                 where l.id = lens_id and l.user_id = (select auth.uid()))
  );
grant select, insert, update, delete on lens_shares to authenticated;

-- the public read: the payload + the link's own face (name,
-- description, mode) + the live owner handle. VOLATILE now — a
-- one-off burns here, atomically, on its first outside read; the
-- owner may re-open their own link without consuming it (checking a
-- link must never burn it). Burned or missing: {'consumed': true} /
-- null.
create function shared_lens(p_slug text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  s lens_shares;
  v_owner text;
  v_version jsonb;
begin
  select * into s from lens_shares where slug = p_slug;
  if not found then
    return null;
  end if;
  if s.consumed_at is not null then
    return jsonb_build_object('consumed', true);
  end if;
  if s.one_off and (select auth.uid()) is distinct from s.user_id then
    update lens_shares set consumed_at = now()
      where id = s.id and consumed_at is null;
    if not found then
      -- a concurrent read burned it first
      return jsonb_build_object('consumed', true);
    end if;
  end if;
  select u.handle into v_owner from users u where u.id = s.user_id;
  select jsonb_build_object('id', v.id, 'channel', v.channel, 'build', v.build)
    into v_version from game_versions v where v.id = s.game_version_id;
  return s.payload || jsonb_build_object(
    'consumed', false,
    'name', s.name,
    'description', s.description,
    'live', s.live,
    'one_off', s.one_off,
    -- the owner's own open (which never burns) — so the page can say
    -- "will burn" instead of "has burned"
    'owner_view', (select auth.uid()) is not distinct from s.user_id,
    'owner', v_owner,
    'snapshot_at', s.snapshot_at,
    'game_version', v_version
  );
end;
$$;
revoke all on function shared_lens (text) from public;
grant execute on function shared_lens (text) to anon, authenticated;
