// The know-how layer: domain knowledge that travels WITH the server, so
// every MCP client gets it without installing anything. Three carriers:
// the initialize instructions, the guide tool topics, and MCP prompts.

export const INSTRUCTIONS = `Star Citizen game-data tools backed by SC Bosun (sc-bosun.space):
materials, crafting blueprints and costs, mining locations, player-market
price estimates. Read-only public game data — no account, no user data.

How to work with it:
- Resolve names first: find_entity returns uuids the other tools accept.
  Ambiguous names return a candidate list — pick and retry with the uuid.
- The natural chain for "how do I get X?": get_blueprint → crafting_cost
  → where_to_find (each raw material) → price_estimate (craft vs buy).
- For "what quality do I need / what will my craft be?": craft_outcome
  with concrete per-slot qualities — never improvise quality math.
- For set-level questions ("all materials that…") use list_materials;
  for "how do I obtain X" use material_sources — never enumerate by
  calling per-entity tools in a loop.
- Call guide({topic}) when you need the rules behind the data: 'start'
  lists the topics. Read guide('qualities') before reasoning about
  material quality, and guide('market') before comparing prices.
- Every answer stamps the game build it describes (default channel LIVE).
  crafting_data_version can be newer than the build string — crafting
  data is refreshed between builds. Prices carry their own patch tag.
- Hard rules baked into the data: quality is an EXACT 0-1000 value,
  never pooled or smoothed; price estimates never cross UEX quality
  brackets; thin market data is flagged, not hidden.`;

export const GUIDE_TOPICS: Record<string, string> = {
  start: `SC Bosun Catalog — orientation.

The data: per-build snapshots of Star Citizen game data (materials,
items, blueprints, ships, locations) plus a daily player-market price
feed. Sources: the SC Wiki API, scmdb crafting dumps, and Bosun's own
market observation history. Every answer states the build it describes;
ask for channel PTU/EPTU explicitly if you need a test-server snapshot.

Tool chain for most questions:
1. find_entity — resolve a name to a uuid (materials, items, ships).
2. get_blueprint / crafting_cost — what it takes to craft something.
3. where_to_find — where the raw materials occur.
4. price_estimate — what the player market pays, with reliability.

Topics: crafting, qualities, market, mining, versions.

One caveat to pass on to players: Star Citizen wipes player inventories
on some patches (it varies per patch — even point releases can wipe).
This server describes game rules and prices, not anyone's inventory.`,

  crafting: `Crafting know-how.

A blueprint's recipe is a list of SLOTS. Each slot offers one or more
input options; the FIRST option is the in-game default, the rest are
alternates a player can swap in. Options are either a material quantity
(in SCU) or another item (count) — item inputs mean sub-crafts, and
crafting_cost recurses through them (its bill assumes the default
option per slot; alternates can change the totals, so mention that).

min_quality on an option is a floor: the game refuses lower-quality
input. Quality MODIFIERS on a slot describe how input quality scales
the crafted item's stats: a piecewise curve from (start_quality,
modifier_at_start) to (end_quality, modifier_at_end). Better input →
better output; this is why "which quality should I feed it" matters.

Blueprints also carry: craft time, fabricator type/subtype (where it
can be crafted), whether it's available by default or needs unlock
missions. Some items have several blueprints; tools show the first and
say how many exist.

Reading the quality math (e.g. "I want a 33%-or-better item"): DO
NOT guess a formula — use the craft_outcome tool with concrete
per-slot qualities. What is known: input qualities AVERAGE across
slots (official guide), and the displayed item percent follows a
CALIBRATED model: % ≈ average input quality × 0.04, max ~40% at
all-q1000. The percent scale is brutal: a real Helix II fed copper
q958 + Sadaryx q797 + dismantle-grade iron lands near 30%, and
32-33% needs near-top-quality inputs in every slot — "33% or
better" is a high-end build, NOT a q330 shopping list. Per-stat
modifiers evaluate linearly within each curve segment and clamp
outside; multiplier properties span roughly ×0.8-1.2 (displayed
stat delta = modifier - 1), power is additive "pips". min_quality
floors gate each slot regardless.

Dismantling mechanics: the standard yield is 50% of the recipe
quantities, ROUNDED DOWN per material — odd recipe quantities lose
the half (3 in → 1 back). dismantle_returns shows the actual return
rows plus the efficiency in force.`,

  qualities: `The quality system — read this before reasoning about quality.

Quality is an EXACT integer 0-1000 per stack of material. Tier names
(the in-game gradations) are display brackets over those values — the
value is the truth, the tier is a label. Never average or pool
qualities across stacks; Bosun's rule is "exact quality or nothing."

Three special cases trip everyone up:
- q0 — shop-bought material stock. Not mined, not a gradation.
- q500 — what a SHOP-BOUGHT or LOOTED item dismantles into.
- Crafted items are different: dismantling a crafted item returns the
  EXACT qualities of the materials it was crafted from, not q500.

The dismantle blacklist: some materials are simply never recovered on
dismantle, whatever went in — tools flag these inline.

Separate concept: the market's UEX brackets (0, 1-499, 500-599, 600-699,
700-799, 800-899, 900-949, 950-1000) exist only for price estimates.
They are not the in-game tiers.`,

  market: `Market price know-how.

Prices come from Bosun's own history of player-market listings,
recomputed daily per (material, EXACT quality, buy/sell). They reflect
the player market, not NPC terminal prices.

Reading an estimate:
- based_on tells the blend window: "this patch, last week" is freshest;
  "this patch, last month" wider; "PREVIOUS patch, first week" means no
  current-patch data yet; "long-term benchmark" is the fallback across
  patches when the current window has under 3 listings.
- reliable:false means thin or noisy evidence — the reason says why
  (few listings, wide spread, previous patch only). The price is still
  shown; treat it as indicative, not bankable.
- The evidence line counts listings and what was ignored (storefront
  spam, sold-out relists).

Two hard rules: estimates answer per EXACT quality and only within the
same UEX bracket (asking q650 never gets a q905 answer, however close
the number looks); thin data is flagged, never smoothed into a nicer
curve. Off-bracket qualities in listings are often typos — that is why
brackets are walls.`,

  mining: `Mining and sourcing know-how.

where_to_find returns two complementary views:
- LOCATIONS with odds: group_probability is the chance the material
  group spawns at that location; relative_probability its share within
  the group; quality_range what spawns there. Sort by probability, but
  weigh the quality range — a rarer site with q700-900 beats a common
  q100-400 site if quality is the goal.
- DEPOSITS: the geology. A deposit type lists its material composition
  (share percentages), per-material quality distribution (min/mean/max)
  and cluster behaviour, plus the places that deposit type occurs.

Harvest flags say HOW you extract: ship_mineable (mining lasers),
ground_vehicle_mineable (ROC-class), fps_mineable (hand mining tool —
gems are typically here), harvestable (picked up by hand).

Raw ores refine into their refined form (get_material shows
refines_to). The market usually pays for the refined form; check both
with price_estimate before a run. Shop stock (q0) sometimes undercuts
mining for low-quality needs — where_to_find notes it when it exists.

KNOWN DATA GAPS: the wiki feed misses some acquisition routes,
especially materials that only come from dismantling specific items
or from missions. "Uncraftable and no locations" therefore does NOT
prove a material is unobtainable. Where Bosun has curated field
knowledge, get_material and where_to_find attach it as field_notes —
trust those over an empty location list.`,

  versions: `Version stamps — what the indirection means.

Every snapshot answer carries:
- build: the game build the snapshot was scraped from (e.g.
  4.10.2-LIVE.12881860) and its channel.
- crafting_data_version: the scmdb crafting dump inside that snapshot.
  Crafting tables are refreshed IN PLACE between builds, so this can be
  newer than the build string — trust it for crafting specifics.
- Market answers carry their own patch tag plus computed_on (prices are
  daily and global, not snapshot-scoped).

Channels: LIVE is the real game (default); PTU/EPTU/TECH-PREVIEW are
test servers — pass channel explicitly to query them. "Current build"
always means the newest COMPLETE snapshot on the channel.

If two answers disagree, compare their stamps first: a q-value or
recipe that changed between builds is a patch change, not an error.`,
};

/** Curated field knowledge the wiki feed doesn't carry. Keyed by a
 * normalized fragment of the material name; served as field_notes on
 * get_material / where_to_find. Keep entries dated and sourced. */
export interface FieldNote {
  as_of: string;
  notes: string[];
}

export const FIELD_NOTES: Record<string, FieldNote> = {
  sadaryx: {
    as_of: 'patch 4.10, curated 2026-11-07 by the Bosun maintainer',
    notes: [
      'q500 Sadaryx: dismantle any laser head — standard 50% yield, and since the recipes use odd quantities the return rounds DOWN.',
      'High-quality Sadaryx comes ONLY from Rockbreaker missions (introduced in 4.9) at the QV Breaker stations in the Nyx system (starcitizen.tools/QV_Breaker_stations): hand-mined, a few clusters per run, roughly a dozen gems total.',
      'Practical: the missions are lengthy and some players specialize in farming them — trading for high-quality Sadaryx is usually more time-efficient than harvesting it yourself.',
    ],
  },
};

export interface PromptDef {
  name: string;
  description: string;
  args: { name: string; description: string; required: boolean }[];
  build: (args: Record<string, string | undefined>) => string;
}

export const PROMPTS: PromptDef[] = [
  {
    name: 'craft-plan',
    description:
      'Full plan to craft an item: recipe, total bill of materials, where to source each input, and craft-vs-buy market comparison.',
    args: [{ name: 'item', description: 'The item to craft', required: true }],
    build: ({ item }) =>
      `Build me a complete crafting plan for "${item}" in Star Citizen, using the SC Bosun Catalog tools.

Steps: resolve the item with find_entity (ask me to pick if ambiguous); read guide('crafting') and guide('qualities') if you have not yet; get_blueprint for the recipe and quality modifiers; crafting_cost for the full bill of materials; where_to_find for each raw material (best locations with quality ranges); price_estimate for the key materials to compare mining vs buying.

Present it as: (1) recipe summary with craft time and fabricator, (2) shopping/mining checklist with locations and target qualities, (3) what input quality buys me in output stats, (4) rough market cost to just buy the inputs, flagging any unreliable prices. State the game build the plan describes.`,
  },
  {
    name: 'mining-run',
    description:
      'Plan a mining run for a material: where to go, expected qualities, and what the haul is worth.',
    args: [{ name: 'material', description: 'The material to mine', required: true }],
    build: ({ material }) =>
      `Plan a mining run for "${material}" in Star Citizen using the SC Bosun Catalog tools.

Resolve it with find_entity; read guide('mining') and guide('market') if you have not yet; use get_material for harvest methods and refining target; where_to_find for locations, odds and quality ranges; price_estimate for both the raw and refined form at realistic qualities from those ranges.

Present: (1) recommended locations ranked with reasoning (probability AND quality range), (2) extraction method and what to bring, (3) expected value per SCU raw vs refined with reliability caveats, (4) the build and patch the data describes.`,
  },
  {
    name: 'price-check',
    description:
      'Quick market read for a material at a quality, with the reliability caveats spelled out.',
    args: [
      { name: 'material', description: 'The material to price', required: true },
      { name: 'quality', description: 'Exact quality 0-1000 (optional)', required: false },
    ],
    build: ({ material, quality }) =>
      `Give me a market read for "${material}"${quality ? ` at quality ${quality}` : ''} using the SC Bosun Catalog tools.

Read guide('market') if you have not yet. Resolve with find_entity, then price_estimate${quality ? '' : ' at the qualities that matter for this material (check get_material for its tier structure first)'} for both sell and buy. Explain what the blend window and evidence mean for how much to trust each number, and note the bracket rule if my quality has no estimate. Keep it short: price(s), trust level, one-line recommendation.`,
  },
];
