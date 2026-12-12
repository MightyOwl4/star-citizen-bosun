# 055 — MCP: your own ledger, signed in

*Scope: shared (`mcp/`, `supabase/` auth settings, a consent page in
`web/`). Status: **built on dev 2026-12-12 — awaiting the owner's Worker
deploy, a web release and an end-to-end try; two tools held back
(tasks.md B4).** Follows 054 (ships and fitting,
mechanics know-how); split from it by the owner 2026-12-12.*

## What

Signed in, the Catalog MCP can read the player's own Bosun ledger, so
a chat can answer for *this* player: "can I craft this from what I
have", "what should my Iron 970 become", "what am I short of for the
wishlist", "suggest the best upgrade for my Zeus that I can craft or
am close to". Read-only. Signed out, the server is exactly what it is
after 054.

## Why

It is the cheap answer to "an AI chat in Bosun": the player's own
Claude / ChatGPT plan does the talking, Bosun pays for no tokens
(decided 2026-12-12: the MCP route over on-site chat).

## Decisions (owner, 2026-12-12)

- **Everything in the ledger is readable** — Materials (with boxes,
  reservations, locks), wishlist, craft presets, locker, fleet and
  loadouts, craft and refinery history. Questions like "the best
  upgrade for my Zeus that I can craft or am close to" need several
  of them at once.
- **No Supabase token ever reaches an AI client.** Supabase's OAuth
  server was researched and rejected (spike log below): the token it
  issues is a full account token, so an agent could write to the
  database directly, past every validation the app does. User-scoped,
  but a landmine.
- **Bosun issues its own read grant**, and a **copy/paste token** is
  the first door: made in Settings, pasted into the AI client's
  configuration. One-click OAuth (the Worker as the sign-in server,
  minting the same kind of grant) is a later step, once the feature
  has proved useful.

## How it works, in plain terms

- In Settings the player makes a **connection**: gives it a name
  ("Claude on my laptop"), and is shown a token once. Bosun keeps
  only a fingerprint of it. The list shows each connection's name,
  when it was made and when it was last used; any can be revoked,
  and revoking cuts it off at once.
- The token goes into the AI client as a request header (Claude
  Code, Claude Desktop, Cursor, claude.ai's custom-connector dialog)
  or an environment variable (the local stdio package).
- With a token, the MCP offers the "my …" tools as well. Without
  one, or with a revoked one, it is the public Catalog and says so.
- The token can do exactly one thing: call Bosun's fixed set of read
  functions for its owner. There is no write function, so nothing an
  agent does with it can change the ledger.

## Boundaries (binding)

- Read-only by construction: the grant reaches a closed list of read
  functions, never the tables, never a write.
- The token is shown once and stored only as a hash. Bosun cannot
  show it again; a lost token is replaced, not recovered.
- The Settings page says in plain words that the player's ledger
  will be sent to the AI provider they connect, on their request,
  and can be cut off there. The privacy page gains the same
  statement.
- The signed-in player's own rows only. Organisations' shared
  inventories, other players' lenses and pledges are out.
- No tracking of what is asked: the Worker stays stateless and logs
  no queries. The only thing recorded is a connection's last-used
  time.
- Nothing personal in an answer beyond the ledger itself: no e-mail,
  no auth identities, no UEX keys, no share-link slugs.
- Signed-out behaviour does not change.

## Out of scope (first version)

- OAuth / one-click connect.
- Any write.
- Org inventories; the market listings of one's own UEX account.

## Spike log (2026-12-12)

**Answered from Supabase's docs, before any switch was flipped:**

- Still **beta**, on every plan, no extra charge.
- The access token is an **ordinary user JWT**: role `authenticated`,
  `aud: authenticated`, plus one extra claim, `client_id`. Supabase's
  own words: OAuth tokens have full access to the user's data, same
  as a session. Scopes (`openid email profile phone`) only shape the
  ID token; custom scopes are "planned". No audience binding to the
  MCP URL (a Custom Access Token Hook can rewrite `aud` per client).
  **So "read-only" is not something the token gives us** — the AI
  client holds a token that could write through the REST API as the
  player. Our Worker never writes, but the grant is wider than that.
- The fix Supabase documents: RLS can tell these tokens apart —
  `auth.jwt() ->> 'client_id'` is NULL for a normal session. One
  `AS RESTRICTIVE` policy per user table denying insert / update /
  delete when `client_id` is set makes the grant read-only in the
  database itself. This becomes a requirement of 055, with an RLS
  smoke run as `authenticated` with a `client_id` claim.
- Consent: `supabase.auth.oauth.getAuthorizationDetails / approve… /
  deny…` (present in the web's supabase-js 2.120). Revoking:
  `getUserGrants()` / `revokeGrant(clientId)` — a Settings list.
- Redirect URIs are exact-match per client; dynamic registration lets
  any client register (their caution), so the consent page must show
  where the code is going.
- Access token 1 h, refresh tokens rotate; refresh lifetime unstated.
- Not documented: Client ID Metadata Documents, the RFC 8707
  `resource` parameter, the registration endpoint path.

**Built, then removed the same day:** `mcp/spike/` — a Worker that
serves the protected-resource document, answers 401 with the
`WWW-Authenticate` pointer, verifies ES256 against the JWKS, and has
one tool reporting the token's claims and what RLS shows; and
`/oauth/consent` in the web. Both typecheck; locally the Worker's
discovery and challenge answer as intended, a forged token gets 401.

**Not run — superseded by the decision above.** Would have needed the dev switch: discovery metadata and
registration endpoint live; the full dance from Claude Code against
`localhost:8787`; RLS through the token; revoke cuts off; then
claude.ai, which needs the spike Worker deployed (owner-run).
