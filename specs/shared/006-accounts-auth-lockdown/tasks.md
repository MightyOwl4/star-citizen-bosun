# 006 — tasks

Ordering note (differs from plan.md's sketch): application code lands
BEFORE the lockdown migration. The moment 00016 applies, anon writes
die — login must already work so the app never breaks mid-feature.

- [x] T01 Fold clarifications into spec (drop dev data; both providers)
- [x] T02 Web auth foundation: PKCE session, AuthMenu (Discord+Google),
      currentUserId() from session, route re-key on user change
- [x] T03 USER: Discord + Google OAuth apps created, Supabase
      configured (2026-07-19; sc-bosun.space added to redirect list)
- [x] T04 First real sign-in verified (MightyOwl via Discord)
- [x] T05 Migration 00016 APPLIED to hosted + local (2026-07-19):
      signup trigger + backfill, local-stack shims (auth schema stub,
      auth.uid(), authenticated role), dev policies/grants dropped,
      own-rows RLS everywhere, dev user + data deleted (user
      re-confirmed clean start). Verified: anon writes 401, anon
      reads empty, catalog public, profile row backfilled. Web
      dev fallback removed (signed-out = nil user).
- [x] T06 RLS audit (tools/data-sync tests/rls-audit.test.ts, in CI
      via a postgres service on the tools job): every public table
      has rowsecurity (whitelist: _migrations); anon zero write
      grants; authenticated writes match the 6-table whitelist +
      users.handle column grant; security-definer whitelist
      (log_holding_change, handle_new_auth_user, delete_account);
      no views in public; end-to-end SET ROLE checks (anon insert
      denied, cross-user select empty). holdings tests updated for
      the post-lockdown world (dev user gone).
- [x] T07 Desktop PKCE loopback login (bosun/auth.py + `python -m
      bosun.login`, port 8734 callback, tokens ~/.bosun/auth.json,
      transparent refresh, DEV_USER_ID removed, push runs as user w/
      Bearer token, app shows signed-in handle). LIVE-VERIFIED
      2026-07-19: user ran the flow, loopback page served, tokens
      stored. Supabase URL config finalized same day (Site URL 5173,
      redirects: 5173/**, sc-bosun.space/**, 8734/callback).
- [x] T08 Signed-out web UX — DECISION CHANGED (user, 2026-07-19):
      "site makes little sense without user" — everything except the
      home page requires login (RequireAuth redirect; home shows a
      boarding-call sign-in notice). Supersedes the earlier
      read-only-catalog idea.
- [ ] T09 E2E: two real accounts prove mutual invisibility (cross
      reads empty, cross writes rejected); desktop push lands under
      the signed-in user

Follow-ups: data export (pre-wide-launch), RSI handle verification,
public profiles (vision item 5), rate limiting if needed. DONE
2026-07-19: Settings page (/settings, gated) with Account section —
linked provider identities from the session, self-service deletion
via SECURITY DEFINER rpc delete_account (00018; type-the-handle
confirmation; deletes public.users cascade + auth.users). Launch-time consent polish: Google brand verification (needs
homepage + privacy policy on sc-bosun.space) so the consent screen
says "Bosun"; optionally Supabase custom domain (auth.sc-bosun.space,
paid add-on) to replace the supabase.co URL on Google's screen.
Identity linking: same verified email auto-links Discord+Google into
one user; differing emails need the manual linkIdentity flow
(dashboard toggle + "Linked accounts" UI in a future account menu).
