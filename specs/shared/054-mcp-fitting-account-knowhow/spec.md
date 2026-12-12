# 054 — MCP: ships and fitting, your own Materials, game mechanics

*Scope: shared (`mcp/` only). Status: **implemented on dev 2026-12-12 — awaiting the owner's
Worker deploy and acceptance.** Know-how accepted as v1 (owner:
"needs more careful tuning and some experiments"); draft kept in
`knowhow-draft.md` with its source tags. Builds on 040. The signed-in half (part B
below) is its own feature: **055**.*

## What

Two additions to the Catalog MCP server here (A and C), a third in 055 (B), so an AI chat can answer
the questions it cannot answer today:

**A. Ships and fitting.** "What is the best cooler for my Zeus?" The
server knows ships only by name today (`find_entity` resolves a hull,
nothing more). It gains the ship's ports — which slots a hull has, of
what type and size, and what it ships with — and the components that
fit a slot, with their stats, so a chat can list the candidates for a
slot and compare them. Where a candidate is craftable, the answer
carries what crafting can add to it (the recipe page's crafted
numbers), since "best" in 4.x includes "best I can craft".

**B. Your own ledger — moved to 055.** Signed in, the same chat can read what the
player holds: "can I craft this from what I have", "what should my
Iron 970 become", "what am I short of for the wishlist". Read-only.
Signed out, the server is exactly what it is today.

**C. Game mechanics.** The server already carries know-how with it —
the `guide` tool's topics (crafting, qualities, market, mining,
versions), the connection instructions, and three prompts. That layer
grows topics that explain the mechanics behind the numbers:
signatures and emissions, detection range, what makes a ship
stealthy, armor, what shields and armor each stop.

## Why

- A is the data Bosun already holds and the web already uses (Fleet,
  ship pages, loadouts) — the MCP simply does not expose it.
- B turns the MCP from a reference into an assistant for *this*
  player. It is the cheap answer to "an AI chat in Bosun": the
  player's own Claude / ChatGPT plan does the talking, Bosun pays for
  no tokens (decided 2026-12-12: the MCP route over on-site chat).
- C: a model given numbers without the rules invents the rules. The
  existing topics exist for exactly that reason.

## On "a skill"

An MCP server cannot install a skill into the client, and does not
need to. What it can carry, and already does: **instructions** sent
when the client connects (always in context), **tools** whose results
are text (the `guide` tool — the model fetches a topic when it needs
it), and **prompts** (templates the user picks from a menu). The
`guide` tool is the skill-shaped part: knowledge loaded on demand, in
every client, with nothing to install. C extends it.

## What the data supports today (checked 2026-12-12)

- `vehicles`, `vehicle_ports` (port type, sub-type, size min/max,
  editable, the default equipped item), `vehicle_stats`, `item_ports`
  (ports on items — turrets, racks), `item_stats`. All public-read.
- Component stats per item: power draw, EM / IR signature, cooling
  rate, shield strength and regen, quantum speed and timings, armor
  damage multipliers, armor signature emission — the keys the recipe
  page's Specifications block now names (`web/src/lib/productStats.ts`).
- Not in the data: where a component is sold and for how much (the
  catalog has no shop inventory), and ship-level derived numbers such
  as total signature or detection range.

## Boundaries (binding)

- Read-only, for both the catalog and the player's data. The MCP
  never writes, in any mode.
- Signed-out behaviour does not change: same tools, same answers.
- The player's data goes to the AI provider the player chose, on the
  player's request. The sign-in step says so in plain words.
- A token gives access to that player's rows only, through RLS as
  `authenticated` — no service key, no superuser connection, in the
  Worker or anywhere else.
- No answer the data cannot back: "best" is a comparison on named
  stats the player can see, never a verdict the server made up.
  Mechanics topics state what is verified and what is not.
- The rules the MCP applies stay copies of the web's (040): one
  source of truth per rule, the MCP's copy named as a copy.

## Out of scope

- Any write: crafting, moving stock, wishlist edits.
- On-site chat, Bosun-paid tokens.
- Organisations' shared inventories (lenses, pledges) — later, if B
  proves useful.
- Shop prices for components; a full ship DPS / signature calculator.

## Decisions (owner, 2026-12-12)

1. **Split.** 054 = A (ships and fitting) + C (mechanics know-how):
   catalog only, no account, no new user data. 055 = B, the signed-in
   ledger.
2. **"Best" is not formalised.** It depends on what the ship is for —
   the owner's example: for a Mole the best power plant is the most
   pips *while keeping EM down* (harder for pirates to spot); no rule
   can encode that. So the tools return every named stat of every
   candidate, sortable by any of them, and the *chat* ranks on the
   trade-off the player states. The know-how teaches the model to ask
   what the ship does before it recommends. The 026 primary stat is
   only the default sort.
3. **Crafted values are a range of effort, not one ceiling.** A q950
   shield is great and hard to craft or expensive to buy; a q750 one
   is still far better than a looted or bought one and much more
   affordable — a sound stop on the way. And for a part that matters
   little, crafting is only worth it when it crosses a line (a cooler
   that frees a power pip), otherwise not at all. So a craftable
   candidate reports its stat at several qualities the caller names
   (default: base, q750, q950), never one "best" number, and stock
   components that cannot be crafted stay in the list — they are the
   baseline an upgrade is measured against. Choosing is a
   conversation between player and agent; the server supplies the
   numbers for it.
4. **Know-how: draft first.** An initial set of mechanics topics is
   drafted for the owner's read before anything ships
   (`knowhow-draft.md`): signatures, stealth, power, shields and
   armor, quantum travel, choosing an upgrade. Quantum gets its own
   topic at the owner's request — speed alone misleads: a fast drive
   with slow spool and cooldown is the wrong drive for hopping moons
   in search of ore, and the right one for a cross-system hauler.
   Topics expand later as needed.

## Tools (shape, for the plan)

- `ship_ports` — a hull's ports: name, type, sub-type, size range,
  editable or fixed, the component it ships with (with that
  component's stats when known). Wikelo variants collapse to the base
  hull (existing rule).
- `fitting_candidates` — the components that fit a port (type and
  size), each with its named stats, class and grade, whether it is
  craftable, and for craftable ones the crafted stat at the requested
  qualities. Sort by any stat; default the type's primary.
- `get_component` — one component in full: stats, ports of its own,
  blueprint link.
- `guide` gains the mechanics topics; the connection instructions
  gain the fitting chain and the "ask what the ship does" rule.

Stat names, units and transforms are a copy of
`web/src/lib/productStats.ts` and `componentStats.ts`, named as
copies (040's rule).
