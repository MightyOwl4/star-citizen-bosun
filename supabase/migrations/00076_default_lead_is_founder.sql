-- 00076: the founding owner is the org's default wishlist lead (022
-- refinement, 2026-11-01). 00075 gave the no-lead case an owner
-- fallback; this makes the common case explicit — create_org seeds
-- default_lead_user_id with the creator, and existing orgs backfill
-- from their longest-standing owner. Owners can still repoint or the
-- FK can null it (owner departs) — then 00075's owner rule carries.

create or replace function create_org(p_name text)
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
  insert into orgs (name, default_lead_user_id)
  values (p_name, auth.uid())
  returning * into v_org;
  insert into org_members (org_id, user_id, role)
  values (v_org.id, auth.uid(), 'owner');
  return v_org;
end;
$$;

update orgs
   set default_lead_user_id = (
     select m.user_id from org_members m
      where m.org_id = orgs.id and m.role = 'owner'
      order by m.joined_at, m.id
      limit 1)
 where default_lead_user_id is null;
