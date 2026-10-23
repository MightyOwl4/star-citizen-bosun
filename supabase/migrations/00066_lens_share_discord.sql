-- 00066: Discord contact on lens share links (2026-10-24). A share
-- may carry the owner's Discord identity (opt-in per link, default
-- on when the account has one): the public page then links the
-- owner's profile so a visitor can reach them about the stock. The
-- client fills the columns from the session's Discord identity —
-- the id is a bare snowflake (digits only, enforced), never a URL,
-- so the page can only ever build a discord.com/users link from it.

alter table lens_shares add column discord_id text
  check (discord_id ~ '^[0-9]{5,32}$');
alter table lens_shares add column discord_name text
  check (char_length(discord_name) between 1 and 64);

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
    'snapshot_at', s.snapshot_at,
    'game_version', v_version
  );
end;
$$;
