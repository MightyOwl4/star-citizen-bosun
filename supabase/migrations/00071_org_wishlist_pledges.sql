-- 00071: Org wishlist + consent-based pledges (022, 2026-10-24). The
-- org collects things the human way: owners curate crafting goals,
-- members PLEDGE exact quantities against the derived needs, hand the
-- goods to the entry's wishlist lead, and the lead confirms receipt.
-- Nothing is ever auto-drained (spec decision 7): no authoritative
-- computer exists for a cross-member split, visibility is not control,
-- and packaging is human knowledge.
--
-- Lifecycle: pledged -> handed_over -> confirmed. A PLEDGED row is the
-- pledger's own (edit/withdraw freely, pattern A); handed_over and
-- confirmed rows are PERMANENT history (the hero board) — no policy
-- reaches them for update-by-pledger or delete, and the only two
-- transitions go through their SECDEF doors.

create table org_wishlist (
  id bigint generated always as identity primary key,
  org_id bigint not null references orgs (id) on delete cascade,
  -- the personal wishlist's entry shape (00033), minus presets — v1 is
  -- blueprint + count + tier, per spec §out-of-scope
  blueprint_uuid uuid not null,
  count integer not null default 1 check (count >= 1),
  tier smallint not null default 1 check (tier between 0 and 2),
  -- the member who physically collects for this entry; falls back to
  -- orgs.default_lead_user_id. The lead's hangar IS the org storage,
  -- socially.
  lead_user_id uuid references users (id) on delete set null,
  position integer not null default 0,
  created_by uuid not null default auth.uid() references users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index org_wishlist_by_org on org_wishlist (org_id, tier, position);

alter table org_wishlist enable row level security;
create policy "members read" on org_wishlist
  for select to authenticated
  using (is_org_member(org_id));
create policy "owners write" on org_wishlist
  for insert to authenticated
  with check (is_org_owner(org_id));
create policy "owners update" on org_wishlist
  for update to authenticated
  using (is_org_owner(org_id))
  with check (is_org_owner(org_id));
create policy "owners remove" on org_wishlist
  for delete to authenticated
  using (is_org_owner(org_id));
grant select, insert, update, delete on org_wishlist to authenticated;

create table org_pledges (
  id bigint generated always as identity primary key,
  entry_id bigint not null references org_wishlist (id) on delete cascade,
  org_id bigint not null references orgs (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  -- what exactly: subject + quality + exact quantity ("that 0.682
  -- box"), 3-decimal precision meaningful since the round3 change
  subject_uuid uuid not null,
  quality smallint check (quality between 0 and 1000),
  quantity numeric not null check (quantity > 0),
  unit text not null check (unit in ('scu', 'count')),
  status text not null default 'pledged'
    check (status in ('pledged', 'handed_over', 'confirmed')),
  pledged_at timestamptz not null default now(),
  handed_over_at timestamptz,
  confirmed_at timestamptz,
  confirmed_by uuid references users (id) on delete set null
);
create index org_pledges_by_entry on org_pledges (entry_id);
create index org_pledges_by_org on org_pledges (org_id);
create index org_pledges_by_user on org_pledges (user_id);

alter table org_pledges enable row level security;
-- the hero board is org-public: every member sees who pledged what
create policy "members read" on org_pledges
  for select to authenticated
  using (is_org_member(org_id));
-- pledging: own rows, CONTRIBUTORS only (lens attached — spec: viewers
-- watch, contributors pledge), against an entry of the same org, 50
-- open pledges per member per org (signed-off cap)
create policy "contributors pledge" on org_pledges
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pledged'
    and exists (select 1 from org_members m
                 where m.org_id = org_pledges.org_id
                   and m.user_id = (select auth.uid())
                   and m.lens_id is not null)
    and exists (select 1 from org_wishlist w
                 where w.id = entry_id and w.org_id = org_pledges.org_id)
    and (select count(*) from org_pledges p
          where p.org_id = org_pledges.org_id
            and p.user_id = (select auth.uid())
            and p.status = 'pledged') < 50
  );
-- a PLEDGED row stays the pledger's to edit or withdraw; the moment it
-- is handed over it is history — these policies never match it again
create policy "own pledged update" on org_pledges
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'pledged')
  with check (user_id = (select auth.uid()) and status = 'pledged');
create policy "own pledged withdraw" on org_pledges
  for delete to authenticated
  using (user_id = (select auth.uid()) and status = 'pledged');
grant select, insert, update, delete on org_pledges to authenticated;

-- transition 1: the pledger marks the goods physically transferred to
-- the lead (the app separately offers to deduct the quantity from
-- their holdings — yes-with-confirm, the ledger is theirs)
create function hand_over_pledge(p_pledge_id bigint)
returns org_pledges
language plpgsql security definer
set search_path = public
as $$
declare
  v_pledge org_pledges;
begin
  select * into v_pledge from org_pledges where id = p_pledge_id for update;
  if not found or v_pledge.user_id <> auth.uid() then
    raise exception 'not your pledge';
  end if;
  if v_pledge.status <> 'pledged' then
    raise exception 'pledge is already %', v_pledge.status;
  end if;
  update org_pledges
     set status = 'handed_over', handed_over_at = now()
   where id = p_pledge_id
  returning * into v_pledge;
  return v_pledge;
end;
$$;
revoke all on function hand_over_pledge (bigint) from public;
grant execute on function hand_over_pledge (bigint) to authenticated;

-- transition 2: the entry's wishlist lead confirms receipt — the
-- authoritative "delivered", for the record. Lead = the entry's lead,
-- falling back to the org default lead.
create function confirm_pledge(p_pledge_id bigint)
returns org_pledges
language plpgsql security definer
set search_path = public
as $$
declare
  v_pledge org_pledges;
  v_lead uuid;
begin
  select * into v_pledge from org_pledges where id = p_pledge_id for update;
  if not found then
    raise exception 'pledge not found';
  end if;
  select coalesce(w.lead_user_id, o.default_lead_user_id) into v_lead
    from org_wishlist w join orgs o on o.id = w.org_id
   where w.id = v_pledge.entry_id;
  if v_lead is null or v_lead <> auth.uid() then
    raise exception 'only the entry''s wishlist lead confirms deliveries';
  end if;
  if v_pledge.status <> 'handed_over' then
    raise exception 'pledge is %, not handed over', v_pledge.status;
  end if;
  update org_pledges
     set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid()
   where id = p_pledge_id
  returning * into v_pledge;
  return v_pledge;
end;
$$;
revoke all on function confirm_pledge (bigint) from public;
grant execute on function confirm_pledge (bigint) to authenticated;

-- detach (any path) also cancels the member's PENDING pledges in that
-- org — a viewer holds no open promises; handed-over and confirmed
-- rows stay, they are history (spec §Roles, force-detach).
create function org_pledges_cancel_on_detach()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  delete from org_pledges
   where org_id = old.org_id and user_id = old.user_id
     and status = 'pledged';
  return null;
end;
$$;
revoke all on function org_pledges_cancel_on_detach () from public;

create trigger on_org_lens_detached_pledges
  after update of lens_id on org_members
  for each row
  when (old.lens_id is not null and new.lens_id is null)
  execute function org_pledges_cancel_on_detach();

-- leaving/kick: pending pledges go with the member; history stays even
-- though the membership row is gone (user_id FK keeps the identity)
create function org_pledges_cancel_on_leave()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  delete from org_pledges
   where org_id = old.org_id and user_id = old.user_id
     and status = 'pledged';
  return null;
end;
$$;
revoke all on function org_pledges_cancel_on_leave () from public;

create trigger on_org_member_departed_pledges
  after delete on org_members
  for each row execute function org_pledges_cancel_on_leave();
