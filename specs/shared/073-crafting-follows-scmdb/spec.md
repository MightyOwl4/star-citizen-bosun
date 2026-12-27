# 073 — Crafting follows SCMDB

Asked for by the owner on 2026-12-27. Status: **draft, first round of questions answered** (2026-12-27);
what is left is in the last section. Scope: shared — the data sync, the database, web,
the Catalog MCP.

## What and why

Two things are wrong with crafting in the Catalog today, and one
source fixes both.

**More than half of the blueprints cannot be crafted by anyone, and
Bosun shows them like the rest.** The Crafting list holds every
blueprint in the game files. For most of them no mission, no event
and no trader ever hands the blueprint out. A player skimming for
something to craft reads past hundreds of entries that are not there
to be had.

**Crafting is a week behind after every patch.** The catalogue is
taken from the Star Citizen Wiki, which needs a week or so after a
patch (5.0.0 went live on 2026-12-19; on 2026-12-27 the wiki still
answers with 4.10.3). SCMDB publishes the same day or the next, and
for crafting it already knows more than the wiki does.

So: crafting is taken from SCMDB, on SCMDB's schedule, and with it
comes the one fact the wiki does not have — which blueprints are
given out, and by what. Everything else in the Catalog stays on the
wiki and catches up when the wiki does. The version chip says how
far along the catalogue is.

## Words

- **Reward pool** — a list in the game files of blueprints one kind
  of reward draws from. A mission, an event or a trader points at a
  pool.
- A blueprint is **given** when a reward pool holds it:
  - **given now** — a mission in the current build points at the
    pool;
  - **given, not by a current mission** — the pool exists, no current
    mission points at it: events that are over or come round again,
    Wikelo's trades, rewards of earlier patches. A player may well
    own it, and can craft it;
  - **no known source** — no pool holds it. As far as the game files
    say, nobody has the blueprint. (The last wipe of blueprints was
    4.8, so the pools of today still tell nearly the whole story.)
- **Part** (of the catalogue) — a group of game data that comes from
  one source at one time: crafting, items and ships, mining, prices.
- **The game's build** — the build the live game is on, as Bosun's
  patch watch knows it; not the build of any one part.

## What a player sees

### On the Crafting list

- A switch **Hide blueprints with no known source**, on unless the
  player turns it off. With it on, those blueprints leave the list
  and the counts; the number hidden is said next to the switch.
- The advanced search follows the same switch.
- With the switch off, a blueprint with no known source carries a
  subdued red **✕** where the others carry the grey "not mine" tick,
  so it is told apart at a glance.
- A blueprint the player has marked as theirs is always shown, with
  its ordinary "mine" tick, whatever the pools say. The player's own
  record wins.
- The few blueprints every player starts with count as given.

### On a blueprint's page

Where the page says "unlocked via 3 missions" today, it says which of
the three states the blueprint is in, in words:

- given now: how many missions give it (the count Bosun has today);
- given, not by a current mission: said so, with the kind of source
  when the game files name one (an event, Wikelo);
- no known source: said in those words.

Which missions exactly stays on SCMDB, one link away, as today.

### The version chip

The chip in the header shows one build today ("PU 4.10.3") and its
note says everything reads from it. That stops being true the day
crafting moves ahead of the rest.

- The chip shows **the game's build** — what the live game is on,
  whether or not Bosun has any of its data yet.
- A thin bar along the chip's bottom edge shows what Bosun actually
  holds: how much of the catalogue is on that build. Full when every
  part is, partly filled while a part waits for its source. The
  parts weigh the same: crafting, items and ships, mining.
- A click opens the drill-down: one line per part — what it is,
  which build it describes, where it comes from, when it was last
  refreshed — and one sentence on why a part can lag ("items and
  ships come from the Star Citizen Wiki, which follows a patch by
  about a week").

Nothing else on the site changes its look while parts differ.
Crafting is a closed topic: its blueprints, slots and stats are read
together. What a blueprint makes is an ordinary item, and the
ordinary item pages keep describing the build they came from.

### In the Catalog MCP

- A blueprint says which of the three states it is in, and the kind
  of source when known.
- The list tools can leave out blueprints with no known source.
- "Before proposing a craft" guidance gains one line: a blueprint
  with no known source is not something to earn.
- Every answer keeps stamping its build; crafting answers stamp the
  crafting build.

## How it works (what, not how)

- The sync reads SCMDB's crafting file and its mission file on its
  own schedule, apart from the wiki run, and writes crafting for the
  build SCMDB describes: blueprints, ingredients, slots, stat curves,
  dismantle rules — and each blueprint's reward pools with whether a
  current mission points at them.
- **Every** blueprint comes from SCMDB, not only the new ones: the
  list of blueprints is SCMDB's list.
- A blueprint new in a patch can make an item the wiki has not
  described yet. The blueprint is shown with what SCMDB knows about
  the item (its name, its crafted stats); the rest of the item's page
  fills in when the wiki catches up.
- Blueprints come in shapes not seen before 5.0 — the Stoic
  suppressor is craftable with no quality requirement and, it seems,
  no improvement from quality. A blueprint without quality floors or
  without stat curves is shown as what it is, never dropped for
  being unusual.
- When the wiki's snapshot for the same build arrives, the two join
  up and the bar is full. Nothing the player saved (presets, wishes,
  crafted items) is tied to the crafting build in a way that breaks
  across that join.
- If SCMDB cannot be read, crafting stays as it is — the rule that a
  failed read never empties crafting stays in force.
- The wiki's own "available by default" and "missions" numbers are
  kept as a second opinion: a blueprint the wiki calls default or
  mission-given is never hidden.

## Out of scope

- Which missions give a blueprint, their places and reputation
  steps: SCMDB's own site does that well.
- Moving materials, ships, components or mining off the wiki.
- Telling a player which given blueprints they could still earn
  today. That needs the mission chains and their standing.
- Using players' own blueprint records to decide what is obtainable.
  That would pool players' data; it is not done.

## Commitment

- **§1 The game** — untouched. Only public data files are read.
- **§2 Money** — none.
- **§3 Players' data** — none read or kept: this is game data only.
  Explicitly not done: counting which blueprints players own to
  learn which exist (see Out of scope). A player's own mark only
  affects their own list.
- **§4.2 In the open** — SCMDB becomes the first source of crafting
  data, and the Thanks page says so: its credit moves up and names
  it as the primary source for crafting — blueprints, slots, stat
  curves and reward pools (owner, 2026-12-27). The wiki's credit is
  reworded to what it still gives. Nothing new is read about a player, so nothing is added to
  the Privacy page.

No promise is touched beyond the credit.

## Research (2026-12-27)

- The wiki's API answered `4.10.3-LIVE.13165946` on 2026-12-27; the
  SCMDB mirror (KrovaxCode/SCMDB_DATA, the feed the sync already
  reads) held `5.0.0-live.13486822`.
- Catalogue, 4.10.3: 1,633 blueprints — 8 available by default, 702
  with at least one mission, 923 with neither. The wiki counts
  current missions only: FR-66 and FR-76 (Xenothreat rewards in 4.9)
  have zero in every snapshot Bosun holds, 4.9.0 included, so looking
  back through Bosun's own history adds nothing.
- SCMDB's `merged-<build>.json` has `blueprintPools`: 221 pools, each
  with a name, a `source` tag and its blueprints by record id. The
  ids match `crafting_blueprints-<build>.json` exactly (no pool entry
  without a blueprint). Sources seen: `blueprintmissionpools`,
  `48blueprints`, `collectorwikelo`, `vanduulincursion`,
  `xenothreat2rewards`, `ors`.
- For 5.0.0, 1,721 blueprints: 762 in a pool a current mission points
  at, 95 only in pools no current mission points at, 864 in no pool.
  The FR-66 is in `BP_REWARDS_Xenothreat2_85_01`
  (`xenothreat2rewards`), which no current mission points at.
- The 864 in no pool: 674 personal gear, 190 vehicle gear — mostly
  armour colour variants and magazines.
- "A current mission points at a pool" was measured by finding the
  pool's id anywhere in the mission records. The exact field was not
  traced; the plan must.
- Crafting already carries its own data version inside a snapshot
  (`crafting_meta.scmdb_version`), and `sync:crafting` already
  refreshes crafting in place between wiki builds — but only for
  blueprints the wiki snapshot has. 5.0.0 has 88 more blueprints than
  4.10.3.

## Decided (owner, 2026-12-27)

1. The middle state is craftable. Metamaterials and the like are
   used in the game (Wikelo's trades); they are transient but real.
   Only blueprints in no pool are hidden.
2. Reputation unlocks come through missions, so the pools cover
   them. No second way of getting a blueprint is assumed.
3. Crafting is steered to SCMDB because the wiki follows a patch by
   a week or so.
4. Two builds side by side are acceptable: crafting is a closed
   topic, and outside it the items are ordinary items. The version
   chip gets a progress bar along its bottom edge and a drill-down on
   click.

5. The switch is on by default, and the advanced search follows it.
   Off, a blueprint with no known source is marked with a subdued
   red ✕ in place of the grey tick — unless the player owns it.
6. The third state is called **no known source**. The wipe was 4.8,
   so the check is still fairly reliable.
7. The bar counts three equal parts: crafting, items and ships,
   mining. Prices are not a part.
8. All blueprints are switched to SCMDB's, and new ones show at once.
   5.0 brought many blueprints for Nyx's missions, with corner cases
   not seen before (the Stoic suppressor).
9. The chip shows the live game; the bar and the drill-down show
   what Bosun holds. Crafting is the part that matters most to
   players, except when a ship is released.
10. First run: crafting moves to 5.0.0 as soon as this is built,
    without waiting for the wiki.
11. **Left out of Crafting altogether**: a hand-kept list of
    blueprints that are not crafting in the player's sense. It starts
    with the ten "mission items" of 5.0.0 — Wikelo's eight
    Metamaterial Tests, the Probe and the TH-01 Propulsor — which
    have no quality effect and are made for one errand. They are not
    listed, hidden or not, whichever source describes them; the four
    the Catalog already had are taken out. (No player record points
    at any of the ten — checked 2026-12-27.) This also removes the
    only ingredient Bosun could not name, Pouchweed.
12. An ingredient Bosun has no record of is still never invented: if
    one turns up later, the blueprint is shown with that ingredient
    marked **pending** until the wiki describes it.
13. The wiki as a source of crafting is an emergency setting: for the
    day SCMDB closes or the game's files can no longer be read. It
    gives no slots, no curves and no reward pools.
14. Dismantle returns for blueprints the wiki has not described stay
    empty; nothing is done about it here.

## Still open

1. The words for the first two states ("given now", "given, not by a
   current mission") were proposed and not objected to; they can
   still change when seen on the page.
2. If the patch watch has no reading of the live game, the chip
   falls back to the newest build any part describes. Proposed, not
   answered.
