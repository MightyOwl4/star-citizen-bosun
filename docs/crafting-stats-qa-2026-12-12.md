# Recipe page stat QA — 2026-12-12

Scope: the crafting recipe page (`/crafting/:blueprintUuid`), three
sections — the header and crafted-stats panel (top), the slot cards
with sliders (mid), the raw "Product stats" dump (bottom). Top and mid
were fixed in this run; the bottom is reported only.

Method: the dev dataset (LIVE 4.9.0, 1,591 recipes, 52 type/subtype
groups). 62 recipes were opened in the browser, at least one per group
and a second where a group carries a different set of crafted
properties. Separately, every recipe's crafted properties were checked
against the item's stats in the database (does each property have a
line to land on), and all 56,241 raw stat rows of the 1,588 craftable
items were aggregated by key.

## What was wrong, and what changed (top + mid)

| # | Finding | Reach | Now |
|---|---------|-------|-----|
| 1 | A crafted property with no base stat in the data produced no line up top — the slider moved a % the panel never mentioned. Worst case: no panel at all. | backpacks (8 recipes), all 4 clothing recipes, Integrity on all 96 ship guns, fire rate (23 personal weapons) and recoil (32) on charged-mode and similar weapons, Tripledown Pistol (all 5 properties) | every property a slot moves gets a line; without a base it shows the summed % alone ("Integrity — +4.20%") |
| 2 | 24 ship guns got no weapon panel: their fire mode has a type but no name, and the panel keyed on the name. They showed a lone "Impact Force — +5%". | NDB/ATVS/DR repeaters, Suckerpunch, EVSD and others | detected by type as well; the mode is titled from its sequence entry |
| 3 | Fire mode titles repeated engine jargon — "Single (sequence)", "Rapid (rapid)", "Damage Beam (beam)" — and two same-named modes were indistinguishable ("Burst (burst)" twice). | every weapon | the name alone; twins get their rate ("Burst · 900 RPM", "Burst · 825 RPM") |
| 4 | Multi-damage weapons listed three unlabelled "DPS" lines. | Parallax, Novian crossbow, other electron/stun weapons | "Energy DPS", "Distortion DPS", "Stun DPS" |
| 5 | Small numbers rounded the craft away: Quantum Fuel Burn "0.04 → 0.03" for a −8.66% change, salvage Speed "0.15 → 0.16". | quantum drives (57), salvage modifiers (5) | fractions keep three significant digits: "0.0361 → 0.0329", "0.15 → 0.165" |
| 6 | Quantum Speed in raw m/s: "585,715,600 m/s". | quantum drives | km/s: "585,716 km/s" |
| 7 | Chips showing no-data values: "Mag: 0" on energy ship guns, "0 kg", manufacturer "Unknown"; a pistol's 1.495 kg rounded to "1 kg". | scattered | hidden when empty; mass under 10 kg keeps a decimal |
| 8 | Slot named `<= PLACEHOLDER =>` (the game's own data). | 12 slots, tractor beams / salvage heads | "Part 1" |
| 9 | A slot with no modifiers showed a slider and nothing else. | Plating Barrier, Main Valve, Support Structure, every magazine, mission parts | a note: "moves no stat — any quality does the job" (with the minimum quality when there is one) |
| 10 | Header: "craft time 0m" for a 10-second recipe; "unlocked via 0 mission(s)". | mission parts; every recipe with no mission source | "10s"; "no known unlock source"; "1 mission" / "12 missions" |
| 11 | An untouched lower-is-better line (Spread, recoil) painted its "—" red. | every weapon | neutral |
| 12 | Dismantle-blacklist warning sat in a bar above the page body, far from the material. | every recipe with a blacklisted material | a badge in the slot card after the material name ("⚠ on dismantle blacklist"); a click opens the explanation |

No overflow or clipped label was found in the top or mid sections at a
1,288 px viewport; every overflow the scan flagged is in the bottom
section (below).

## Open — data, not presentation

- **Quality tiers missing**: Saldynium (Ore) (7 recipes) and Yormandi
  Eye (1 recipe) have no tier ladder — synced or curated — on both dev
  (4.9.0) and prod (4.10.3). Their slots show no snap stops and rest at
  q500, where every modifier is ±0. Sadaryx and Carinite are covered by
  the curated vocabulary. Fix = two entries in
  `shared/vocab/quality-tiers.json`, once the constants are observed.
- **Distortion ship guns** (8: ATVS, DR Model-XJ1/2/3, Suckerpunch ×3,
  EVSD): `ammo|damage.energy` is a 0.0001 stand-in; the real number
  sits in `ammo|detonationDamage.distortion` (81, 57.9, 25.7 …). The
  page now shows the % alone. Wiring the detonation damage in is one
  line, but whether the crafted % applies to it is unverified.
- **Ship guns carry no `health` stat** (all 96): Integrity can only
  ever be a %.
- **Backpacks and clothing carry no resistance or temperature stats**
  (12 recipes): their lines stay %-only.
- **Recoil of exactly 0** with a crafted % (Parallax, BR-2 shotgun:
  "0° → 0° −22.96%") — the base is most likely missing rather than
  zero. 32 personal weapons have no recoil stats at all.
- **Mining lasers**: "Impact Force" is the game's name for the
  property; the base is one of two beam DPS values and which one the %
  lands on is unverified, so it stays %-only (17 recipes).
- **Units not asserted**: Beam Force (2,250,000 — newtons?) and Max.
  Volume (300,000) on tractor beams, salvage Efficiency / Speed /
  Radius (multipliers). Left bare rather than guessed.
- **Chiron Arms Purgatory Camo**: the one Arms recipe whose Insulative
  Liner moves nothing (212 of 213 move temperature).
- "Signal Provessor" (radar slot) is the game's own typo.
- 57 recipes move no stat at all: 36 magazines, 17 backpacks, 3 Misc,
  1 Cargo. They get no stats panel; a magazine's capacity is in the
  name only.

## Bottom section — "Product stats" raw dump (not changed)

188 distinct keys (array indices collapsed) in six groups: `base` 84,
`fire_modes` 52, `ammo` 32, `damage_resistance` 13, `signatures` 4,
`magazine` 3. Labels are the raw key paths.

**The "unlabelled last row"** is not a row without a key: it is `tags`
(and, one row up, `name`). The value is long, cannot wrap, and squeezes
its own label to zero width before spilling out of the panel. `tags`
exists on 1,313 items with 408 distinct values —
"KBAR BallisticCannon flightReady weaponMountUsable",
"stocked behr_sniper_ballistic_01 sniper",
"rrs_combat_light Set_01 Color_01 backpack SM_RestrictedArm". The same
happens to `manufacturer` on long names (Roussimoff Rehabilitation
Systems, Musashi Industrial & Starflight Concern) and to
`knownIssue.note` on docking collars.

Proposed sorting of the keys, for the wider intervention:

| Class | Keys | Suggestion |
|-------|------|------------|
| Engine internals, no meaning to a player | `tags`, `cgItemType`, `attachType`, `attachSubType`, `itemType`, `manufacturerCode`, `correctedName`, `knownIssue.*` (8 docking collars), `fire_modes.*.sequenceMode`, `*.delayUnit`, `*.repetitions`, `*.ammoCost`, `*.damageMultiplier` (always 1), `damage_resistance.*.threshold` (always 0), `magazine.initialAmmoCount` (= ammoCount) | blacklist vocabulary — never shown |
| Already in the header or chips | `name`, `manufacturer`, `mass`, `size`, `grade`, `componentClass` | drop from the dump |
| Already in the crafted panel | `health`, `shieldHealth`, `powerOutput`, `coolingRate`, `driveSpeed`, `quantumFuelRequirement`, aim-assist ranges, tractor force/volume/distances, salvage multipliers, `temperatureResistance.*`, `radiationResistance.dissipationRate`, `damage_resistance.physical.multiplier`; for weapons the whole `fire_modes` / `ammo` / `magazine` groups are already hidden | drop, or keep only what the panel does not show |
| Constant across every item (carry no information) | `combatRange.ideal` (30) and `.max` (50), `piercing` (0.25), `pingCooldown` (2.5), `maxVolume` (300,000), `minForce` (1,500), every `shieldAbsorption.*` and `shieldResistance.*` min/max (identical on all 61 shields), `ammo.damage.biochemical` / `.thermal` (always 0) | blacklist, or one shared footnote per type |
| Meaningful, needs a label and a unit | `emSignature`, `irSignature`, `powerDraw`, `selfRepairTime`, `damagedRegenDelay`, `downedRegenDelay`, `shieldRegen`, `spoolUpTime`, `cooldownTime`, `stageOneAccelRate`, `stageTwoAccelRate`, `quantumFuelRate`, `fuelRate`, `sensitivity`, `radiationResistance.capacity`, `combatRange.category`, `beams.*` (mining), the other five `damage_resistance.*.multiplier` plus `impactForce`, `signatures.*` (emission and reductions per type), `magazine.maxRestockCount`, `fire_modes.*.chargeTime` / `overchargeTime` / `heatPerShot` / `wearPerShot` / `pelletCount` / `shotCount`, `ammo.damageDropoff.*`, `ammo.detonationDamage.*` | mapping vocabulary: label, unit, digits, group |

Roughly 30 keys are worth showing; they fall into natural groups —
Power & signatures, Durability, Shield behaviour, Quantum travel,
Resistances (the six damage types as one row of %), Ballistics
(drop-off, charge, heat) — which is the grouping the wider intervention
would use instead of the alphabetical dump.

## Follow-up, same day — the bottom section is now curated

The raw dump is gone. "Specifications" is an allowlist
(`web/src/lib/productStats.ts`): a stat shows only when it is named
there with a label and a unit, grouped as Durability, Power &
signatures, Shield, Quantum travel, Fuel, Radar, Beam, Salvage,
Environment, Damage resistance, Handling, Mining beams, Signature.
Stats the crafted panel already prints are left out; items with no
crafted panel get Manufacturer and Mass here. A key the sync starts
carrying later stays hidden until someone adds it to the list.

Still out, on purpose: the weapon ballistics the panel does not show
(damage drop-off, charge and overcharge times, heat and wear per shot,
restock count) and the Saldynium / Yormandi notes above — Saldynium got
its curated ladder the same day (301 / 575 / 674 / 757 / 861 / 938 /
955 / 1000); Yormandi Eye has no ladder and needs none (one recipe, no
stat moved).
