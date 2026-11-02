-- 00075: confirm_pledge escapes the no-lead catch-22 (022 refinement,
-- 2026-11-01). An entry with no lead_user_id falls back to the org's
-- default_lead_user_id — but when THAT is null too (fresh orgs never
-- set one), 00071's guard made confirmation impossible for everyone
-- and handed-over pledges rotted unconfirmable. New rule: when no
-- lead resolves, the org's OWNERS act as the lead ("the lead's hangar
-- IS the org storage, socially" — absent a named lead, the owners are
-- that social anchor). A resolvable lead still confirms alone.
-- Same signature, so create-or-replace is safe (no second overload).

create or replace function confirm_pledge(p_pledge_id bigint)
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
  if v_lead is not null then
    if v_lead <> auth.uid() then
      raise exception 'only the entry''s wishlist lead confirms deliveries';
    end if;
  elsif not exists (select 1 from org_members m
                     where m.org_id = v_pledge.org_id
                       and m.user_id = auth.uid()
                       and m.role = 'owner') then
    raise exception 'no lead is set — an org owner confirms deliveries';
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
