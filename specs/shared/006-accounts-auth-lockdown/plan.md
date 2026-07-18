# 006 — plan

Security model in one line: the publishable key is public by design;
the sandbox is Postgres RLS keyed on `auth.uid()` — enforced
server-side on every query, unreachable from any client.

## 1. Identity & schema

- Supabase Auth: enable Google + Discord providers; disable
  email/password signups entirely.
- `public.users` becomes a profile table keyed to `auth.users.id`:
  trigger on auth signup inserts the profile row. Existing dev user
  row (00000000-0000-4000-8000-000000000001) and all its data are
  dropped in the same migration (the user re-captures/re-enters, or
  we hand-migrate their rows to their first real account id).
- Keep `users` "public read" limited to columns needed for future
  public profiles (handle, display name); nothing sensitive lives
  there.

## 2. RLS rewrite (one migration, whole surface)

User-data tables — drop every "dev …" policy and anon write grant;
replace with, per table:

    create policy "own rows" on <t> for all to authenticated
      using (user_id = (select auth.uid()))
      with check (user_id = (select auth.uid()));
    grant select, insert, update, delete on <t> to authenticated;
    revoke insert, update, delete on <t> from anon;

Lockdown list (audit against `create policy "dev` in migrations):
holdings, holding_changes (select-only for owner; writes stay
trigger-driven), holding_compositions (ownership via parent holding
join), craft_presets, craft_preset_values (via parent preset),
refinery_orders, refinery_order_yields (via parent order).

Game-data tables keep "public read"; their writes remain with the
sync pipeline's scoped credentials (CI secret, never shipped) — no
change. Sequences: grant usage to authenticated as needed.

## 3. Audit test (FR-065, the systemic guard)

The one real escape vector is a future table created without RLS.
A pipeline test (tools/data-sync, runs in CI against the migrated
DB) asserts:
- every table in schema public has `rowsecurity = true`;
- anon has no insert/update/delete grant on anything;
- authenticated write grants match an explicit whitelist;
- no `security definer` function/view outside a reviewed whitelist.
Fails loud on drift; new tables must be added consciously.

## 4. Web app

- supabase-js auth session (PKCE): login page/modal with the two
  provider buttons; `currentUserId()` reads the session instead of
  the dev constant; signed-out users see catalog/crafting read-only
  and a sign-in prompt on Materials.
- TanStack Query: user-scoped query keys already carry userId — they
  re-key on login/logout automatically.
- Hosting stays static (Vercel per 2026-07-18 discussion — SPA
  rewrite only, no server functions; auth token exchange happens
  browser↔Supabase directly).

## 5. Desktop app (PKCE + loopback, the Claude-Code pattern)

- `bosun login`: start one-shot HTTP listener on
  `http://localhost:<random-port>/callback`, open system browser to
  Supabase authorize URL with PKCE challenge; on redirect, exchange
  code+verifier directly with Supabase; store refresh token in
  `~/.bosun/config.json` (chmod 600 equivalent).
- Add the loopback redirect pattern to the Supabase allowed
  redirect list.
- httpx clients (vocab fetch, sync push) send
  `Authorization: Bearer <access_token>`, refreshing via the refresh
  token when expired; `DEV_USER_ID` constant deleted — user id comes
  from the JWT. Confirm dialog shows the signed-in handle.
- No client secret exists anywhere; PKCE is what makes a public
  desktop client safe.

## 6. Order of work

Schema/trigger → RLS migration (hosted apply) → audit test → web
login → desktop login → delete dev artifacts → E2E: two real test
accounts prove mutual invisibility (REST reads/writes cross-account
must 401/return-empty), desktop pushes land under the right user.

Follow-ups: account deletion + data export (pre-wide-launch), RSI
handle verification, rate limiting if abuse appears, public
profiles (vision item 5).
