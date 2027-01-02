// The know-how layer: domain knowledge that travels WITH the server, so
// every MCP client gets it without installing anything. Three carriers:
// the initialize instructions, the guide tool topics, and MCP prompts.

/** Said only signed out: with a connection token the server also reads
 * its owner's ledger, and the two statements must not contradict. */
const PUBLIC_ONLY_MARK = '${PUBLIC_ONLY}';
const PUBLIC_ONLY_TEXT = ' Public game data — no account, no user data.';

const BASE_INSTRUCTIONS = `Star Citizen game-data tools backed by SC Bosun (sc-bosun.space):
materials, crafting blueprints and costs, mining locations, player-market
price estimates, ship ports and the components that fit them. Read-only.\${PUBLIC_ONLY}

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
- For a ship loadout or upgrade: ship_ports → fitting_candidates →
  get_component. The tools return numbers, never a "best": ask what
  the ship is for, and read guide('upgrades') before recommending.
- Call guide({topic}) when you need the rules behind the data: 'start'
  lists the topics. Read guide('qualities') before reasoning about
  material quality, and guide('market') before comparing prices.
- Every answer stamps the game build it describes (default channel LIVE).
  crafting_data_version can be newer than the build string — crafting
  data is refreshed between builds. Prices carry their own patch tag.
- Hard rules baked into the data: quality is an EXACT 0-1000 value,
  never pooled or smoothed; price estimates never cross UEX quality
  brackets; thin market data is flagged, not hidden.`;

/** Appended to the instructions when the request carries a connection
 * token (055): the "my …" tools exist and what their numbers mean. */
export const INSTRUCTIONS = BASE_INSTRUCTIONS.replace(PUBLIC_ONLY_MARK, PUBLIC_ONLY_TEXT);
export const INSTRUCTIONS_SIGNED_IN_BASE = BASE_INSTRUCTIONS.replace(PUBLIC_ONLY_MARK, '');

export const SIGNED_IN_INSTRUCTIONS = `SIGNED IN: this connection can also read the player's own Bosun
ledger — my_materials, my_wishlist, my_fleet, my_locker, my_presets,
my_blueprints, my_history. Read-only: nothing here can change it.
- It is the player's RECORD in Bosun, as they last updated it; it can
  lag the game, and patches wipe inventories.
- my_materials with no arguments is a summary; filter by subject for
  exact qualities and places. Quality is exact — never average it.
- Quantities are what is held, NOT what is free: the wishlist
  reserves stock in priority order. Check my_wishlist before calling
  anything spare, and say so when you estimate.
- For "what can I craft / upgrade from what I have": my_materials →
  get_blueprint (slots, floors) → craft_outcome with the qualities
  actually held. For a ship: my_fleet → ship_ports →
  fitting_candidates, then check the inputs against my_materials.
- BEFORE proposing any craft, call my_blueprints with the item
  names: materials do not help without the blueprint. A blueprint
  the player does not have is something to earn (missions — it says
  how many, and points to scmdb.net for which), never a craft for
  today.
- Never repeat the connection token, and never ask for it.`;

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
Ships: ship_ports → fitting_candidates → get_component.

Topics: crafting, qualities, market, mining, versions; and for ships
and components: upgrades, signatures, stealth, power, shields,
armor, quantum, quantum_travel.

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
can be crafted), and where the blueprint comes from (source.state):
- now: given by default, or by a mission, event or trade running today.
- earlier: the game holds it as a reward, but no current mission gives
  it (a past event). Whoever earned it can craft it; nobody can earn it
  today.
- none: no known source. Not craftable unless the player owns it, and
  not something to earn.
Some items have several blueprints; tools show the first and say how
many exist. A few blueprints are left out on purpose: mission items
made for one errand (Wikelo's Metamaterial Tests and the like).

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

Every price is in the good's NATIVE unit — the unit it is counted in
when a player holds it — and the answer names it (unit, unit_price):
- "scu": what goes through the refinery, ore and refined, and bulk
  cargo. price_per_scu is answered as well.
- "piece": gems (Hadanite, Dolivine, Carinite (Pure), Jaclium,
  Saldynium…), hand-gathered goods, and every item. There is no
  per-SCU price for these — never convert one, and never multiply a
  per-piece price by an SCU quantity.
Multiply a price only by a quantity in the same unit.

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
- crafting_build: the game build the crafting answers describe. Right
  after a patch it is AHEAD of build: blueprints, recipes and curves
  are the new patch's, while item stats, ships and mining are still the
  previous build's until the rest catches up. Say so when it matters.
- Market answers carry their own patch tag plus computed_on (prices are
  daily and global, not snapshot-scoped).

Channels: LIVE is the real game (default); PTU/EPTU/TECH-PREVIEW are
test servers — pass channel explicitly to query them. "Current build"
always means the newest COMPLETE snapshot on the channel.

If two answers disagree, compare their stamps first: a q-value or
recipe that changed between builds is a patch change, not an error.`,

  upgrades: `Choosing a ship component — read before recommending one.

"Best" has no formula. It depends on what the ship is FOR, and the
player decides the trade-off. Ask what the ship does before you
recommend; if they already said, rank on what that job needs.

- Chain: ship_ports (what the hull has) → fitting_candidates (what
  fits, with numbers) → get_component / get_blueprint / craft_outcome
  (one candidate in depth).
- State the candidates' numbers on the stats the player cares about,
  and say what each choice costs elsewhere (power draw, signature,
  durability). Never crown a winner on a stat the player did not name.
- A real trade-off: for a mining ship the better power plant is the
  one with the most pips WHILE keeping EM down — a loud plant is
  easier for pirates to find. A combat ship weighs it the other way.
- Crafted quality is a ladder of effort, not one target. A component
  crafted from q950 materials is excellent and hard to craft or
  expensive to buy; one from q750 materials is still well above
  anything looted or bought in a shop, and far more affordable — a
  sound stop on the way. Offer both rungs (crafted_at_q750 / q950).
- Not every part deserves the effort. For a part that matters little
  to the ship's job, an upgrade is worth it only when it crosses a
  line that matters — a cooler that frees a power pip — otherwise
  say so and leave it.
- Shop and looted components carry base stats; they are the baseline
  an upgrade is measured against.
- Bosun cannot say where a component is sold or for how much.`,

  signatures: `Signatures — how a ship is seen.

A ship is detected by what it emits, on three channels: EM (powered
systems), IR (heat), CS (cross-section: the hull's physical profile,
fixed by the ship, larger from the side and top than head-on). The
observer's radar reads the target's STRONGEST channel only, scaled
by the radar's sensitivity to it, against the background noise where
the target sits. Quieter on the loudest channel = seen from closer.

The community's working formula (as printed by SPViewer's Radar
Detection Calculator, spviewer.eu; CIG publishes none):
  distance in m = (emission - ambient x (1 - piercing)) x sensitivity
taken for the loudest channel. Sensitivity and piercing belong to the
OBSERVER's radar; bigger radars are more sensitive (about 0.8 at
size 1, 0.9 at size 2, more above). Worked: EM 24,000, no ambient
noise, a size 1 radar at 0.8 -> seen from about 19,200 m.

Since Alpha 4.7 (as of 5.0, by community testing and guides):
- EM and IR are read passively. CS is NOT: a cross-section shows
  only to an active PING. A ship that is dark on EM and IR is found
  by pinging, and the one who pings gives itself away.
- Power given to the radar does NOT change how far it detects. It
  sets the aim-assist range (where the lead pips appear): about
  900 m at low power to 1,100-1,300 m at full on a size 1 radar —
  the min/max assist distances in the data. No source shows power
  changing resource (mining) detection either; that one is
  unconfirmed, say so.
- Resource signatures (RS) are what a mining scan reads: a rock
  cluster shows a multiple of its ore's base value, which names the
  ore, not its quality. Radars carry their own resource sensitivity.
  Bosun holds no RS table — published ones disagree; do not quote
  one as fact.
- 5.0 fixes, no change to the model: a disabled ship's EM drops to
  zero; passive radar no longer marks every crate on a cargo grid.

Bosun does NOT compute a detection range — never quote one as
Bosun's. It does not hold a ship's total signature. When the player
gives the numbers (the HUD shows own emission and ambient noise),
the formula above may be applied, named as a community estimate.

What the data holds:
- em_signature on power plants, shields, quantum drives, radars and
  coolers: that component's contribution while running.
- ir_signature on coolers only.
- radar_sensitivity (0.75 – 0.95) and aim-assist distances on radars.
- ONE em_signature per component, and one power_draw: not how EM
  changes with the pips given to it.
- NOT held: a hull's cross-section, a ship's total signature, the
  thrusters' and weapons' share, a radar's piercing or its
  per-channel and resource sensitivities.

What moves a signature in play (community, not verified by Bosun):
which systems are installed and switched on; engines and thrusters
are a large part of EM while burning; energy weapons add heat;
coolers carry heat away and are themselves emitters.

Compare components for a quiet ship at EQUAL JOB DONE — EM per pip
delivered, signature per cooling delivered — not in isolation.`,

  stealth: `Stealth — what makes a ship hard to find. Read 'signatures' first.

- Lower the loudest channel first; the others do not matter until it
  stops being the loudest.
- Component class is the main lever. Classes in the data: Civilian,
  Military, Industrial, Competition, Stealth. Community convention:
  Stealth trades performance for low emissions; Military performs
  and survives well and is loud; Competition performs best and is
  fragile and hot; Industrial is durable and efficient but slow;
  Civilian sits in the middle. That is a starting guess — the actual
  numbers are in fitting_candidates, and they are what counts.
- Running fewer systems, at lower power, is free stealth.
- Since 4.7 the hull's cross-section is seen only by a ping, so a
  ship quiet on EM and IR is not given away by its size alone —
  until somebody pings.
- Crafting does NOT change a component's signature: no recipe moves
  EM or IR. The indirect route is crafting a power plant for more
  pips at the same EM.
- In lawful space ships are said to keep a minimum signature
  (community; unverified).`,

  power: `Power — pips.

- Power is counted in pips. A power plant supplies them
  (power_output); most components draw them (power_draw).
- A ship that cannot feed everything leaves something under-powered —
  which is why a plant with more pips, or a component that draws one
  less, can matter more than a better headline stat elsewhere.
- Crafting a power plant adds pips as a WHOLE NUMBER ADDED to the
  base — the one crafted property that adds instead of multiplying.
  crafted_at_q<N> and craft_outcome give the number; never estimate
  it as a percentage.
- More output generally comes with more EM. Compare plants on pips
  AND em_signature together.

SEVERAL PLANTS DO NOT SUM. A ship with n plants running gets
  total = for each plant: round(output / n) + size × (n − 1)
Two size-2 plants of 18 give 9 + 2 and 9 + 2 = 22, not 36. Two of 20
give 24. Two size-3 plants of 23 or of 24 both give 30. Two size-4
plants of 29 give 38. Two size-2 plants of 21 give 26 (10.5 rounds
up). One plant alone gives its full output.
What follows:
- A second plant is mostly REDUNDANCY, a few pips on top. Never weigh
  a hull by plants × output; ship_ports gives the stock total.
- On a two-plant hull, +2 output on BOTH plants is +2 pips for the
  ship, and +1 on one plant may round away to nothing. Work the rule
  with the crafted numbers before promising a gain.
- Lose one of two plants and the survivor gives its full output: an
  18 + 18 ship drops from 22 to 18, not to 11.
- Source: the Star Citizen Wiki's data dumper (community-derived, not
  a CIG statement); it matches the wiki's ship totals and two
  in-game readings. Bosun has no reading for hulls with three or
  more plants — say so there.
- Coolers are different: their cooling simply adds up.`,

  shields: `Shields — what a shield stops.

These values are identical on every craftable ship shield in the
data, so they are rules of the system, not of a model:
- Energy, distortion, thermal, biochemical and stun damage: absorbed
  fully.
- PHYSICAL (ballistic) damage: absorbed at most 45%. The rest passes
  through to the hull — this is why ballistics work against shields.
- Resistance (the share of absorbed damage shrugged off): physical
  up to 25%, distortion 75 – 95%, everything else none.

What differs per shield:
- shield_strength: the pool. The headline; crafting raises it.
- shield_regen: pool per second once regenerating.
- regen_delay_damaged / regen_delay_downed: seconds before
  regeneration starts after a hit, and after the shield fully
  dropped (roughly twice as long).
- integrity: the generator's own health as a component.

A big pool with a long delay and a smaller pool with a short delay
suit different fights — ask how the player fights; do not assume.

SPARE GENERATORS. A ship runs at most TWO shield generators at a
time, however many ports it has (the limit is in the ship's game
data; it is 2 on every hull Bosun checked, fighters to capitals).
- A hull with four or six generators has the pool of two. The others
  are spares: when a running one is destroyed the next takes over
  (community testing since 4.5; the takeover timing is not known to
  Bosun).
- So more shield ports mean staying power under component damage,
  not a bigger pool. Never multiply shield_strength by the port
  count beyond two; ship_ports says how many are installed and how
  many run.
- Power plants are NOT spares in this sense — all of them run, but
  their output does not sum: guide("power").`,

  armor: `Armor — what the hull stops.

Ship armor (since 4.7; community-sourced, not verified by Bosun):
- Every hull has a deflection threshold per damage type. A shot whose
  damage is below it bounces off and does nothing while the armor is
  intact. It is PER SHOT, not per second — small hits do not add up.
- A shot that clears the threshold is still reduced by the armor, by
  a different share for physical and for energy damage.
- The threshold falls as the armor wears down, so small weapons start
  to bite on a damaged ship.
- Dropping a shield therefore does not guarantee hull damage.

Bosun's data holds NO hull armor thresholds. Never quote one; say
that weapon size against target size is the question and the numbers
live in-game.

Personal armor (in the data, checked in-game):
- Each piece has a damage multiplier per type. The multiplier is
  damage TAKEN: 0.6 means 40% resistance.
- Heavy / medium / light sit at about 40% / 30% / 20% physical.
- Crafting scales the RESISTANCE, not the multiplier: 40% crafted at
  +10% is 44%, at +15% is 46%.`,

  quantum: `Quantum drives — speed alone misleads.

A jump is spool-up, accelerate, cruise, brake — then a cooldown
before the next one.
- quantum_speed is cruise speed. It matters only on a jump long
  enough to reach it.
- accel_stage_1 / accel_stage_2 decide how fast the drive gets
  there. On a short hop the drive never reaches cruise —
  acceleration is the stat that counts.
- spool_up is paid before every jump; cooldown after every jump
  (1.5 – 3 times the spool time in the data).
- quantum_fuel_burn is what a jump costs, in SCU of quantum fuel
  per Gm travelled (1 Gm = 1,000,000 km). Tank size / burn = range
  in Gm. It is set by the drive's size and class, not its model:
  about 0.005 at size 1 (stealth 0.004), 0.018 – 0.022 at size 2,
  0.036 – 0.039 at size 3. A bigger drive in the same hull burns
  several times more per Gm. Measured in game (5.0): a size 1 drive
  matched its figure; a size 3 drive used 10 – 35% less than its
  figure, less on a short jump. Treat range as an estimate, and say
  so. The game's route planner labels its fuel figures SCU but they
  are thousandths of one.
- fabricator_fuel_figure is the "Quantum Fuel Burn … per Km" line
  the fabrication kiosk prints. It is NOT consumption: jumps are not
  charged by it, and it even ranks drives the other way round (a
  stealth drive shows a high figure and burns the least). Quote it
  only so a player can match what the kiosk shows; never compute
  range or trip cost from it.

Match the drive to the work, and ASK which the player does:
- Many short hops (moon to moon looking for ore, station to
  surface): quick spool, short cooldown and strong acceleration beat
  top speed. A fast drive with a slow spool and cooldown is the
  wrong drive here.
- Long hauls across a system: cruise speed and fuel burn first;
  spool and cooldown are paid once and vanish in the trip.

Crafting raises quantum_speed, lowers fabricator_fuel_figure and
adds integrity. Whether the lower figure makes a crafted drive burn
less fuel is NOT known: the real rate (quantum_fuel_burn) has no
crafting property, so do not promise fuel savings from a craft.
Crafting does NOT change spool, cooldown or acceleration — for
those the choice of model is the only lever.

One community source says spool time is set mostly by the ship since
an earlier patch; treat a drive's spool figure as a comparison
between drives, not a promise of seconds in the cockpit.

Routing is part of the trade-off (player practice, from the Bosun
maintainer; not game data):
- Two different ambushes wait on the predictable routes:
  - Interdiction, on the straight lane between popular places: a
    ship fitted for it pulls others out of quantum, and the ambush is
    where they drop.
  - Camping at orbital markers (OM points), which a route around a
    planet passes through. No interdiction device is needed there:
    every ship drops at the marker anyway and is stuck until its
    cooldown ends and the next target is locked. A capital ship with
    a beam weapon or a squad of fighters waiting nearby can destroy a
    smaller ship in that window.
- A dog-leg avoids both: break out in open space, route to a body off
  the direct line (a moon behind the destination), drop out well
  short of it, then jump direct. More jumps, so spool and cooldown
  are paid more often — and a short cooldown is also less time stuck
  after any drop. One more reason they matter to a hauler
  carrying value, not only cruise speed.

For "how long does this jump take": guide('quantum_travel') has the
travel-time model and the time each drive needs to reach cruise.`,

  quantum_travel: `Quantum travel time — a community model, not game data.

Source: the Star Citizen Wiki guide "Quantum travel mechanics"
(starcitizen.tools, CC BY-SA 4.0), fitted by players to in-game
position-over-time curves in Alpha 4.10.0. Times are APPROXIMATE:
say so, name the patch, and never promise seconds. The guide covers
travel time only — nothing on fuel, spool, cooldown or range.

The shape of a jump:
1. Accelerate from rest to cruise speed, in two stages.
   - Stage 1: constant acceleration a1 (accel_stage_1) up to an
     engagement speed Ve.
   - Stage 2: acceleration climbs evenly from a1 to a2
     (accel_stage_2) until quantum_speed (Vmax) is reached.
2. Cruise at Vmax, if the jump is long enough.
3. Brake: the mirror of the acceleration, same time, same distance.
The ship and its load do not change any of this; only the drive does.

Formulas (km, s; get_component gives km/s and km/s²; 1 Gm = 1e6 km):
- T1 = Ve / a1                      D1 = a1 × T1² / 2
- T2 = 2 × (Vmax − Ve) / (a1 + a2)
- T  = T1 + T2 — time to reach cruise
- D  = a1 × (T1² + T2²) / 2 + (a2 − a1) × T2² / 6 + Ve × T2
- Jump of length L, when L ≥ 2 × D:
  time = 2 × T + (L − 2 × D) / Vmax
- When L < 2 × D the drive never cruises: it accelerates to the
  halfway point and brakes. If L / 2 ≤ D1, time = 2 × √(L / a1).
  Past that there is no simple formula — interpolate between that
  figure and 2 × T, and call it an estimate.
Add spool_up before the jump; the model starts when the ship moves.

Ve is NOT in Bosun's data. Size 1 drives have no stage 1 (Ve = 0,
T1 = 0). For the others take T1 from the table: Ve = a1 × T1.

Crafting moves only Vmax: a1 and a2 stay stock. Each extra km/s of
cruise speed adds 2 / (a1 + a2) seconds to T — a faster crafted
drive takes LONGER to reach cruise and wins only on the cruise leg.
On a jump shorter than 2 × D, crafted speed buys nothing.

Checked against Bosun's data: the Spicule (a1 6,558, a2 9,449 km/s²,
Vmax 273,936 km/s) gives T2 = 23.7 s and D1 = 0.5 Gm, as the table
says. A 20 Gm jump on it: 2 × 36.5 + (20 − 9.2) Gm / Vmax ≈ 112 s.

Time T (s) and distance D (Gm) to reach cruise, with stage 1 time
T1 (s), stock drives, 4.10.0 — name size T1/T/D:
S4: Allegro 83.2/170.5/59.8 · Frontline 79.4/146.1/40.4
S3: Erebos 45.8/134.3/39.5 · Agni 40.6/114.8/32.1 ·
Impulse 48.7/130.1/34.4 · Kama 44.6/115.3/29.3 ·
Tyche 54.1/135.6/33.8 · TS-2 37.4/93.4/22.8 ·
Fissure 53.5/130.8/31.5 · Ranger 51.2/122.5/29.0 ·
Metis 59.5/136.5/31.0 · Vesta 49.6/115.9/26.5 ·
Wanderer 56.3/123.3/26.6 · Echo 59.5/131.6/28.6 ·
Balandin 44.2/94.2/19.5 · Drifter 62.6/124.3/24.2 ·
Pontes 48.7/94.7/17.8
S2: SunFire 11.0/36.8/5.6 · Hemera 12.0/39.4/5.9 ·
Huracan 10.6/33.8/4.8 · SparkFire 12.1/37.0/5.1 ·
Flash 12.7/38.3/5.2 · Bolon 11.7/34.0/4.4 · Aither 14.1/39.8/5.0 ·
Spicule 12.8/36.5/4.6 · XL-1 9.8/27.5/3.4 · Torrent 14.0/38.5/4.7 ·
Sojourn 13.4/36.0/4.3 · Khaos 15.5/40.1/4.6 · Yaluk 13.0/34.2/4.0 ·
Odyssey 14.7/36.2/4.0 · Cascade 15.5/38.8/4.3 · Bolt 15.1/37.0/4.0 ·
Yeager 11.6/27.8/2.9 · Quest 16.4/36.6/3.6 · Nova 16.7/37.2/3.7 ·
Crossfield 12.7/28.0/2.7
S1 (T1 = 0), T/D: FoxFire 13.4/1.5 · Atlas 14.4/1.6 ·
Colossus 12.6/1.3 · LightFire 13.4/1.4 · Burst 14.1/1.4 ·
Goliath 12.6/1.2 · Hyperion 14.4/1.3 · Spectre 13.4/1.3 ·
VK-00 10.3/0.9 · Rush 14.1/1.3 · Voyage 12.9/1.1 · Eos 14.4/1.2 ·
Vulcan 12.6/1.1 · Expedition 12.9/1.0 · Flood 14.1/1.1 ·
Zephyr 13.4/1.1 · Siren 10.3/0.8 · Wayfare 12.9/0.9 ·
Drift 13.4/1.0 · Beacon 10.3/0.7

Reading the table: a size 1 drive is at cruise within about 1 Gm
and 13 s; a size 3 needs 20 – 40 Gm and about two minutes, so
inside one planet's moons a big drive never reaches its top speed.
If the table and get_component disagree for a drive, the build has
moved on: trust the stats, recompute, and say the table is older.`,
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
