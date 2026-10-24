-- 00070: Org profile + invitation links (022, 2026-10-24, user ask
-- after the T07 smoke: "code minting can be a bit mouthful — I'd
-- prefer an invitation link"). Three optional owner-edited profile
-- fields, and a SECDEF preview door for the /i/<code> invitation page.
--
-- Moderation posture: the preview is AUTHENTICATED-ONLY — a logged-out
-- visitor of an invite link sees a static "log in to see the details"
-- page, so invite links cannot serve as anonymous billboards. The link
-- fields are host-pinned by CHECK, which kills generic-URL abuse
-- without a moderation queue.

alter table orgs
  add column description text
    check (description is null or char_length(description) <= 500),
  add column discord_url text
    check (discord_url is null or (
      char_length(discord_url) <= 200
      and discord_url ~ '^https://(discord\.gg|discord\.com/invite)/[A-Za-z0-9-]+$'
    )),
  add column rsi_url text
    check (rsi_url is null or (
      char_length(rsi_url) <= 200
      and rsi_url ~ '^https://robertsspaceindustries\.com/[A-Za-z0-9/_.~-]+$'
    ));

-- owners edit the profile through the same column-scoped grant as the
-- rename (the update policy from 00068 already covers the rows)
grant update (description, discord_url, rsi_url) on orgs to authenticated;

-- what an invitee may see before joining: the org's shop window, by
-- code, valid or not. No table read crosses RLS — this is the one door.
create function invite_preview(p_code text)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select case
    when i.id is null or i.expires_at <= now() or i.uses >= i.max_uses then
      jsonb_build_object('valid', false)
    else jsonb_build_object(
      'valid', true,
      'org_id', o.id,
      'name', o.name,
      'description', o.description,
      'discord_url', o.discord_url,
      'rsi_url', o.rsi_url,
      'member_count', (select count(*) from org_members m where m.org_id = o.id),
      'already_member', exists (
        select 1 from org_members m
         where m.org_id = o.id and m.user_id = auth.uid())
    )
  end
  from (select 1) as one
  left join org_invites i on i.code = p_code
  left join orgs o on o.id = i.org_id;
$$;
revoke all on function invite_preview (text) from public;
grant execute on function invite_preview (text) to authenticated;
