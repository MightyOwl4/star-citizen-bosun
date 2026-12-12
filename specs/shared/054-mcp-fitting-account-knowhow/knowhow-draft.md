# 054 — mechanics know-how, first draft (for the owner's read)

These become `guide` topics: text the model fetches when it needs the
rule behind a number. They are written *to the model*, so they say
what to do with the data as much as how the game works.

Every statement is marked by where it comes from:

- **[data]** — read from Bosun's catalog (4.9.0 / 4.10.3 snapshots).
- **[owner]** — the owner's in-game knowledge, 2026-12-12.
- **[community]** — fan wiki and guides found 2026-12-12; not checked
  in-game by us, and some of it predates 4.10.
- **[?]** — I believe it, could not source it. Strike or confirm.

Nothing marked [community] or [?] ships until you have read it.

---

## Topic: `upgrades` — choosing a component

"Best" has no formula. It depends on what the ship is for, and the
player decides the trade-off — ask before recommending. [owner]

- State the candidates' numbers on the stats the player cares about,
  and say what each choice costs elsewhere (power draw, signature,
  durability). Do not crown a winner on a stat the player did not
  name. [owner]
- Example of a real trade-off: for a mining ship the best power plant
  is the one with the most pips *while keeping EM down* — a loud
  plant is easier for pirates to find. A combat ship weighs it the
  other way. [owner]
- Crafted quality is a ladder of effort, not a single target. A
  component crafted from q950 materials is excellent and hard to
  craft or expensive to buy; one from q750 materials is still well
  above anything looted or bought in a shop, and far more affordable
  — a sound stop on the way to the q950 one. Offer both. [owner]
- Not every part deserves the effort. For a part that matters little
  to the ship's job, an upgrade is worth making only when it crosses
  a line that matters — a cooler that frees a power pip — otherwise
  leave it. [owner]
- Shop and looted components are the baseline an upgrade is measured
  against; they are not crafted and carry base stats. [data]
- Bosun cannot say where a component is sold or for how much. [data]

## Topic: `signatures` — being seen

A ship is detected by what it emits. Three channels: [community]

- **EM** (electromagnetic) — from powered systems.
- **IR** (infrared) — heat.
- **CS** (cross-section) — the hull's physical profile; fixed by the
  ship, not by its components.

How it becomes a detection range: the observer's radar looks at the
target's **strongest** channel, scaled by the radar's sensitivity to
that channel, against the background noise where the target is
(other emitters nearby raise it). Quieter on your loudest channel =
seen from closer. [community] The exact formula is not published and
Bosun does not compute a detection range — never quote one. [data]

What the catalog holds: [data]

- `EM Signature` on power plants, shields, quantum drives, radars and
  coolers — that component's contribution while running.
- `IR Signature` on coolers only.
- A radar's `Sensitivity` (0.75 – 0.95 on the craftable ones) and its
  aim-assist distances.
- Personal armor carries its own small EM / IR emission per piece.
- Not held: a hull's cross-section, a ship's total signature, the
  thrusters' and weapons' share.

What moves a signature in play: [community]

- Which systems are installed and switched on. Powering down what you
  do not need lowers EM.
- Engines and thrusters are a large part of EM while burning; energy
  weapons add heat.
- Coolers carry heat away — a stronger cooler helps IR, and is itself
  an emitter.

So when comparing components for a quiet ship, compare their
signature numbers at equal job done (pips delivered, cooling
delivered), not in isolation. [owner, generalised]

## Topic: `stealth` — what makes a ship hard to find

- Lower the loudest channel first; the other two do not matter until
  it stops being the loudest. [community, follows from the above]
- Component **class** is the main lever. The classes in the data are
  Civilian, Military, Industrial, Competition and Stealth. [data] By
  community convention: Stealth trades performance for low emissions;
  Military performs and survives well and is loud; Competition
  performs best and is fragile and hot; Industrial is durable and
  efficient but slow; Civilian sits in the middle. [community] Treat
  that as a starting guess and read the actual numbers — they are in
  the candidate list, and they are what counts.
- A small hull has a small cross-section no component can buy. [?]
- Running fewer systems, at lower power, is free stealth. [community]
- Crafting does not change a component's signature: no recipe in the
  data moves EM or IR. Crafting a power plant for more pips at the
  same EM is the indirect route. [data]
- In lawful space ships are required to keep a minimum signature.
  [community]

## Topic: `power` — pips

- Power is counted in pips. A power plant supplies them
  (`Power Output`); most components draw them (`Power Draw`). [data]
- A ship that cannot feed everything must leave something
  under-powered — which is why a plant with more pips, or a component
  that draws one less, can matter more than a better headline stat
  elsewhere. [owner, generalised]
- Crafting a power plant adds **pips, as a whole number added to the
  base** — it is the one crafted property that adds instead of
  multiplying. A recipe says how many at a given material quality;
  use `craft_outcome` for the number. [data]
- More output generally comes with more EM. Compare plants on pips
  *and* EM together. [owner]

## Topic: `shields` — what a shield stops

Read from the 61 craftable ship shields; these values are **identical
on every one of them**, so they are rules of the shield system, not
of a model: [data]

- Energy, distortion, thermal, biochemical and stun damage: absorbed
  fully (absorption 1).
- **Physical (ballistic) damage: absorbed at most 45%** (absorption
  0 – 0.45). The rest passes through the shield to the hull. This is
  why ballistics work against shielded ships.
- Resistance — the share of absorbed damage the shield shrugs off:
  physical 0 – 25%, distortion 75 – 95%, everything else none.
  [data; the reading of the min–max pair as a range that depends on
  shield state is ?]

Per shield, the numbers that differ: [data]

- `Shield Strength` — the pool. The primary stat; crafting raises it.
- `Regeneration` — pool per second once regenerating.
- `Regen Delay — Damaged` / `— Downed` — seconds before regeneration
  starts after a hit, and after the shield has fully dropped (roughly
  twice as long). A big pool with a long delay suits a fight you
  leave; a short delay suits one you stay in. [the consequence is ?]
- `Integrity` — the generator's own health, as a component that can
  be shot.

## Topic: `armor` — what the hull stops

Ship armor (since 4.7): [community]

- Every hull has a deflection threshold per damage type. A shot whose
  damage is below the threshold **bounces off and does nothing** while
  the armor is intact. It is per shot, not per second — many small
  hits do not add up.
- A shot that clears the threshold is still reduced by the armor, by
  a different share for physical and for energy damage.
- The threshold falls as the armor is worn down, so small weapons
  start to bite on a damaged ship.
- Dropping a shield therefore does not guarantee hull damage: light
  weapons can stall on a heavy hull's armor.
- Turrets and thrusters are weak points with their own values.

Bosun's catalog does not hold a hull's armor thresholds. Do not quote
one; say that weapon size against target size is the question, and
that the numbers live in-game. [data]

Personal armor: [data, in-game checked 2026-09-01]

- Each piece has a damage multiplier per type (physical, energy,
  distortion, thermal, biochemical, stun). The multiplier is damage
  *taken*: 0.6 means 40% resistance. Bosun shows the resistance.
- Heavy / medium / light sit at about 40% / 30% / 20% physical.
- Crafting scales the **resistance**, not the multiplier: 40% crafted
  at +10% is 44%, at +15% is 46%.
- A piece also has temperature limits (crafting widens them) and a
  radiation capacity and dissipation rate.

## Topic: `quantum` — choosing a quantum drive

Speed is the number everyone reads and it misleads. A jump is four
things in a row: spool up, accelerate, cruise, slow down — then a
cooldown before the next one. [owner + community]

- `Speed` is the cruise speed. It only matters on a jump long enough
  to reach it. [community]
- `Acceleration — Stage 1 / Stage 2` decide how quickly the drive
  gets there. On a short hop the drive spends the whole trip
  accelerating and braking and never reaches cruise — acceleration is
  the stat that counts. [community]
- `Spool-Up Time` is paid before every jump; `Cooldown` after every
  jump, before the next can engage. [community] In the data cooldown
  runs 1.5 to 3 times the spool time, typically a little over twice. [data]
- `Quantum Fuel Burn` is fuel per distance: it sets range on a tank
  and cost per trip. [the unit is ?]

So match the drive to the work: [owner]

- **Many short hops** — moon to moon looking for ore, station to
  surface: quick spool, short cooldown and strong acceleration beat
  top speed. A fast drive with a slow spool and cooldown is the wrong
  drive here.
- **Long hauls** across a system: cruise speed and fuel burn come
  first; spool and cooldown are paid once and vanish in the trip.
- Ask which the player does before recommending.

Crafting a drive raises `Speed` and lowers `Fuel Burn`, and adds
integrity. It does not change spool, cooldown or acceleration — if
those are what the player needs, the choice of model is the only
lever. [data]

One source says spool time is set mostly by the ship's archetype
since an earlier patch, with the drive contributing less; if so, a
drive's spool figure is a comparison between drives, not a promise of
seconds in the cockpit. [community, single source]

---

## Not drafted — say which you want next

Coolers and heat; weapons (damage types, why a distortion gun reads
differently); mining lasers and modules; radar beyond sensitivity;
salvage and tractor beams; radiation and temperature for suits.
