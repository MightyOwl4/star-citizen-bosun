-- 00067: the share's inventory patch (2026-10-24). The footer should
-- say which GAME PATCH the shared stock lives in — the owner's
-- rolled profile patch (currentBuild, preference-aware), not the
-- dataset build: after 4.10 drops, an owner who hasn't rolled their
-- holdings yet keeps advertising 4.9. Stamped by the client at every
-- payload write, same as holdings' recorded_build. game_version_id
-- stays what it was: the catalog names resolve against.

alter table lens_shares add column recorded_build text
  check (char_length(recorded_build) <= 40);

create or replace function shared_lens(p_slug text)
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
    'discord', case when s.discord_id is null then null
      else jsonb_build_object('id', s.discord_id, 'name', s.discord_name) end,
    'recorded_build', s.recorded_build,
    'snapshot_at', s.snapshot_at,
    'game_version', v_version
  );
end;
$$;
