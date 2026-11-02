-- 00074: Org-lens cap probe (022 hotfix, 2026-10-24). The 5-cap
-- subquery in 00072's "org lens owner insert" policy selected from
-- lenses INSIDE a lenses policy — Postgres flags that as "infinite
-- recursion detected in policy" the moment an org lens insert is
-- attempted (the audit smoke ran as the table owner, which bypasses
-- RLS, so it never fired). Same cure as org_members' pattern C: the
-- count moves behind a SECURITY DEFINER probe.

create function org_lens_count(p_org_id bigint)
returns integer
language sql stable security definer
set search_path = public
as $$
  select count(*)::integer from lenses where org_id = p_org_id;
$$;
revoke all on function org_lens_count (bigint) from public;
grant execute on function org_lens_count (bigint) to authenticated;

drop policy "org lens owner insert" on lenses;
create policy "org lens owner insert" on lenses
  for insert to authenticated
  with check (
    org_id is not null and is_org_owner(org_id)
    and org_lens_count(org_id) < 5
  );
