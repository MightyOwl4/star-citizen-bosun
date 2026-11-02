-- 00068: Organisations core (feature 022, 2026-10-24) — orgs, members,
-- invites, and the SECURITY DEFINER doors. An org is a VIRTUAL shared
-- inventory: members keep ownership, an attached lens leaks stock into
-- the org pool as advisory contributions (00069). Nothing here moves
-- goods; trust is social by design (spec decision 4).
--
-- Membership RLS is pattern C: tables check membership through SECDEF
-- helpers (is_org_member / is_org_owner) — a policy on org_members
-- cannot subquery org_members itself without infinite recursion, and
-- PostgREST never exposes a row to a non-member.
--
-- Two membership levels only (owner / member). CONTRIBUTING is a
-- state, not a role: lens_id attached = contributor. The attach /
-- detach paths and their cap checks live in 00069 with the
-- contributions table they must clean up.

create table orgs (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 80),
  -- optional org-wide wishlist lead fallback (022 pledges)
  default_lead_user_id uuid references users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table org_members (
  id bigint generated always as identity primary key,
  org_id bigint not null references orgs (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  -- the attached lens: NULL = viewing member. Composite FK (00062's
  -- unique (id, user_id) exists for this): you attach only your OWN
  -- lens. Deleting the lens detaches it (column-scoped SET NULL) —
  -- 00069 adds the trigger that wipes the member's contributions on
  -- any detach.
  lens_id bigint,
  -- the member's own ordering of their org attachments — the 022
  -- exclusivity drain order (NOT lenses.position, which stays
  -- display-only; feasibility doc)
  position integer not null default 0,
  joined_at timestamptz not null default now(),
  unique (org_id, user_id),
  foreign key (lens_id, user_id) references lenses (id, user_id)
    on delete set null (lens_id)
);
create index org_members_by_org on org_members (org_id);
create index org_members_by_user on org_members (user_id);

create table org_invites (
  id bigint generated always as identity primary key,
  org_id bigint not null references orgs (id) on delete cascade,
  -- client-minted slug, the lens_shares idiom (~72 bits base64url)
  code text not null unique check (char_length(code) between 8 and 64),
  created_by uuid not null default auth.uid() references users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  max_uses integer not null check (max_uses between 1 and 50),
  uses integer not null default 0,
  -- spec cap: expiry <= 7 days out
  check (expires_at > created_at and expires_at <= created_at + interval '7 days')
);
create index org_invites_by_org on org_invites (org_id);

-- ---- the SECDEF membership probes (RLS building blocks) --------------

create function is_org_member(p_org_id bigint)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from org_members
                  where org_id = p_org_id and user_id = auth.uid());
$$;
revoke all on function is_org_member (bigint) from public;
grant execute on function is_org_member (bigint) to authenticated;

create function is_org_owner(p_org_id bigint)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from org_members
                  where org_id = p_org_id and user_id = auth.uid()
                    and role = 'owner');
$$;
revoke all on function is_org_owner (bigint) from public;
grant execute on function is_org_owner (bigint) to authenticated;

-- the draft test: an org with fewer than two contributing members is a
-- DRAFT — no share links resolve for it (00071). Computed, never stored.
create function org_contributor_count(p_org_id bigint)
returns integer
language sql stable security definer
set search_path = public
as $$
  select count(*)::integer from org_members
   where org_id = p_org_id and lens_id is not null;
$$;
revoke all on function org_contributor_count (bigint) from public;
grant execute on function org_contributor_count (bigint) to authenticated;

-- ---- RLS ---------------------------------------------------------------

alter table orgs enable row level security;
create policy "members read" on orgs
  for select to authenticated
  using (is_org_member(id));
create policy "owners update" on orgs
  for update to authenticated
  using (is_org_owner(id))
  with check (is_org_owner(id));
create policy "owners destroy" on orgs
  for delete to authenticated
  using (is_org_owner(id));
grant select, delete on orgs to authenticated;
-- rename + default lead only; creation goes through create_org()
grant update (name, default_lead_user_id) on orgs to authenticated;

alter table org_members enable row level security;
create policy "members read roster" on org_members
  for select to authenticated
  using (is_org_member(org_id));
-- reorder own attachments (grant is column-scoped to position; the
-- lens_id attach/detach path is 00069's cap-checked RPCs)
create policy "own row update" on org_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
-- leave (any member, own row) — promotion/cleanup is the trigger below
create policy "leave" on org_members
  for delete to authenticated
  using (user_id = (select auth.uid()));
-- kick (owner, members only — demote an owner first, so the last-owner
-- guard in set_member_role() can never be bypassed by a kick)
create policy "owners kick members" on org_members
  for delete to authenticated
  using (is_org_owner(org_id) and role = 'member'
         and user_id <> (select auth.uid()));
grant select, delete on org_members to authenticated;
grant update (position) on org_members to authenticated;

alter table org_invites enable row level security;
-- codes are the keys to the door: owner-only in both directions
create policy "owners read" on org_invites
  for select to authenticated
  using (is_org_owner(org_id));
create policy "owners mint" on org_invites
  for insert to authenticated
  with check (
    is_org_owner(org_id)
    and created_by = (select auth.uid())
    -- spec cap: at most 10 live codes per org
    and (select count(*) from org_invites i
          where i.org_id = org_invites.org_id
            and i.expires_at > now()) < 10
  );
create policy "owners revoke" on org_invites
  for delete to authenticated
  using (is_org_owner(org_id));
grant select, insert, delete on org_invites to authenticated;

-- ---- lifecycle doors ---------------------------------------------------

-- create an org and become its first owner, atomically. The org is
-- born a DRAFT (zero contributors) — share links stay dark until two
-- members contribute (00071).
create function create_org(p_name text)
returns orgs
language plpgsql security definer
set search_path = public
as $$
declare
  v_org orgs;
begin
  if (select count(*) from org_members where user_id = auth.uid()) >= 10 then
    raise exception 'org cap reached: you are in 10 organisations already';
  end if;
  insert into orgs (name) values (p_name) returning * into v_org;
  insert into org_members (org_id, user_id, role)
  values (v_org.id, auth.uid(), 'owner');
  return v_org;
end;
$$;
revoke all on function create_org (text) from public;
grant execute on function create_org (text) to authenticated;

-- redeem an invite code. Enforces the DB-side caps: 10 orgs joined per
-- user, 100 members per org, invite expiry/uses.
create function join_org(p_code text)
returns org_members
language plpgsql security definer
set search_path = public
as $$
declare
  v_invite org_invites;
  v_member org_members;
begin
  select * into v_invite from org_invites
   where code = p_code for update;
  if not found or v_invite.expires_at <= now()
     or v_invite.uses >= v_invite.max_uses then
    raise exception 'invite code is not valid';
  end if;
  if exists (select 1 from org_members
              where org_id = v_invite.org_id and user_id = auth.uid()) then
    raise exception 'already a member of this organisation';
  end if;
  if (select count(*) from org_members where user_id = auth.uid()) >= 10 then
    raise exception 'org cap reached: you are in 10 organisations already';
  end if;
  if (select count(*) from org_members where org_id = v_invite.org_id) >= 100 then
    raise exception 'this organisation is full (100 members)';
  end if;
  update org_invites set uses = uses + 1 where id = v_invite.id;
  insert into org_members (org_id, user_id, role)
  values (v_invite.org_id, auth.uid(), 'member')
  returning * into v_member;
  return v_member;
end;
$$;
revoke all on function join_org (text) from public;
grant execute on function join_org (text) to authenticated;

-- promote / demote, with the last-owner guard. Owners act on their own
-- org only; demoting the last owner is refused (leave instead — the
-- departure trigger promotes a successor).
create function set_member_role(p_member_id bigint, p_role text)
returns org_members
language plpgsql security definer
set search_path = public
as $$
declare
  v_member org_members;
begin
  if p_role not in ('owner', 'member') then
    raise exception 'unknown role %', p_role;
  end if;
  select * into v_member from org_members where id = p_member_id for update;
  if not found or not is_org_owner(v_member.org_id) then
    raise exception 'only an owner of the organisation may change roles';
  end if;
  if v_member.role = 'owner' and p_role = 'member'
     and (select count(*) from org_members
           where org_id = v_member.org_id and role = 'owner') = 1 then
    raise exception 'cannot demote the last owner';
  end if;
  update org_members set role = p_role where id = p_member_id
  returning * into v_member;
  return v_member;
end;
$$;
revoke all on function set_member_role (bigint, text) from public;
grant execute on function set_member_role (bigint, text) to authenticated;

-- departure housekeeping, AFTER DELETE on org_members — covers leave,
-- kick, AND the auth-account-deletion cascade (where no RPC runs):
-- empty org dies; an org left ownerless promotes the longest-standing
-- CONTRIBUTING member, else the longest-standing member (spec, Roles).
create function org_member_departed()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  -- org destroy path: the org row is already gone, cascade is mopping up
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
                  order by (lens_id is null), joined_at, id
                  limit 1);
  end if;
  return null;
end;
$$;
revoke all on function org_member_departed () from public;

create trigger on_org_member_departed
  after delete on org_members
  for each row execute function org_member_departed();
