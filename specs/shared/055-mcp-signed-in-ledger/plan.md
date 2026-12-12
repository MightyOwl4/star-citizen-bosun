# 055 — plan

Three layers, each closed on its own: the database decides what a
grant can read; the Worker only carries the token; Settings makes and
revokes grants.

## supabase/ — migration 00101

**Table `mcp_grants`** — `id`, `user_id` (→ users, cascade), `name`
(1–60 chars), `token_hash bytea unique` (sha-256 of the token),
`created_at`, `last_used_at`, `revoked_at`.

- RLS: the owner may `select` and `delete` their rows
  (`authenticated`). No insert or update policy — rows are born only
  through the function below, so a hash can never be planted.
- Explicit Data API grants (least privilege): `select, delete` to
  `authenticated`; nothing to `anon`.
- Cap: at most 10 live grants per user, as a `BEFORE INSERT` trigger
  (038's rule — never a policy subquery).

**`mcp_grant_create(p_name text) → table(id, token)`** — definer,
`authenticated` only. Makes 32 random bytes, returns them once as
`bsn_` + base64url, stores only the hash. The token never exists in
a table, a log or a response again.

**`mcp_grant_user(p_token text) → uuid`** — the single gate. Definer,
executable by **nobody** over the API (revoked from public, anon,
authenticated); only the read functions call it. Hashes the token,
finds a grant that is not revoked, stamps `last_used_at` (at most
once a minute, to keep reads cheap), returns the user id — or raises
`invalid_grant`. Revoking in Settings deletes the row; the next call
fails.

**Read functions** — `mcp_my_<thing>(p_token text, …) → jsonb`, each
definer with `search_path = public`, executable by `anon` (the
Worker's public key). Each one begins with `mcp_grant_user`, then
reads **only `where user_id = <that id>`**. Volatile (they stamp
last-used). They return ids and numbers, not names — the Worker
already holds the catalog and joins names there, so the functions
stay small and the build-version logic stays in one place.

| Function | Returns |
|---|---|
| `mcp_my_materials` | holdings: subject, location, exact quality, quantity, unit; boxes; what is locked or reserved, so "free" can be computed as the web does |
| `mcp_my_wishlist` | entries: blueprint, count, tier, position, preset slot qualities, material offsets |
| `mcp_my_fleet` | ships with their custom names, and each ship's loadout by port |
| `mcp_my_locker` | kits, slots and stash sets |
| `mcp_my_presets` | craft presets with their per-slot qualities |
| `mcp_my_history` | craft log, refinery orders with yields, trades, transits — newest first, `p_limit` (default 50, max 200), `p_before` cursor |

Each has a hard row ceiling and says when it was hit (`truncated:
true`) instead of silently cutting.

Nothing returns: e-mail, auth identities, UEX keys or accounts,
share-link slugs, org rows, settings.

**Smoke (in the migration's test file, run as the real roles):**
as `anon` — a good token reads its owner's rows and only those; a
bad, revoked or other user's token raises; `mcp_grants` is not
readable; `mcp_grant_user` is not callable. As `authenticated` user
B — cannot see or delete A's grants; cannot insert a row directly;
the eleventh grant is refused.

Applied to dev when written and to prod with its `_migrations` row,
per the standing rule — it adds objects only and changes nothing
existing.

## mcp/

- **Token in:** the Worker reads `Authorization: Bearer bsn_…` per
  request; the stdio entry reads `BOSUN_TOKEN`. Anything else in that
  header is ignored (the server stays usable signed out). The token
  is held for the request only — no cache keyed by it, no log line.
- **`ledger.ts`** — the signed-in counterpart of `catalog.ts`: one
  method per read function, calling `/rest/v1/rpc/…` with the public
  key and the token in the body. **Never cached across requests**
  (the catalog cache is shared per isolate; a ledger is one player's
  and changes by the minute).
- **Tools**, registered only when a token is present, so signed-out
  clients see exactly today's list:
  - `my_materials` — summary by default (per material: total, free,
    quality range, where); `material` / `location` / `min_quality`
    filters for detail. A whale's ledger must not become a whale's
    tool result.
  - `my_wishlist`, `my_fleet` (with loadout), `my_locker`,
    `my_presets`, `my_history`.
  - `what_can_i_craft` — 053's coverage arithmetic over free stock:
    per recipe, slots covered and "up to ~N" crafts; filters as in
    the advanced search. A **copy** of the web's rule, named as one.
  - `my_shortfall` — the wishlist against free stock: what is
    covered, what is short and by how much, in wishlist order. Also
    a copy of the web's allocation rule.
- **A bad or revoked token** is not a silent downgrade: the "my …"
  tools stay listed and answer with one clear line ("this connection
  was revoked — make a new one in Bosun → Settings → Connections").
- **Know-how:** the connection instructions gain a signed-in
  paragraph (what "free" means, locks and reservations, exact
  quality, that the ledger is the player's record and may lag the
  game); a `ledger` guide topic; the 054 `upgrades` topic gets the
  "check what they hold before recommending a craft" step.
- **Rate limit:** per-token, in the Worker (Cloudflare's rate-limit
  binding) — a guard against a looping agent, not a security control.

## web/

- **Settings → Connections** (a fourth tab): list (name, created,
  last used), "New connection" → name → the token shown once with a
  copy button and the exact lines to paste for Claude Code, Claude
  Desktop / Cursor, and claude.ai's connector dialog; revoke with a
  confirm.
- The disclosure sits above the "New connection" button, not behind
  it: what the connected AI can read, that it cannot change
  anything, where the data goes, how to cut it off.
- `/mcp` page: a "Signed in" section pointing here.
- Privacy page: the same statement, as a data flow the player starts.
- Language: a **connection** is one named grant; the term is used in
  routes, files and query keys.

## Order

Database first (it is the security boundary and is testable alone),
then the Worker against dev, then Settings. Ships as one web release
plus one owner-run Worker deploy; the Worker goes first — until the
Settings tab exists nobody can make a token, so it is inert.

## Decisions taken here — say if you disagree

1. Tokens **do not expire**; they show last-used and are revoked by
   hand. (An expiry would mean re-pasting config every N days for a
   read-only grant.)
2. Up to **10** connections per player.
3. "My" tools are **hidden** when no token is sent.
4. `what_can_i_craft` and `my_shortfall` are in the first version —
   without them the chat must redo Bosun's arithmetic from raw rows,
   which is exactly what the know-how tells it never to do.
