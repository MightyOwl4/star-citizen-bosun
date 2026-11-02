-- 00069: Org contributions (feature 022, 2026-10-24) — the advisory
-- pool. A contributing member's client computes what their attached
-- lens exposes (after personal wishlist claims and pledge allocations)
-- and reconciles it here as delta writes: field-by-field compare at
-- round3, second pass writes nothing (the 0.8.2 lesson, pinned in the
-- 022 spec). Rows are CLAIMS — trust is social (spec decision 4); the
-- server never verifies them.
--
-- Rows are keyed to the ATTACHMENT: kick cascades them away through
-- the member FK, detach (any path — RPC, force-detach, lens deletion's
-- SET NULL) wipes them through the trigger below. The pool is clean
-- the instant the lever is pulled; no waiting for the member's client.

-- composite FK target: lets contributions denormalize org_id + user_id
-- (cheap RLS + aggregation, no join through org_members) while staying
-- provably consistent with the membership row
alter table org_members add unique (id, org_id, user_id);

create table org_contributions (
  id bigint generated always as identity primary key,
  member_id bigint not null,
  org_id bigint not null,
  user_id uuid not null,
  -- material or bridged item, version-free as holdings; no catalog FK
  subject_uuid uuid not null,
  quality smallint check (quality between 0 and 1000),
  quantity numeric not null check (quantity > 0),
  unit text not null check (unit in ('scu', 'count')),
  updated_at timestamptz not null default now(),
  foreign key (member_id, org_id, user_id)
    references org_members (id, org_id, user_id) on delete cascade,
  -- the reconciler's upsert key (nulls not distinct: quality-less rows
  -- are one row, not infinitely many)
  unique nulls not distinct (member_id, subject_uuid, quality, unit)
);
create index org_contributions_by_org on org_contributions (org_id);

alter table org_contributions enable row level security;
create policy "members read the pool" on org_contributions
  for select to authenticated
  using (is_org_member(org_id));
-- pattern A writes: the reconciler runs as the contributing user; the
-- triple FK pins member_id to (org_id, user_id), the contributor gate
-- keeps a detached member from re-publishing
create policy "own rows write" on org_contributions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from org_members m
                 where m.id = member_id and m.lens_id is not null)
  );
create policy "own rows update" on org_contributions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "own rows delete" on org_contributions
  for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, update, delete on org_contributions to authenticated;

-- detach wipes the pool rows, whatever pulled the lever: detach_lens,
-- an owner's force-detach, or deleting the lens itself (the composite
-- FK's SET NULL is an UPDATE and fires this too). Attach-to-a-different
-- -lens also wipes — the new lens reconciles from scratch.
create function org_contributions_wipe_on_detach()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  delete from org_contributions where member_id = old.id;
  return null;
end;
$$;
revoke all on function org_contributions_wipe_on_detach () from public;

create trigger on_org_lens_detached
  after update of lens_id on org_members
  for each row
  when (old.lens_id is distinct from new.lens_id)
  execute function org_contributions_wipe_on_detach();

-- ---- attach / detach (the contributor state switch) --------------------

-- attach one of YOUR lenses to YOUR membership. Caps (spec, signed off
-- 2026-10-24): contribute to at most 3 orgs; at most 20 contributing
-- members per org. The composite FK on org_members guarantees the lens
-- belongs to the member.
create function attach_lens(p_org_id bigint, p_lens_id bigint)
returns org_members
language plpgsql security definer
set search_path = public
as $$
declare
  v_member org_members;
begin
  select * into v_member from org_members
   where org_id = p_org_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'not a member of this organisation';
  end if;
  if not exists (select 1 from lenses
                  where id = p_lens_id and user_id = auth.uid()) then
    raise exception 'lens not found';
  end if;
  if v_member.lens_id is null
     and (select count(*) from org_members
           where user_id = auth.uid() and lens_id is not null) >= 3 then
    raise exception 'contribution cap reached: you contribute to 3 organisations already';
  end if;
  if v_member.lens_id is null
     and (select count(*) from org_members
           where org_id = p_org_id and lens_id is not null) >= 20 then
    raise exception 'this organisation has 20 contributing members already';
  end if;
  update org_members set lens_id = p_lens_id where id = v_member.id
  returning * into v_member;
  return v_member;
end;
$$;
revoke all on function attach_lens (bigint, bigint) from public;
grant execute on function attach_lens (bigint, bigint) to authenticated;

-- detach: yourself, or — as an owner — any member of your org (the
-- gentle moderation lever below "kick": the member stays, as a viewer;
-- their contributions are wiped by the trigger above). 00070 adds the
-- pending-pledge cancellation to the same detach event.
create function detach_lens(p_org_id bigint, p_user_id uuid default null)
returns org_members
language plpgsql security definer
set search_path = public
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_member org_members;
begin
  if v_target <> auth.uid() and not is_org_owner(p_org_id) then
    raise exception 'only an owner may detach another member''s lens';
  end if;
  select * into v_member from org_members
   where org_id = p_org_id and user_id = v_target for update;
  if not found then
    raise exception 'not a member of this organisation';
  end if;
  update org_members set lens_id = null where id = v_member.id
  returning * into v_member;
  return v_member;
end;
$$;
revoke all on function detach_lens (bigint, uuid) from public;
grant execute on function detach_lens (bigint, uuid) to authenticated;
