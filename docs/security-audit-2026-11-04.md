# Bosun — whitebox security audit (2026-11-04)

Scope: the code as checked in on `dev` at 82457e3, approached cold, ahead of
the planned MIT open-sourcing. Focus per request: user-facing threats
(XSS/CSRF) and permission/access issues. Not a pen test — nothing was run
against hosted infrastructure.

Method: five independent auditors (one each for migrations 00001–00061,
migrations 00062–00077 + edge function, web rendering/auth/headers, the
client↔RLS seam, and admin/data-sync/CI/desktop), every finding below was
then re-verified against the source by the lead before inclusion. Line
numbers in this document are the lead's, not the auditors'.

## Verdict

The core authorization model holds. Every user-data table has RLS with
`auth.uid()`-scoped USING **and** WITH CHECK; every mutating RPC
re-asserts ownership per row; every SECURITY DEFINER function pins
`search_path` and has PUBLIC execute revoked; there are no views; anon
holds zero grants on user tables; 00061 rebuilt the grant layer and
`tools/data-sync/tests/rls-audit.test.ts` guards most of it. No XSS sink
exists in the web client (no `dangerouslySetInnerHTML`/`innerHTML`, no
HTML/markdown renderer, all dynamic `href`s are DB-regex-pinned or
origin-built, every `target=_blank` carries `rel=noreferrer`). CSRF does
not apply (bearer tokens, no cookies, no side-effecting GETs). Secret
hygiene is clean across tracked files **and** the full git history — no
history rewrite is needed before going public.

What remains is concentrated in the newest layer (022 Orgs), where a few
UPDATE policies are narrower than their INSERT policies, plus one
realistic chain through the local admin console, and defence-in-depth
gaps (no CSP, unbounded sizes/counts).

## Findings

### HIGH

**H1 — Pledge re-targeting: a pledger can move a pledge into any org and
any wishlist entry.**
`supabase/migrations/00071_org_wishlist_pledges.sql:97-104`. The INSERT
policy checks contributor status, entry∈org and the 50-cap; the UPDATE
policy (`"own pledged update"`) checks only `user_id = auth.uid() and
status = 'pledged'`, and the grant is table-wide. `org_id` and `entry_id`
are sequential bigints with plain FKs.
Exploit: pledge in a throwaway org you own, then
`PATCH /rest/v1/org_pledges?id=eq.<P> {"org_id": <Y>, "entry_id": <E>}`
for any guessed Y/E, then `rpc/hand_over_pledge` (checks `user_id` only)
and, if the entry's lead resolves to you or is empty, `rpc/confirm_pledge`.
Result: a permanent "handed over / confirmed 999999 SCU" row on a foreign
org's board. Org owners have no delete policy on pledges, so it cannot be
removed from Y's side. Also bypasses the viewer gate and the 50-cap
(moving rows out frees the count).
Fix: `revoke update on org_pledges from authenticated; grant update
(quality, quantity) on org_pledges to authenticated;` and repeat the
INSERT consistency predicates in the UPDATE WITH CHECK. Add an owner/lead
moderation delete policy for `handed_over` rows.

**H2 — Admin console: a user-minted share slug is interpolated raw into
the admin API path; `../` collapses into the account-deletion route.**
`admin/src/UserDetail.tsx:123` ``api(`/api/lens-shares/${s.slug}`, { method: 'DELETE' })``
(also `:172`, `:111`, `:153`). Slugs are client-minted via a plain insert
(`web/src/lib/api/lensShare.ts:143`) and the DB constrains length only
(`00065:31`, `00048:12`, `00062:70`: 8–64 chars, no charset).
`admin/server/index.ts:245` `DELETE /api/users/:id?confirm=<handle>`
deletes `public.users` + `auth.users`; the API has no auth by design.
Exploit: attacker sets slug `../users/<victim-uuid>?confirm=<victimHandle>`
(handles are world-readable). Admin opens the attacker's page and clicks
"kill" on that share (two clicks). `fetch` normalises dot segments before
sending, so the request becomes `DELETE /api/users/<victim>?confirm=…` and
the victim's account is cascade-deleted. No XSS required; React escaping
is irrelevant here.
Fix: `encodeURIComponent()` every path segment in the admin UI; add
`check (slug ~ '^[A-Za-z0-9_-]+$')` on `lens_shares`, `fleet_share` and
`org_invites.code`; regex-validate `:slug`/`:id` in `admin/server/index.ts`;
require a custom request header on all mutating admin routes (also closes
M6).

**H3 — Org live-link reconciler can be wedged into an endless write loop
by any contributor.**
`web/src/app/OrgLensShareSync.tsx:54` builds `live` unmemoized every
render; `:82` lists it in the memo deps; `:84-101` mutates on drift with
no error guard. `00069_org_contributions.sql:27` `quantity numeric check
(quantity > 0)` has no upper bound; `00065:35` caps the share payload at
64 KiB.
Exploit A: `POST /rest/v1/org_contributions {…, "quantity": 1e400}`.
PostgREST returns the numeric as a 401-digit bare JSON number →
`JSON.parse` → `Infinity` → `rowsPayload` → `JSON.stringify` writes `null`
→ next compare `Infinity === null` fails → every org owner's open tab
PATCHes `lens_shares` and refetches every ~1.5 s, forever.
Exploit B: insert ~600+ distinct `(subject_uuid, quality)` rows so the
computed payload exceeds 64 KiB; the PATCH fails the CHECK, the mutation
error re-renders, `live` gets a new identity, the effect re-arms: same
cadence, loops on failure. This is the exact class the 0.8.2 fixed-point
incident warned about.
Fix (both sides): `check (quantity > 0 and quantity <= 1e9)` on
`org_contributions.quantity`, `org_pledges.quantity`,
`lens_rules.max_quantity`; per-member contribution row cap (00074 probe
idiom). Client: `useMemo` `live` on `shares`; treat non-finite quantities
as 0 in `contributionsToStock`; stop after a failed PATCH
(`update.isError` guard / backoff).

### MEDIUM

**M1 — `org_contributions` UPDATE is table-wide and checks only
`user_id`.** `00069:52-59`. Insert requires `member_id` to be a membership
with a lens; update does not, so a user with a contributor membership in
X and a viewer membership in Y can `PATCH … {member_id:<Y viewer
membership>, org_id:Y}` — rows now sit in Y's pool from a lens-less
member; the detach wipe trigger never fires, only a kick clears them.
Fix: `grant update (quantity, updated_at)` only (the reconciler upsert
needs nothing else) and repeat `lens_id is not null` in the UPDATE WITH
CHECK.

**M2 — Lens ownership flips personal↔org through OR-combined UPDATE
policies.** `00062:33-37` ("own rows", FOR ALL) and `00072:32-35` ("org
lens owner update") are both permissive; the grant is table-wide. An org
owner can `PATCH lenses?id=eq.L {user_id:null, org_id:O}` to bypass the
5-org-lens cap (00074 guards INSERT only), or `{org_id:null, user_id:me}`
to privatise an org lens and strand co-owners' `lens_shares` rows.
Fix: `grant update (name, position, kind) on lenses` only.

**M3 — No Content-Security-Policy.** `web/vercel.json:36-42` sets
nosniff / X-Frame-Options / Referrer-Policy only. Supabase keeps the
refresh token in `localStorage`, so any future sink or compromised npm
dependency reads the session. Proposal below (§CSP); the hash in it is
the one that works in production — see the note on CRLF.

**M4 — Unbounded user text/JSON rendered to other users and to anon.**
Missing CHECKs: `users.handle` (`00006:13`; `grant update (handle)`
`00016:197` / `00061:102` — no UI uses it, curl can set a multi-MB value
that lands on public `/l/`, `/s/` pages and every org roster),
`fleet.name` (`00030:13`, copied into the public `ship_snapshot`),
`fleet_share.payload` (no size cap at all; owner-writable via "own rows"
FOR ALL and served to anon by `shared_ship`), `craft_presets.name`,
`locker_kits.name`, `transits.carrier`, `trades.peer_handle`,
`user_settings.value`. Handles are also non-unique and self-settable, so a
user can attribute a public share to a victim's name.
Fix: `char_length` CHECKs (handle ≤ 32, names ≤ 80), `pg_column_size
(payload) <= 65536` on `fleet_share`, unique index on `lower(handle)` or
accept non-uniqueness explicitly in the share page copy.

**M5 — Client-only caps.** `MAX_LENSES=5`, `MAX_RULES=30`
(`web/src/lib/api/lenses.ts:27-28`), `MAX_SHARES=10`
(`lensShare.ts:17`) have no DB counterpart; neither do contribution rows
per member nor `org_wishlist` entries. A 48h-old account can insert
unlimited 64 KiB anon-served `lens_shares` blobs. Fix: count probes in
INSERT policies (00074 pattern).

**M6 — Admin API is CSRF-able from any website while the stack is up.**
`admin/server/index.ts:222` `POST /api/ship-shares/:slug/revoke` needs no
body or header. Browsers resolve `*.localhost` to loopback; once the
self-signed cert is accepted, a form POST on any site revokes any public
ship share. Fix: custom header requirement + `Sec-Fetch-Site`/`Origin`
check on mutating routes.

**M7 — Desktop session and vision-API keys at rest in plaintext.**
`desktop/src/bosun/auth.py:85-92` (`~/.bosun/auth.json`, refresh token;
`chmod 0o600` is a no-op on NTFS), `config.py` (Anthropic/OpenAI keys).
Fix: DPAPI (`win32crypt.CryptProtectData`, user scope) or `keyring`.

**M8 — Once public with collaborators, tag creation becomes the
privilege boundary.** `.github/workflows/web-release.yml` runs prod
migrations with the admin DB URL and force-pushes `release` on any
`web-*` tag; `release-win.yml` ships an exe on any `[0-9]*` tag. Fix: tag
rulesets restricting creation to the owner; `environment:` with required
reviewers on the migrate step.

### LOW

- **L1 FK existence oracle.** `fleet_loadout.holding_id` (`00046:40`),
  `locker_slots.holding_id`, `trades.transit_id`, `wishlist_entries.preset_id`,
  `craft_log.wishlist_entry_id` accept any existing id; FK checks bypass
  RLS and WITH CHECK validates only the parent. Sequential bigints →
  count/track other users' holdings; `empty_ports_of_holding` (00056)
  flips a planted row on the victim's delete. Fix: add an ownership
  EXISTS on the child column to each WITH CHECK.
- **L2 `delete_account()` orphans `holding_changes`** (no FK by design,
  `00018:22`), including the 500-char free-text `note` (00057). Fix: delete
  them explicitly inside the function, as 00016 does for the dev user.
- **L3 User directory enumerable.** `"public read" on users using (true)`
  (`00006:108`) + `grant select` → `GET /rest/v1/users?select=id,handle,created_at`
  lists every account; `created_at` reveals who is inside the 48h cooldown.
  App only needs `.in('id', …)` lookups. Fix: SECDEF `handles_for(uuid[])`
  or a membership-scoped policy; at least drop `created_at`.
- **L4 Handle fallback can publish the email local part.**
  `00016_auth_lockdown.sql:51` — rare (OAuth metadata usually present) but
  world-readable via L3. Swap the order so `left(id, 8)` precedes the email.
- **L5 Sentry receives user uuids** via stringified query keys
  (`web/src/lib/query.ts` → `report.ts` `extra.key`), contrary to the
  stated "no user id" policy; `integrations: []` does not disable default
  integrations (console breadcrumbs carry PostgREST error objects). Fix:
  redact uuids in `reportQueryError`; `defaultIntegrations: false`.
- **L6 Sign-out does not clear the TanStack cache**
  (`web/src/lib/auth.tsx:57-60`); previous account's rows survive for
  `gcTime` on shared machines. Fix: `queryClient.clear()` in `signOut`.
- **L7 Pledge lifecycle columns forgeable** while `status='pledged'`
  (`pledged_at`, `confirmed_by`, …) and `org_wishlist.lead_user_id` /
  `orgs.default_lead_user_id` may point at a non-member whom
  `confirm_pledge` (00075) then honours. Same fix as H1 (column grants);
  FK the lead to `org_members`.
- **L8 Org existence oracle.** `org_contributor_count` (`00068:90-99`)
  and `org_lens_count` (00074) are SECDEF, authenticated-callable for any
  id, no membership check.
- **L9 `craft_item` executable by PUBLIC** (new signature in 00054 never
  revoked; inert because INVOKER + no anon grants). Extend rls-audit to
  all functions, not only SECDEF ones. `00061:58-61` grants SELECT on the
  policy-less market tables — inert, but drop it to keep intent explicit.
- **L10 scmdb-sink edge function.** `integrations.sink_token` has no
  length CHECK (self-settable to `"a"`); `event_id`/`event` unbounded and
  inserted before recognition; DB error text returned on 500; token in
  URL path lands in platform logs. Fix: `char_length(sink_token) >= 32`,
  length caps, generic 500s, consider hashing at rest.
- **L11 Desktop OAuth loopback has no `state`.** PKCE is correct and the
  listener is 127.0.0.1-bound, so a planted `?code=` only causes a failed
  exchange (login DoS), not account takeover. Add `state` and keep
  listening on mismatch.
- **L12 Workflow hardening.** Actions pinned by major tag, not SHA
  (`softprops/action-gh-release@v3` holds `RELEASES_TOKEN` — pin first);
  no top-level `permissions:` in five workflows; PyInstaller floats
  (`uv run --with pyinstaller`); no code signing or provenance on the exe.
- **L13 `rejectUnauthorized: false`** to hosted Supabase from
  `admin/server/index.ts:50` and `tools/data-sync/src/db.ts:47`. Pass
  Supabase's CA instead.
- **L14 `tools/data-sync/src/images.ts:88-100`** follows redirects
  anywhere and reads whole bodies (runner-only impact: memory/failed run).
  `market.ts:349` builds a RegExp from catalog names (crash risk only).
- **L15 `lens_shares` "own rows" outlives org membership** (`00065:44-50`
  OR'd with 00072): an ex-owner keeps SELECT/DELETE on org-lens links they
  minted. Tie the personal policy to lens ownership.

### INFO

- Self-referencing INSERT policies on `org_invites` (`00068:146-155`) and
  `org_pledges` (`00071:90-93`) only avoid Postgres' recursion check
  because the SELECT policies on those tables contain no sublink. Adding a
  `(select auth.uid())`-style select policy later would break minting /
  pledging at runtime. Move the counts behind SECDEF probes (00074 idiom).
- `assert_share_cooldown` (00077) reads `auth.users` as the function
  owner; confirm on hosted that the owning role can select it, otherwise
  share inserts error.
- One-off lens links burn on any JS-executing visit; Chrome prerender /
  Speculation Rules may consume one before the human sees it (plausible,
  untested). Gate on `document.prerendering` if it bites.
- Going-public hygiene: owner email in `web-release.yml:60`, local path in
  `tools/data-sync/refresh-crafting.ps1:5`, in-game handle in
  `desktop/tests/test_validate.py:53` / `extract/validate.py:294` and the
  refinery fixture PNGs, S3 bucket name + AWS account id (role ARN) in
  `docs/backup-runbook.md` and repo vars. No `LICENSE`, `SECURITY.md`,
  `CODEOWNERS`, or `.github/dependabot.yml` yet. `docker-compose.yml`
  mounts the Docker socket into nginx-proxy (read-only, standard, but
  host-root-equivalent if that image is compromised).
- Missing `Permissions-Policy`; HSTS is injected by Vercel's edge but not
  declared in `vercel.json`.

## CSP proposal (`vercel.json`, `"/(.*)"`, start as `-Report-Only`)

External origins the bundle actually touches: the Supabase project
(`connect-src`), Sentry ingest (`connect-src`), `media.starcitizen.tools`
and `cstone.space` (`img-src`). Fonts are bundled. No websockets. The only
inline script is the theme/font boot script in `web/index.html:13-22`.

**CRLF caveat:** the working copy is CRLF (`core.autocrlf=true`) but git
stores `index.html` as LF and Vercel builds on Linux. The production hash
is therefore the LF one below; a hash computed from the Windows checkout
(`ZuG2uF6w…`) would block the boot script. Recompute whenever that script
changes, or move it to a synchronous `/boot.js` and drop the hash.

```
default-src 'self';
script-src 'self' 'sha256-oAKh+yFo5KXAPWNpvnMuKHD2oeCviTWCpwjmS3CDyZo=';
style-src 'self' 'unsafe-inline';
img-src 'self' https://media.starcitizen.tools https://cstone.space;
font-src 'self';
connect-src 'self' https://tzzvoplvsgrygcarkkti.supabase.co https://*.ingest.us.sentry.io;
worker-src 'self';
frame-ancestors 'none';
form-action 'self';
base-uri 'none';
object-src 'none';
upgrade-insecure-requests
```

Add `Permissions-Policy: camera=(), microphone=(), geolocation=(),
payment=(), usb=()` in the same block. Verify `img-src` with
`select distinct split_part(image_url,'/',3)` over the catalog tables
before flipping from report-only.

## Verified as correct (so nobody re-checks)

- Dev-mode policies dropped in 00016; anon writes revoked there and again
  wholesale in 00061 with default-privilege revokes.
- No UPDATE policy lets a row move to another `user_id` outside the orgs
  layer; child tables check the parent in WITH CHECK.
- All RPCs (`upsert_holding`, `set_holding`, `move_holding`, `write_off_*`,
  `craft_item`, `undo_craft`, `roll_patch`, `stow_worn`, `equip_kit`,
  `share_ship`, `ship_snapshot`) are INVOKER with explicit `user_id =
  auth.uid()` on every row and `for update` locks; quantities ≤ 0 raise.
- `delete_account` is self-only; FK'd tables cascade.
- Org membership: no INSERT grant; `join_org` hard-codes `member`; role
  not updatable (column grant is `position`); last-owner guard; departure
  trigger promotes/destroys; non-members read nothing of an org.
- Invites: owner-only mint/read/revoke, ≤7 days, ≤50 uses, `for update`
  on consume, 72-bit codes; `invite_preview` authenticated-only; `/i/:code`
  joins only on an explicit click.
- Share links: 72-bit `crypto.getRandomValues` slugs; tables unreadable to
  anon; only `shared_ship`/`shared_lens` resolve by exact slug; snapshots
  contain no user ids, emails, locations or other holdings; tombstones and
  one-off burns are server-side; 00077 cooldown is a BEFORE INSERT trigger.
- Nothing exposes `auth.users`/email to clients.
- `OrgContributionSync` consumes only the user's own data; the triple FK
  pins contributions to own memberships; nobody can write rows for another
  user or an org they left.
- `bosun_sync` role: BYPASSRLS confers no table privileges; CRUD on catalog/
  market tables only; cannot touch user data or `auth`.
- OAuth: PKCE `?code=` flow, `redirectTo` is always same-origin, no
  `?next=`; identity comes only from the Supabase session.
- Storage keys validated on read; nothing stored is rendered as href/src.
- Fleet import picks typed fields (no prototype pollution); no regex on
  untrusted input beyond linear classes.
- Sentry: `sendDefaultPii: false`, no Replay, prod-only, query strings
  scrubbed, input/click breadcrumbs dropped.
- Admin: all SQL parameterised; API reachable only through the
  127.0.0.1-bound proxy; account delete requires the typed handle
  server-side; no CORS headers.
- data-sync: all external data parameterised; table/column names are
  literals; payloads zod-parsed; `transfer-user-data` requires explicit
  source/target/email and refuses same-URL.
- Workflows: no `pull_request_target`/`workflow_run`; no
  `${{ github.event.* }}` in `run:`; fork PRs get no secrets; DB URLs via
  `env:`, never echoed; OIDC subject ID-pinned; PutObject-only backup role.
- Desktop: no `verify=False`, no subprocess/shell, no auto-update; only
  the anon key; pushes use the user's JWT under RLS; the hotkey hook is a
  listen-only pynput hook in Bosun's own process (EULA posture intact).
- Secrets: no service-role JWTs, DB credentials, webhook URLs, OAuth
  secrets or PATs in tracked files or anywhere in `git log -p --all`; only
  `.env.example` files were ever tracked.

## Suggested order of work before going public

1. 00078: column-scoped UPDATE grants on `org_pledges`,
   `org_contributions`, `lenses`; UPDATE WITH CHECKs mirroring the INSERT
   predicates; owner moderation delete on pledges (H1, M1, M2, L7).
2. Same migration: `quantity <= 1e9` CHECKs, slug/code charset CHECKs,
   `char_length` on handle and names, `fleet_share.payload` size cap,
   `sink_token` min length (H3, H2-DB-side, M4, L10).
3. `OrgLensShareSync`: memoise `live`, clamp non-finite, stop on error (H3).
4. Admin UI/API: `encodeURIComponent` paths, slug regex on routes, custom
   header on mutating routes (H2, M6).
5. CSP report-only with the LF hash, then enforce (M3).
6. DB count caps for lenses/rules/shares/contributions (M5).
7. Tag rulesets + environment gating; SHA-pin `action-gh-release`; add
   `LICENSE`, `SECURITY.md`, `dependabot.yml` (M8, L12, INFO).
8. Desktop DPAPI for `auth.json`; `state` on the loopback callback (M7, L11).
9. The remaining Lows as a hygiene sweep.

## Resolution (2026-11-04, spec 038)

All findings addressed the same day; migration 00078 is applied to
bosun-dev and prime (ledger rows written), the rls-audit replay passes
with its new checks, web/admin typecheck and the touched test files
pass, desktop `make test` (78) and data-sync (114) pass.

| Finding | Fix |
|---|---|
| H1, L7 | 00078: `org_pledges` UPDATE grant → `(quality, quantity)`; insert policy forbids lifecycle stamps; cap via `org_open_pledge_count()` probe; `confirm_pledge` ignores a lead who left; lead pointers must name a member |
| H2, M6 | admin: `seg()` percent-encodes every path segment, `app.param` regexes for slug/uuid, mutating routes need `x-bosun-admin: 1` + same-origin `Sec-Fetch-Site`; 00078: slug/code charset CHECKs |
| H3 | 00078: `quantity <= 1e9` on contributions/pledges/rules/holdings; web: `live` memoised, `saneQuantity()` drops non-finite rows, no re-arm after a failed PATCH (both reconcilers) |
| M1 | 00078: contributions UPDATE WITH CHECK carries the contributor gate |
| M2 | 00078: `lenses` UPDATE grant → `(name, position)` |
| M3, I4 | `vercel.json`: CSP report-only (LF hash), HSTS, Permissions-Policy |
| M4 | 00078: NOT VALID length CHECKs, `fleet_share.payload` ≤ 64 KiB, one empty prod handle repaired |
| M5, INFO | 00078: `assert_row_cap()` BEFORE INSERT triggers (5/30/10/1000/200); invite + pledge counts moved to probes |
| M7, L11 | desktop: `secretstore.py` DPAPI envelope for `auth.json` and `api_key`s with one-way migration; `state` nonce on the loopback callback |
| M8, L12 | workflows: SHA-pinned actions, explicit `permissions:`, `environment: production` on the promote job, PyInstaller 6.22.3 pinned; `docs/github-rulesets.md` holds the ruleset commands (owner applies) |
| L1 | 00078: child-FK ownership in WITH CHECK (fleet_loadout, locker_slots, trades, wishlist_entries, craft_log) |
| L2 | 00078: `delete_account()` purges `holding_changes` |
| L3 | 00078: `users` SELECT → `(id, handle)` |
| L4 | 00078: signup handle never derives from the e-mail; blank names fall through |
| L5 | web: uuids redacted from reported query keys; console breadcrumbs dropped |
| L6 | web: `queryClient.clear()` on sign-out and on a cross-tab SIGNED_OUT |
| L8 | 00078: `org_lens_count` gated to members (`org_contributor_count` stays — the anon draft gate needs it) |
| L9 | 00078: `craft_item` / guard trigger EXECUTE hygiene; policy-less market grants dropped; test forbids anon EXECUTE on any function |
| L10 | 00078: `sink_token` ≥ 32, event bounds; edge function: length/type checks, generic 500s |
| L13 | data-sync: `sslOptionsFor()` verifies against the bundled Supabase Root 2021 CA (chain + hostname verified against the prod pooler) |
| L14 | data-sync: host allow-list, `redirect: 'manual'`, 64 KiB streamed cap; regex escape |
| L15 | 00078: personal `lens_shares` policy tied to lens ownership |
| INFO | LICENSE (MIT), SECURITY.md, dependabot.yml, relative path in `refresh-crafting.ps1` |

Accepted as-is: the in-game handle in OCR fixtures/tests; the bucket name
in the backup runbook; `admin/server/index.ts` keeps unverified TLS (a
local tool; the data-sync helper can be lifted later); handles stay
non-unique.

**Owner actions still open** (blocked for the agent as production
changes):

1. Prod Supabase auth → URL configuration: change
   `http://localhost:8734/callback` to `http://localhost:8734/callback*`
   (the desktop callback now carries `?state=`); without it desktop
   login times out.
2. Deploy the edge function: `supabase functions deploy scmdb-sink
   --no-verify-jwt` (or the Management API `functions/deploy` call).
3. Apply the rulesets / environment reviewers from
   `docs/github-rulesets.md` once the repo is public.
4. Flip the CSP from `-Report-Only` to enforcing after a few days with
   no reports.

**Where these stand on 2026-12-19:** 1 is done (the entry carries its
`*`). 2 is still open: production runs the function as deployed on
2026-07-20, without this audit's changes to it (bounded envelope
fields, database error text kept out of replies) — the database keeps
the same bounds, so what is missing is the tidier answer. 3 and 4 are
open and carried by the audit of 2026-12-18 and spec 066.
