-- 00098: Org stash (050 part D, 2026-12-08). A member may attach a
-- STASH lens to a membership beside the materials one; what it lets
-- out lands in the same advisory pool on its own shelf. View-only
-- (spec decision 3): no pledging, no custody — gear the org can see.
--
-- Additive and safe ahead of the web deploy: the reconciler's upsert
-- key is untouched (gem twins never reach the stash shelf, so a
-- subject is on one shelf), every new column has a default, and the
-- old two-argument detach_lens call still resolves.

-- ---- the second attachment ---------------------------------------------

alter table org_members add column stash_lens_id bigint;
alter table org_members add constraint org_members_stash_lens_fkey
  foreign key (stash_lens_id, user_id) references lenses (id, user_id)
  on delete set null (stash_lens_id);

-- a contributor has EITHER lens attached: the draft test counts both
create or replace function org_contributor_count(p_org_id bigint)
returns integer
language sql stable security definer
set search_path = public
as $$
  select count(*)::integer from org_members
   where org_id = p_org_id
     and (lens_id is not null or stash_lens_id is not null);
$$;

-- an ownerless org promotes its oldest contributor first (00068)
create or replace function org_member_departed()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if not exists (select 1 from orgs where id = old.org_id) then
    return null;
  end if;
  if not exists (select 1 from org_members where org_id = old.org_id) then
    delete from orgs where id = old.org_id;
    return null;
  end if;
  if not exists (select 1 from org_members
                  where org_id = old.org_id and role = 'owner') then
    update org_members set role = 'owner'
     where id = (select id from org_members
                  where org_id = old.org_id
                  order by (lens_id is null and stash_lens_id is null), joined_at, id
                  limit 1);
  end if;
  return null;
end;
$$;

-- ---- the pool gets shelves ---------------------------------------------

alter table org_contributions
  add column shelf text not null default 'materials'
    check (shelf in ('materials', 'items')),
  -- the crafted stats as text (prime + slot stats), as a share link
  -- carries them — never the slot qualities
  add column stats jsonb,
  add constraint org_contributions_stats_shape
    check (stats is null or (shelf = 'items' and octet_length(stats::text) <= 2048));

-- a row is written only under the lens of its own shelf
drop policy "own rows write" on org_contributions;
create policy "own rows write" on org_contributions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from org_members m
                 where m.id = member_id
                   and case shelf when 'items' then m.stash_lens_id is not null
                                  else m.lens_id is not null end)
  );
drop policy "own rows update" on org_contributions;
create policy "own rows update" on org_contributions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from org_members m
                 where m.id = member_id
                   and case shelf when 'items' then m.stash_lens_id is not null
                                  else m.lens_id is not null end)
  );

-- detach wipes the rows of THAT shelf only (the shelf is the trigger's
-- argument); the other lens's rows stay
create or replace function org_contributions_wipe_on_detach()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  delete from org_contributions
   where member_id = old.id and shelf = coalesce(tg_argv[0], 'materials');
  return null;
end;
$$;

drop trigger on_org_lens_detached on org_members;
create trigger on_org_lens_detached
  after update of lens_id on org_members
  for each row
  when (old.lens_id is distinct from new.lens_id)
  execute function org_contributions_wipe_on_detach('materials');
create trigger on_org_stash_lens_detached
  after update of stash_lens_id on org_members
  for each row
  when (old.stash_lens_id is distinct from new.stash_lens_id)
  execute function org_contributions_wipe_on_detach('items');

-- ---- attach / detach by kind -------------------------------------------

-- same door, same signature: the lens's kind picks the column. The
-- caps count CONTRIBUTORS, so a second lens on a membership that
-- already contributes is free.
create or replace function attach_lens(p_org_id bigint, p_lens_id bigint)
returns org_members
language plpgsql security definer
set search_path = public
as $$
declare
  v_member org_members;
  v_kind text;
  v_viewer boolean;
begin
  select * into v_member from org_members
   where org_id = p_org_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'not a member of this organisation';
  end if;
  select kind into v_kind from lenses
   where id = p_lens_id and user_id = auth.uid();
  if not found then
    raise exception 'lens not found';
  end if;
  if v_kind not in ('materials', 'items') then
    raise exception 'this kind of lens cannot be attached';
  end if;
  v_viewer := v_member.lens_id is null and v_member.stash_lens_id is null;
  if v_viewer
     and (select count(*) from org_members
           where user_id = auth.uid()
             and (lens_id is not null or stash_lens_id is not null)) >= 3 then
    raise exception 'contribution cap reached: you contribute to 3 organisations already';
  end if;
  if v_viewer
     and (select count(*) from org_members
           where org_id = p_org_id
             and (lens_id is not null or stash_lens_id is not null)) >= 20 then
    raise exception 'this organisation has 20 contributing members already';
  end if;
  if v_kind = 'items' then
    update org_members set stash_lens_id = p_lens_id where id = v_member.id
    returning * into v_member;
  else
    update org_members set lens_id = p_lens_id where id = v_member.id
    returning * into v_member;
  end if;
  return v_member;
end;
$$;

-- detach gains the shelf. A new parameter list is a new function: the
-- old one goes first, or PostgREST sees two candidates (the craft_item
-- outage, 2026-08-27). p_kind null = both — an owner's force-detach,
-- and what a client from before this migration means by "detach".
drop function detach_lens (bigint, uuid);
create function detach_lens(p_org_id bigint, p_user_id uuid default null, p_kind text default null)
returns org_members
language plpgsql security definer
set search_path = public
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_member org_members;
begin
  if p_kind is not null and p_kind not in ('materials', 'items') then
    raise exception 'unknown lens kind';
  end if;
  if v_target <> auth.uid() and not is_org_owner(p_org_id) then
    raise exception 'only an owner may detach another member''s lens';
  end if;
  select * into v_member from org_members
   where org_id = p_org_id and user_id = v_target for update;
  if not found then
    raise exception 'not a member of this organisation';
  end if;
  update org_members
     set lens_id = case when p_kind is null or p_kind = 'materials' then null else lens_id end,
         stash_lens_id = case when p_kind is null or p_kind = 'items' then null else stash_lens_id end
   where id = v_member.id
  returning * into v_member;
  return v_member;
end;
$$;
revoke all on function detach_lens (bigint, uuid, text) from public;
grant execute on function detach_lens (bigint, uuid, text) to authenticated;

-- ---- lens caps per shelf -----------------------------------------------

-- personal: five lenses per account PER KIND (the Lenses page has
-- offered a stash lens beside five materials ones since part A; the
-- 00078 trigger still counted them together)
create function lenses_cap_per_kind()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  -- an org lens has no user_id: its cap is the insert policy's
  if new.user_id is null then
    return new;
  end if;
  if (select count(*) from lenses
       where user_id = new.user_id and kind = new.kind) >= 5 then
    raise exception 'Lens cap reached: up to five lenses of a kind per account.';
  end if;
  return new;
end;
$$;
revoke execute on function lenses_cap_per_kind () from public, anon, authenticated;

drop trigger lenses_cap on lenses;
create trigger lenses_cap before insert on lenses
  for each row execute function lenses_cap_per_kind();

-- org: five per kind too. A new name, not an overload of
-- org_lens_count — the policy below is the only caller.
create function org_lens_kind_count(p_org_id bigint, p_kind text)
returns integer
language sql stable security definer
set search_path = public
as $$
  select case when is_org_member(p_org_id)
              then (select count(*)::integer from lenses
                     where org_id = p_org_id and kind = p_kind)
         end;
$$;
revoke all on function org_lens_kind_count (bigint, text) from public;
grant execute on function org_lens_kind_count (bigint, text) to authenticated;

drop policy "org lens owner insert" on lenses;
create policy "org lens owner insert" on lenses
  for insert to authenticated
  with check (
    org_id is not null and is_org_owner(org_id)
    and org_lens_kind_count(org_id, kind) < 5
  );

-- ---- grants -------------------------------------------------------------
-- org_contributions: the table-wide select/insert/update/delete of
-- 00069 covers shelf and stats. org_members.stash_lens_id: readable
-- through the table-wide select (00068), written only by the doors
-- above — no column grant, as lens_id has none.
