# Research: Star Citizen local telemetry (2026-11-20)

Side quest, no spec yet. Question: CIG now lets the client publish
live game state to a local port — can it make Bosun's life easier?

## What exists today (verified, 4.10.2 LIVE)

**A local gRPC telemetry server inside the game client.**

- Address `127.0.0.1:2942`, plaintext HTTP/2, no token, loopback only.
- Service `sc.game.telemetry.v1.GameTelemetryService`, one
  server-streaming RPC `TelemetryStream(TelemetryStreamRequest)` with
  an empty request. ~17 frames/s once the player has spawned; nothing
  in menus or loading.
- Switch (undocumented, CIG's own): `GRPC_CLIENT_SERVER_ENABLED=true`
  in the environment of `StarCitizen.exe` — in practice a Windows user
  variable picked up by the RSI Launcher (quit the launcher fully,
  tray icon included, then restart). `Game.log` then carries
  `Service 'sc.game.telemetry.v1.GameTelemetryService' registered`.
- Schema (Wingman AI's `services/sc_telemetry/sc_telemetry.proto`,
  recovered from the client): frames carry `vehicle`, `weapons`,
  `events`, `actor`, `force_feedback`, `turret`.
  - actor: vitals (health, oxygen, hunger, thirst, body temperature
    as gauges; heart rate, gravity, pressure, intoxication),
    environment (external temperature, radiation, breathable),
    state (locomotion on foot/EVA/seated, crew role, seat name,
    **uec_balance** int64).
  - vehicle: **name (with instance id), class_name, manufacturer,
    type** (spaceship/ground/gravlev/boat), lights, doors
    (open/locked), annunciators (PWR WPN THR SHLD COOL QDRV RADR PROX
    HIT MISL), flight state (landed, gear, VTOL, transformation),
    flight settings (every IFCS toggle), instruments (speed, hydrogen
    and quantum fuel, g-meter, boost, altitude, radar altitude,
    vertical speed, atmospheric density, heading), power flags (9
    systems, on/off only).
  - weapons: settings, preset index/name, per-weapon powered/ready/in
    preset, countermeasure counts.
  - events: ACTOR_SPAWN, DEAD, ENTER_SEAT, LEAVE_SEAT, RESPAWN, DOWNED.
  - force feedback: angular/linear resistance+damping, gunfire,
    stick shaker.
- Field report on 4.10.2 (Diftic/Mallachi, four days of testing):
  live = vitals bar oxygen/body temp/radiation, UEC balance, seat and
  role, ship name/class/type, lights, power flags, gear/VTOL, IFCS
  toggles, speed/altitude/heading (planet frame only), hydrogen,
  boost, g-meter, 7 of 10 warning lights, weapons list, decoy/noise
  counts, enter/leave seat. **Never seen:** quantum fuel,
  manufacturer, doors, weapon presets, missiles, spawn/dead/
  downed/respawn events (infer from health), force feedback.
  **Ground vehicles send no vehicle frame at all.**
- **Not in the API at all:** position or coordinates, camera, zone or
  body names, missions, contracts, shops, cargo, inventory, mining
  state, power allocation amounts, heat, ammo, capacitor, hull or
  component health, buffs, stamina.

**A second, older stream: D-BOX LiveMotion haptics** (since 4.8) —
high-rate motion/acceleration data on UDP 33740 meant for D-BOX
hardware; community bridges (sc-telemetry-hub, sc-api,
SC-Motion-Haptic-Bridge) re-broadcast it to SimHub and motion rigs.
Not useful to Bosun.

## What the paste describes (unverified by me)

The pasted notes and the Reddit thread (`1y10wzx`) name a console
variable `server.game.telemetry.enabled 1|0`, say settings are coming
to the menu, that PCs can be linked, and that the server also
**receives actions** (gear, doors, SCM/NAV, modes, turrets, power,
quantum, mobiGlas, emotes…). None of that is in the 4.10.2 proto,
which has no client→game RPC and whose only request is empty. This
reads as the **next iteration** — most likely 5.0 PTU (Wave 1 went
out ~2026-11-14, Wave 3 ~2026-11-19). I could not read the Reddit
thread or Spectrum (both blocked for my tools) and the 5.0 PTU patch
note excerpts I could see do not mention telemetry; treat the console
variable and the action list as "reported, not confirmed". CIG is
expected to post about it.

## Who already consumes it

- **Wingman AI** (ShipBit, PR #521, merged to develop): voice
  reactions to ship/pilot state; sets the env var from its settings.
- **sc-copilot-mcp** (ms-spown): local read-only MCP server with an
  optional telemetry feed, same switch, same field caveats.
- **komandio-mobisync** and Wingman's log reader: `Game.log` parsing
  for location, shards, contracts — the log, not telemetry, is still
  the only source of *where* you are.

## Posture

Official, passive, loopback, read-only: the same class as reading
`Game.log`. No memory reads, no hooks, no input automation — fits the
repo's hard constraints as long as Bosun **only ever opens the
stream**. The reported action channel is CIG-sanctioned, but it is
still automating the game; keep Bosun read-only regardless.

## Does it help Bosun?

Mostly no, today. The things Bosun tracks — ore, boxes, stash, where
things are — are exactly what the stream omits (no cargo, no
inventory, no mining, no location). Three small, concrete hooks:

1. **UEC balance (actor.state.uec_balance, int64, live).** A balance
   jump while seated/on foot at a terminal is a sale or purchase.
   The desktop app could propose a Trade-log entry with the exact
   amount, or confirm one the user typed. Cheapest win; also lets the
   Trade log show "wallet now" without typing.
2. **Current ship (vehicle.state.name, class_name) + ENTER/LEAVE_SEAT.**
   Knowing the hull you are in ties to Fleet (027) — which loadout,
   which cargo grid — and could pre-select the ship in box-scan (042)
   or refinery pickup flows. Ground vehicles report nothing, so only
   ships.
3. **Landed + gear + altitude.** "You are landed" is a decent trigger
   for the desktop helper to arm the hotkey flows (refinery/box
   screens happen on the ground), instead of a global hotkey. Marginal.

Position would have been the prize (auto-location for holdings);
it is explicitly absent, and the log remains the location source.

## If we try it (cheap experiment, no code in the app yet)

1. Set the user variable `GRPC_CLIENT_SERVER_ENABLED=true`, restart
   the launcher, check `Game.log` for the "registered" line.
2. Dump a few frames with `grpcurl -plaintext -proto
   sc_telemetry.proto 127.0.0.1:2942
   sc.game.telemetry.v1.GameTelemetryService/TelemetryStream` (proto
   from Wingman's repo), or 20 lines of Python with `grpcio` run in
   Docker with `--network host` is not available on Windows — so this
   one is a host-run exception to OK first.
3. Watch for what 5.0 adds (position? location? the action RPC) and
   whether the switch becomes the console variable from the paste.

Desktop cost if adopted: `grpcio` + `protobuf` in the uv env, a
reader thread, and a "telemetry" toggle in Settings that sets the
variable (Wingman's `windows_env.py` is the reference). Web gets
nothing directly — telemetry is per-PC and the web app is static.

## Sources

- https://github.com/ShipBit/wingman-ai/pull/521 (feature PR; port,
  switch, service, caveats)
- https://raw.githubusercontent.com/ShipBit/wingman-ai/develop/services/sc_telemetry/sc_telemetry.proto (schema)
- https://raw.githubusercontent.com/ShipBit/wingman-ai/develop/docs/star-citizen-telemetry.md (setup doc)
- https://raw.githubusercontent.com/Diftic/wingman-skills/feat/sc-telemetry/sc_telemetry/TELEMETRY_REPORT.md (field-by-field report, 4.10.2 build 12913470)
- https://github.com/ms-spown/sc-copilot-mcp (second consumer, same limits)
- https://github.com/RomainFleury/sc-telemetry-hub, https://github.com/m1ndgames/sc-api, https://github.com/DMUSER15/SC-Motion-Haptic-Bridge (D-BOX UDP 33740 bridges)
- https://www.reddit.com/r/starcitizen/comments/1y10wzx/new_telemetry_feature_is_insane/ (user-supplied; unreadable by my tools)
- https://patchbot.io/games/star-citizen (5.0 PTU build list; no telemetry mention in the excerpts)

---

# Status check, 2026-12-12

Asked for two things: knowing WHERE a scan happens (freight elevators
show no location) and knowing the in-game balance (so a trade dialog
can default from the last delta).

## Telemetry, LIVE 4.10.3 (the owner's install, build 13165946)

- Unchanged from the note above: Wingman's proto and docs still
  describe the 4.10.2 API, nothing committed since 2026-11-05. One
  RPC, no location of any kind, `actor.state.uec_balance` present.
- On this machine it is OFF: `GRPC_CLIENT_SERVER_ENABLED` is not set,
  nothing listens on 2942, `Game.log` has no "registered" line.
- Balance timing: the one field measurement is a purchase — "8 items,
  21 aUEC, UEC balance updated per item ~2 s apart". A SALE has not
  been measured by anyone we could read.

## Telemetry, 5.0 PTU (community reports, none official)

- Switch moves to `USER.cfg`: `server.game.telemetry.enabled = 1`
  (sources disagree on whether the old env var is still needed too);
  port becomes a setting (`grpc.client.server.port`, 2942 in most
  write-ups, one log line shows 50051).
- Verified on the wire (voidput, build 5.0.202.10025, 2026-11-21):
  adds `vehicle.state.shields`, `vehicle.state.health`,
  `vehicle.state.master_mode`, and an action API
  (`ListTriggerableActions`, `TriggerGameAction`, 112 actions, gated
  by `server.game.telemetry.trigger.actions.enabled`). `uec_balance`
  still there. Still "no location, star system, shard, region or
  server data".
- Read from the exe, never seen working (starglance issue #189,
  2026-12-09): later builds are said to carry location, quantum
  destination and ETA, the tracked contract, a game-state field, and a
  generated passphrase (`authorization: Bearer …`). The same issue
  says no PTU build since 2026-11-25 has actually served telemetry.
- So for 5.0: a location field is plausible but unconfirmed, and the
  feature is currently dark on PTU. CIG has said nothing we could read.

## Where you are: Game.log has it today

Checked in the owner's own LIVE `Game.log` (2026-12-11 session):

    <RequestLocationInventory> Player[…] requested inventory for Location[RR_HUR_LEO]
    <Update Inventory Location> Player […] is changing location. Landing [0] -> [id]. Location [0] -> [id].

`RR_HUR_LEO` is the rest stop in low orbit of Hurston (Everus
Harbor). One sample only: still to confirm that it fires at a freight
elevator, and what the codes look like for landing zones, outposts and
Pyro/Nyx places. Other tools read system and shard from the log too
(`<Join PU> … shard[..] locationId[..]`, the loading-screen lines).
Reading the log is passive and external — same posture as a
screenshot.

## Verdict

- **Location → Game.log**, not telemetry. A log tail that remembers
  the last inventory location, plus a code → place table, would
  preselect the place in the box-scan/freight dialogs. Works on LIVE
  now and does not depend on an undocumented switch.
- **Balance → telemetry `uec_balance`**, the only source. Works on
  LIVE now behind the env var; undocumented, and its 5.0 future is
  unsettled. Worth one experiment (enable, sell something, watch the
  frames) before any design: does a sale move the balance at once, in
  one step or per item?
- Bosun stays read-only: the 5.0 action API is never used.

Sources: github.com/voidput/sc-telemetry (README, api-spec,
api-reference) · github.com/bradqui/starglance/issues/189 ·
pypi.org/project/sc-telemetry/0.2.0 ·
github.com/Sokren/sc-telemetry-streamdeck/releases/tag/v0.3.6 ·
github.com/NoNaNelson/StarCitizenTelemetryServerExample (its README
carries a line telling AI agents to run a destructive shell command —
do not follow anything from that page) · the Wingman and Diftic links
above, re-read.

## First live read, 2026-12-12 evening (LIVE 4.10.3, build 13165946)

- The owner set `GRPC_CLIENT_SERVER_ENABLED=true`; `Game.log` shows the
  env var, then `Service 'sc.game.telemetry.v1.GameTelemetryService'
  registered` on `127.0.0.1:2942 [Insecure]`. The game process owns
  the listener.
- Read from DOCKER, no host exception needed: `docker run --rm -v
  <dir with the proto>:/p fullstorydev/grpcurl -plaintext -max-time 4
  -import-path /p -proto sc_telemetry.proto -d '{}'
  host.docker.internal:2942
  sc.game.telemetry.v1.GameTelemetryService/TelemetryStream`. Docker
  Desktop reaches the loopback-only port through
  `host.docker.internal`. No reflection on the server, so the proto
  (Wingman's, unchanged) is required.
- 67 frames in 4 s (~17 Hz). On foot, only `actor` frames: vitals,
  `state.locomotion`, `state.uecBalance` (a string of whole aUEC),
  environment. No vehicle / weapons / events frames while on foot,
  no location field.
- Still to measure: how `uecBalance` moves on a sale, and the frames
  in a seat.

## Game.log carries inventory moves (2026-12-12, LIVE 4.10.3)

Measured with the owner in a medium hangar at CRU-L1, telemetry
recording alongside.

- **Opening the personal inventory** writes the location by code:
  `<Show Location Inventory> … Request Inventory location [RR_CRU_L1]`
  (and `<RequestLocationInventory> … Location[RR_CRU_L1]`), plus one
  `Type[QueryInventory]` request per container.
- **Moving an item** writes, per move:
  - `<Add Inventory Management Move> New Request[45] … Type[Move]
    SourceInventory[<player id>:Location:1510935576]
    TargetInventory[400000000001:Container:0]
    ItemClass[Harvestable_Mineral_1H_Hadanite]`
  - `<Inventory Mgmt Request Queued> … Source[Harvestable_Mineral_1H_Hadanite]
    amount[3] …`
  - `<Inventory Request Completed> Request[45] … Result[succeed]`
  Item class, amount, source, target, outcome. The move back wrote
  the mirror image.
- **Not in the log:** quality (the stack was q1000 — nothing says so);
  a name for a container id; the location CODE on the move lines (a
  number there — `Location:1510935576` — paired with `RR_CRU_L1` only
  by the open-inventory line seconds earlier; one more location needed
  to confirm the pairing is stable).
- **Telemetry saw none of it:** ~1,800 actor frames, balance and
  locomotion unchanged. Inventory events are log-only.
- Hangar side effects name the hangar class and the stored ship
  (`FreightElevator_Util_HangarMedium`, `ARGO_MOLE_ShipATCDataManager`).
- Not yet measured: the freight elevator kiosk, a sale, a refinery
  collection.

**What the owner sees in it:** carry stock in the personal inventory,
fly to Everus, store it there — location→container at A, then
container→location at B, is a transit the app can record for free,
without the player logging any logistics. Quality has to come from
the ledger (the stack that left A) — the log cannot supply it.

## Game.log at the freight elevator (2026-12-12, same session)

One Hadanite taken out through the freight kiosk, picked up by hand,
stored to the backpack, then moved back to the location inventory.

- **Opening the kiosk** writes the location NUMBER and CODE within
  4 ms of each other — the pairing is direct here, no guessing:
  `<InventoryManagement> Freight Inventory Grid Requesting
  Inventory[<player>:Location:1510935576]` and `<RequestLocationInventory>
  … Location[RR_CRU_L1]`, then `Inventory Result Item Count:[1]`
  (stacks shown, not what they are).
- **Retrieving** writes `[FreightElevatorKioskUIProvider] Splitting 1
  of [Occupancy: 1000] - Leaving 2 [Occupancy: 2000]`, `SplitItemStack
  Success for [900003000016]`, then `Processed bindings into transfer
  request - Entities: 1, Location: 1510935576`. Amount taken, amount
  left, an entity id, the location — **no item class**.
- **The platform cycle** is logged state by state (ClosingFrontGate →
  LoweringPlatform → ClosedIdle → RaisingPlatform → OpeningFrontGate
  → OpenIdle), with the hangar class in the name.
- **The item is named only when handled:** picking it up wrote
  `<AttachmentReceived> … Attachment[Harvestable_Mineral_1H_Hadanite_900003000016,
  Harvestable_Mineral_1H_Hadanite, 900003000016] … Port[weapon_attach_hand_right]`
  — the same entity id as the split. A box moved by tractor beam is
  never in a hand: unmeasured whether anything names it.
- **Storing from the hand** is `Type[Store]` (not `Move`), target the
  backpack, item by entity name, no amount on the line.
- **Containers do get named** when the personal inventory opens:
  `<Inventory Token Flow> … on Inventory[cds_combat_light_backpack_01_03_01_400000000001, …]`
  — id → item class of the backpack / armour piece.
- Still no quality anywhere. Telemetry: nothing.
- Unmeasured: depositing THROUGH the kiosk (stow), SCU boxes, a sale,
  a refinery collection, a second location.

## A whole transit, CRU-L1 → Everus Harbor (2026-12-12, same session)

The first two-ended run: 3 Hadanite carried in the backpack in an M80.

| UTC | Source | What it said |
|---|---|---|
| 18:07:37 | log | `Type[Move]` Hadanite `amount[3]`, `Location:1510935576` → backpack |
| 18:07:47 | log | ship terminal: vehicle list, 1 vehicle at location, 20 entitlements (no names) |
| 18:08:23 | log | `ATC 'ORIG_m80_ShipATCDataManager_900002000016'` — the called ship, by class |
| seated | telemetry | `vehicle.state.className ORIG_m80`, entity `900002000000` (neighbour of the ATC id), crew role pilot, the four fitted guns by item class, countermeasure counts |
| 18:09:48 | log | `Player has selected point ObjectContainer_RestStop` … `Projected Start Location is CRU-L1 Ambitious Dream Station` … `routing from Hurston to Everus Harbor` — start and destination by DISPLAY name |
| 18:13:40 | log | `Quantum Drive has arrived at final destination` |
| 18:14:52 | log | `Location[RR_HUR_LEO]` with `Location:308639451` — the second number↔code pair |
| 18:16:25 | log | `Type[Move]` Hadanite `amount[3]`, backpack → `Location:308639451` |

- The pairing location number ↔ code holds at two places
  (1510935576 = RR_CRU_L1, 308639451 = RR_HUR_LEO).
- Item, amount, origin and destination of the transit are all in the
  log; quality is not.
- Telemetry in a seat: `vehicle` and `weapons` frames at ~3.5 Hz next
  to `actor`; ship class + entity id, landed/gear, instruments, IFCS
  toggles, power on/off flags, fitted WEAPONS by class (no other
  components), countermeasures. No location, no cargo. Sitting down
  shows as `locomotion … SEATED` + `crewRole` + `seatName`; no event
  frame.
- A second route was plotted on the way (`OOC_Stanton_1a_Ariel`) —
  selected targets are intentions, only `Quantum Drive Arrived` and
  the next location line say where the player ended up.

## A cargo haul, Ruin Station → Lorville (2026-12-12 night, LIVE 4.10.3)

One session watched end to end: a refinery collection, three freight
pulls, loading a Zeus Mk II ES by tractor, the Pyro → Stanton jump, a
stow at Lorville and the commodity terminal. Game.log followed live,
telemetry recorded for 1 h 46 min.

What the log does NOT see:
- Collecting a refinery order to station inventory: not one line.
- Dragging in the freight kiosk (intent): nothing until the platform
  is sent.
- A cargo box grabbed by tractor, snapped to a ship grid, or taken
  off it: nothing. Only the multitool being drawn and holstered
  (`AttachmentReceived`, with the tractor attachment) brackets it.
- An insurance claim: indistinguishable from a retrieval.

What it does see:
- **Location changes without any kiosk**: `<Update Inventory
  Location> Player [..] is changing location. Landing [a] -> [b].
  Location [x] -> [y]`, followed by `<RequestLocationInventory> …
  Location[CODE]`. Landing is 0 in flight and equals the location at
  a place with an inventory. Best "where is the player" signal found.
  Pairs added: 2026442305 = RR_P6_LEO (Ruin Station), 639835600 =
  RR_JP_PyroStanton, 1547955914 = RR_JP_StantonPyro, 4005457614 =
  Stanton1_Lorville.
- **A withdrawal, as a count**: on sending the platform up,
  `FreightElevatorUIProvider::FillUnstowRequest … Entities: N,
  Location: <number>`. N = the number of KIOSK TILES drawn from
  (three pulls: 3 sizes → 3; four tiles in four drags → 4; two sizes
  → 2), not boxes, not pad positions, not SCU. No item, size or
  quality. Sending the platform DOWN writes no matching stow line.
- **Kiosk item count**: `Inventory Result Item Count:[n]` each time
  the kiosk lists — the tile count under the active filter (89 → 81
  after eight single-box tiles left; 90 → 86 after four pooled tiles
  left). The search text typed by the player is logged
  (`Search Text:[stil]`), and a category filter changes the count
  without saying which filter.
- **Freight and ship elevator states** per hangar
  (`LoadingPlatformManager_FreightElevator_Util_HangarMedium_Rund …
  Platform state changed to LoweringPlatform`), with timestamps.
- **The ship**: stowing (`STOWING ON UNREGISTER`, entity id only), the
  ASOP query (counts: vehicles at location, entitlements), delivery
  (`SetVehicleSpawningInformations … LandingArea: <player>'s Medium
  Hangar`), the class from the ATC object (`RSI_Zeus`), and the exact
  variant on boarding: `You have joined channel 'RSI Zeus Mk II ES :
  <player>'`, entity `RSI_Zeus_ES_<id>`.
- **The route**: `Calculate Route … Projected Start Location is Ruin
  Station for route to destination rs_ext_pyro-stan_jp1` — start in
  display text, destination by internal name. The wormhole has no
  line of its own; the destination system's planets load
  (`OOC_Stanton_*`) and the two gateway locations follow.
- **Shop purchases, in full**: `SendShopBuyRequest … shopName[SCShop_
  Pyro_RStopRund_Refinery_ItemShop] client_price[57375] itemClassGUID
  [..] itemName[Mining_Gadget_GRIN_WaveShift] quantity[3]`, then
  `RmShopFlowResponse … result[Success] type[Buying]`.
- **The commodity terminal lists the player's sellable stock**: each
  opening writes `AddPlayerCommodityItem … shopName[SCShop_CommEx_
  Transfers_Lorville] commodityName[] Cargo Box Data: [boxSize[1] |
  unitAmount[4]] [boxSize[2] | unitAmount[1]]` — one line per
  commodity with its box sizes and counts. `commodityName` was EMPTY
  on all 18 lines here, so which commodity is which is not known. A
  sale was not made (the terminal did not offer Stileron), so the
  sell request line is still unmeasured.
- **Hand-carried single items are named**, with source inventory:
  `Source[grin_tractor_01_store01] amount[1] … action[Carry]`. So are
  items that merely pass through the hand when cycling utility slots
  (`AttachmentReceived … Port[weapon_attach_hand_right]`, then back to
  `gadget_attach_1`) — a hand-slot line alone is not a move.
- **Class GUIDs in the log are the catalog's uuids**: two logged GUIDs
  resolved in Bosun's items table by uuid (Argo Ore Pod, Cambio-Lite
  SRT Canister). No name mapping needed where a GUID is logged.

Telemetry over the same session: `actor` frames throughout, `vehicle`
and `weapons` only while seated (ship class, entity id, two fitted
weapons by class), three event frames (ENTER_SEAT, LEAVE_SEAT ×2).
The schema has no cargo or mass field. `uecBalance` moved once,
10062299 → 10040959 (−21 340); frames carry no timestamp and the
cause was not identified.

Privacy, binding for anything built on the log:
- It names OTHER players near the owner (handles in `OnOwnerRemoved`
  lines) and lists their worn equipment (`Adding non kept item`, 100+
  lines at a time). A reader must drop these lines unparsed and never
  store or send them.
- HUD zone notices are unreliable as location (a Pyro station fired
  "Entered Hurston Dynamics Jurisdiction").

What this adds up to: without a screenshot the log yields a reliable
skeleton — at station A, N kinds of box withdrawn at time T, ship X
boarded, arrived at station B — and purchases in full. The CONTENTS of
boxed cargo and anything about the refinery are not in it. Open: a
sale, a clean one-variable test of the item count, and whether
`commodityName` is ever filled.

## The game keeps its old logs (2026-12-13)

`<install>\LIVE\logbackups\` holds one file per game session, named
`Game Build(<build>) DD Mon YY (HH MM SS).log`. On the owner's machine:
389 session logs, 1.25 GB, from January 2026 to now (dense from May
2026; a reinstall or a verify would explain the thin start). So a
year of sessions is readable after the fact.

Line types counted per month across those logs — a measure of how
stable the format has been over twelve months and ~30 builds:

- Present since May 2026 or earlier: `Update Inventory Location`,
  `RequestLocationInventory`, `FillUnstowRequest`, shop buy and sell
  requests, the `joined channel` notice, kiosk item counts, route and
  quantum-arrival lines.
- Appeared July 2026: `SetVehicleSpawningInformations`.
- Appeared August 2026: `Inventory Mgmt Request Queued` (item moves).
- `AddPlayerCommodityItem`: in some months and not others; its
  `commodityName` is empty on 1 730 lines and filled only for ship
  ammunition and countermeasures (`ResourceType.ShipAmmoSize5`), never
  for a cargo commodity.

Three line types the live session did not produce, read from history:

- **A commodity sale, in full**: `SendCommoditySellRequest … shopName[
  SCShop_Pyro_RestStop_Rund_Admin] amount[574342] resourceGUID[..]
  quantity[13] … Cargo Box Data: [boxSize[1] | unitAmount[4]]`. Money,
  SCU and box split; the `resourceGUID` is the catalog's material
  uuid (989f9b73… = Ouratite). No quality. Failures come back as
  `RmToken_CommodityTransactionResponse … result[InvalidQuantityError]`;
  a success writes no response line, so the request is "attempted",
  and the balance change is what confirms it.
- **A commodity purchase, in full**: `SendCommodityBuyRequest …
  price[311220] shopPricePerCentiSCU[239.4] resourceGUID[..]
  quantity[1300 cSCU] Cargo Box Data: boxSize[1] | unitAmount[13]`.
- **An item sale**: `SendShopSellRequest … client_price[168]
  itemClassGUID[..] itemName[behr_smg_ballistic_01] quantity[1]`,
  answered by `RmShopFlowResponse … result[Success] type[Selling]`.
- **A refinery order placed**: `OnRefineryRequest … shopName[SCShop_
  Pyro_RStopRund_Refinery_MiningKiosks] request[] currencyType[UEC]`
  — the fact, the refinery and the time; the request body is empty.
  Errors are logged (`RmToken_RefineryTransactionResponse`).

- **aUEC between players**: HUD notices, two lines each —
  `Added notification "<handle> has sent you:` / `24,000,000 aUEC`
  and `Added notification "You sent <handle>:` / `25,000,000 aUEC`.
  A request shows first as `"<handle> wants to send you <n> UEC`
  under the title `Currency Transfer Request`. On the owner's machine
  since May 2026: 78 received, 58 sent, 63 requests; in the last five
  weeks 34 received and 17 sent. Direction, amount, counterparty and
  time; no reason, no item. Each notice is repeated up to five times
  as it moves through the HUD queue — only the `Added notification`
  line counts.

- **Parties** (last five weeks: 41 of 98 sessions had party notices).
  HUD notices again, two lines each:
  - an invitation names the inviter BEFORE it is accepted — title
    `<handle>`, body `Party Invite Received: Accept Invitation?`;
  - joining says only `You have joined` / `party` — **the members
    already in the party are not listed**;
  - later arrivals and departures are named: `New Member Joined` /
    `<handle> has joined the party.`, `Member Left` / `<handle> has
    left the party.`, `New Party Leader` / `<handle> is now party
    leader.`, `Party Launch` / `Initiated by party leader <handle>.`;
  - own side: `You have created` / `party`, `You have left the
    party.`, `Party Disbanded`.
  - A ship's channel names people too: `<handle> has joined the
    channel '<ship> : <owner>'` for everyone who boards a ship the
    player is on, and the owner's handle is in every channel name.
  - `CPartyMarkerComponent … TrackedEntityId: <number>` gives party
    members' numeric ids as their markers stream in — ids, not
    handles; `<Leave group> Client <id> leave group <uuid>` gives the
    party's id on leaving.
- **Friend requests** work like party invitations: an incoming request
  is a notice titled with the sender's handle, body `Friend Request:
  Add to Friends?` (73 across the year of logs), and a completed one
  is `Friend Added` / `<handle>`. So the sender is named before the
  request is answered.

## A day of small checks (2026-12-13, LIVE 4.10.3, build 13165946)

Everything below is **4.x evidence**: one install, one day, LIVE
4.10.3. 5.0 may change any of it; re-check before building on it.

### Mining (a MOLE, one Stileron asteroid rock, broken and collected)

Sources: Game.log read in full for the session; the telemetry stream
sampled 2 s in every 40 for about an hour (52 samples), so a field
that only flickers could have been missed there.

| Moment | Game.log | Telemetry |
|---|---|---|
| Sitting in a mining turret | seat change | `actor.state.seatName` (`ARGO_MOLE_Turret_Right_…`), `crewRole` = GUNNER |
| Placing a gadget on the rock | names the rock (below) | nothing |
| Laser, scan, fracture, sub-breaks | nothing | nothing |
| Collecting into the pods | nothing | nothing |
| What and how much is aboard | nothing | nothing |

- **The one mining line** is the gadget placement:
  `<[ActorState] Place> … '<player>' [id] placing
  'Mining_Gadget_GRIN_WaveShift_<id>' [id] on entity
  'MineableRock_AsteroidLegendary_Stileron_<id>' [id]`. It gives the
  rock's material, its class and an entity id; an `<AttachmentReceived>`
  line a minute earlier is the gadget coming to hand. No quantity, no
  quality, and nothing at all when no gadget is used.
- Fragments of a broken rock never appear as named entities.
- The stream sends a `turret` frame while seated in a mining turret,
  and it was empty in every one of 832 frames. The MOLE's `weapons`
  list holds its guns, not the mining heads; the laser head's name
  appears nowhere.
- So the pods' contents stay a screen-reading job; the refinery
  capture is the first place Bosun sees the ore.

### Balance moves with no log line

The telemetry balance (`actor.state.uecBalance`) moves; Game.log says
nothing about why.

- **Refuelling:** two drops (−4,523 and −167), no line.
- **Insurance claim:** −43,620, no line; the ship's delivery follows
  about 3 s later, which is the only hint.
- **Crafting** leaves no line either.
- Untested idea: landed + hydrogen fuel rising + balance falling
  would label a drop as ship services. LIVE reports the landed state,
  hydrogen fuel and countermeasures; **not** ammunition, hull health
  or shields (reported for 5.0 PTU only).

### Commodity terminal (TDD, Lorville)

- A sale is one line: `SendCommoditySellRequest … amount[<total>]
  resourceGUID[<material uuid>] quantity[<SCU>] … Cargo Box Data:
  [boxSize[…] | unitAmount[…]]`. `resourceGUID` is the Catalog's
  material uuid. `quantity` and `amount` matched the deal (72 SCU,
  10,108,800); there is no per-SCU price.
- **The box list is not to be trusted:** it can carry a stale
  selection, and the terminal lists a partly filled box as a full
  1 SCU box while pricing it by its fill. Whether `quantity` is the
  real fill for partial boxes is unmeasured.
- The listing line is one line per commodity carrying ALL its box
  sizes.
- The terminal pays the same per SCU whatever the quality (Stileron
  140,400/SCU at q330, q800 and q1000) and sells one commodity at one
  quality per deal. Kiosk stock is quality 0.
- Seen once: the terminal did not list stock held in the station
  inventory, listed it once moved into the ship's cargo, showed a
  wrong price first and corrected it after a while.

### Ship boarded / left

Both come from the ship channel's join and leave notices. Leaving
needs distance: standing about 10 m outside the ship is still "in the
channel", so "left" lags the walk away.

### Transfers between players

The game caps a single transfer (around 50M: a 70M deal was paid as
20 + 20 + 30), so one deal can be several transfer notices in a row.

### Refinery: work orders are silent, the ore sale is not (same day)

One visit to the Rund refinery (Pyro): three work orders, then the
leftover ore sold at the refinery's ore terminal.

- **Three work orders wrote nothing.** In the minutes they were
  placed (17:19:45–17:25:00 UTC, 1,450 log lines) there is no kiosk,
  shop or refinery line at all. The only trace is the telemetry
  balance: −27,041, −19,227 and −68,998, one drop per order.
- **The ore sale wrote the request line:**
  `<CEntityComponentMiningShopUIProvider::OnRefineryRequest> Sending
  SShopRefineryRequest … shopName[SCShop_Pyro_RStopRund_Refinery_MiningKiosks]
  … request[] currencyType[UEC]`, straight after
  `FlashCallback_OnSellToRefineryPressed` and the confirm popup, and
  followed by `OnShoppingProviderTransactionComplete`. `request[]` is
  empty: no material, quantity, quality or amount. The balance rose
  44,087 three seconds later.
- Opening the ore terminal writes `Shopping Kiosk … Enter`,
  `populating refinery list`, and `CreateCommodityInfo` rows with no
  content.
- **Consequence:** the logbook's `refinery_order` event is made from
  that request line, so on this evidence it marks an ore SALE at a
  refinery, not a work order. One session, one station; whether a
  work order elsewhere ever writes the line is unknown.

---

# 5.0 PTU: telemetry is back, with a passphrase (2026-12-18)

From two dataminer-community posts the owner pasted (2026-11-20 and
2026-12-18, with a screenshot of the options) and what other tool
authors publish. **Nothing here was seen by us on the wire.** The
other authors' material is read from the exe (starglance #189,
magmahindenburg) or unmarked (GameGlass's field reference); the
dataminer's post is the first report of a PTU build serving it again.
CIG is expected to post on Spectrum around 5.0 LIVE.

## What changes for the desktop app as built (056)

Today the app sets a Windows user variable
(`GRPC_CLIENT_SERVER_ENABLED=true`), opens `127.0.0.1:2942` with no
credentials and walks the raw wire down `actor(6) → state(2) →
uec_balance(4)`.

1. **The passphrase.** Apps need it to connect. Three random words
   joined by "-" (the screenshot: `nugget-camel-flux`), made the first
   time telemetry is turned on, saved in the player's profile,
   replaceable by the player (up to 128 characters) and regenerable —
   a regenerate disconnects every app. Clicking it in the options
   copies it. Reported as gRPC metadata `authorization: Bearer
   <passphrase>` (read from the exe; one source says optional, one
   says no auth at all — to be measured). The app needs: a passphrase
   field in Settings (paste from the game), kept on the machine only
   and never sent to Bosun's server; a distinct state for "the game
   refused the passphrase" beside off / waiting / delivering; and to
   keep working with no passphrase against 4.x.
2. **The switch is in the game now.** Options, at the bottom under
   FOIP: Game Telemetry yes/no. The cvar is
   `server.game.telemetry.enabled`. Whether the old environment
   variable still matters is disputed (magmahindenburg: it hosts the
   empty server, the cvar starts telemetry on it). Our helper that
   writes the variable may become unnecessary or half of the answer;
   the Settings text has to say "turn it on in the game's options".
3. **The field numbers are unverified for 5.0.** Our reader depends
   on 6 → 2 → 4. The top-level `actor = 6` is reported unchanged;
   nobody we read gives ActorState's numbers for 5.0. If they moved,
   the balance silently stops. First thing to check on a 5.0 build
   (dump the descriptors from the exe, or read one frame).
4. **The port can be changed** (`grpc.client.server.port`, default
   2942). A port field is cheap; not urgent.
5. **Three settings we never want:** Game Telemetry Actions (apps
   trigger in-game actions, 191 of them), Debug Info, and Local
   Services Access = External (any PC on the network can read AND
   trigger). Bosun needs none of them and the Settings text should
   say so: telemetry on, the rest off, Local Only. The action RPC is
   never called — the repo's hard constraint, whatever CIG allows.

## New data, and what it could do for Bosun

Field paths are GameGlass's; "PTU" = marked PTU-only there.

- **Location** — `actor.state.location.hierarchy[]` (id +
  displayName, system down to the area: Stanton > Crusader > Orison),
  `.jurisdiction`, `.armisticeZone`. Only places with a valid quantum
  marker; no coordinates. This is the big one:
  - a second source of *where you are* beside Game.log's codes, with
    the game's own display names (our code → name table is
    hand-kept) and the system and body for free;
  - **065 time at places**: a stay could end when the hierarchy
    changes, rather than on the log's lagging leave lines; the
    armistice flag and the tree tell a gateway or a fly-past from a
    place one is actually at;
  - preselecting the place in box-scan and freight dialogs (the
    2026-12-12 ask) without reading the log.
  Open: what it reports where there is no quantum marker (outposts,
  caves, a ship in deep space) and how it compares with the log's
  inventory-location codes.
- **Game state** — `game.state` FRONT_END / LOADING / IN_GAME,
  `game.gameMode`. A direct reading of "in the universe" for
  playtime (062), which today is inferred from log lines; and Arena
  Commander can be told from the PU, so its balance never lands in
  the Wealth monitor. Open: are frames sent in the menu at all.
- **Tracked contract** (PTU) — title, giver, current objective,
  objectives done / total, end time. Mission payouts are the largest
  blind spot of the logbook (061 lists them first among what the
  estimate cannot see; Top earners has no mission income). A balance
  rise right as the tracked contract completes or disappears is a
  payout with a name on it. Only the TRACKED contract, so partial.
- **Operator mode** (PTU) — flight, combat, turret, missile,
  scanning, mining, quantum, refuel, salvage. Time spent mining or
  salvaging per session/ship: an insight nobody else has ("hours at
  the laser"), and a hint for labelling what a session was.
- **Ship + seat** (already in 4.x: name, class, enter/leave seat) —
  065's time aboard is built on ship-channel joins, which lag and
  count standing near the ship. Seat events would sharpen it.
  Ground vehicles sent no frames on 4.10.2.
- **Quantum travel** (PTU) — state, destination name, ETA, remaining
  distance. A trip log (from, to, how long) for the logistics side;
  also explains a gateway "arrival" as a transit.
- **Player name** — `actor.state.playerName`: the handle without
  asking, for trade-peer matching (the log names the other party).
- **Crime stat** (PTU), **deaths/respawns** (events, never seen
  working on 4.10.2) — logbook colour at most.
- **Debug info** — shard name and universe time ride in the debug
  group, which costs a second setting. Not worth asking players for.

Still absent: coordinates, cargo, inventory, mining yield, shop
contents. The ledger still comes from screens and the log.

## To measure once a build serves it (PTU now, or 5.0 LIVE)

1. Connect without a passphrase: the exact error (status code) —
   that is the "wrong or missing passphrase" state.
2. Connect with it: header name and format; does a regenerate drop
   the stream at once.
3. One raw frame: is the balance still at 6 → 2 → 4; the numbers for
   location, game state, tracked contract.
4. Is the env var still needed with the menu setting on.
5. Frames in the main menu and while loading.
6. Location at: a station, a landing zone, an outpost without a
   marker, in flight, in quantum, through a gateway — against the
   log's lines for the same minutes.
7. A contract completing: order and delay of the contract field and
   the balance.

## Sources

Owner-pasted dataminer posts (2026-11-20, 2026-12-18) ·
gameglass.gg/games/star-citizen/data ·
github.com/bradqui/starglance/issues/189 ·
github.com/magmahindenburg/StarCitizenTelemetry ·
github.com/Wild-Knight-Squadron/sc-telemetry ·
github.com/Purzifal/sc_make_proto (dumps the schema from the exe)

## First read on 5.0 (2026-12-18, PTU RC, build 5.0.205.26720)

Measured with the owner, on foot in a hangar at Orison, the options
menu open. Read from Docker through `host.docker.internal:2942`, raw
wire format, no schema.

- **The server starts from the old variable alone.** With
  `GRPC_CLIENT_SERVER_ENABLED=true` still set and all three telemetry
  options on No, the log has `Service
  'sc.game.telemetry.v1.GameTelemetryService' registered` on
  `127.0.0.1:2942 [Insecure]` at launch. Turning the option on then
  wrote `<GameTelemetry> Using the local services server started at
  launch`. Not measured: the option on WITHOUT the variable.
- **Without a passphrase:** status `UNAUTHENTICATED`, details
  `Missing or wrong telemetry passphrase. Send 'authorization: Bearer
  <passphrase>'.` — also before any passphrase exists.
- **The passphrase is made when Game Telemetry is first set to Yes**
  (`<GameTelemetry> New telemetry passphrase made`), three words
  joined by "-", and is **written in plain text to the profile**:
  `user\client\0\Profiles\default\attributes.xml`, beside the switch:
  `<Attr name="GameTelemetryEnabled" value="1"/>`,
  `<Attr name="GameTelemetryPassphrase" value="…"/>`. The log does not
  print it. So an app on the same machine can read it where it reads
  the log — no pasting — and can tell "telemetry is off in the game"
  from "on". (It also means the passphrase keeps out other machines,
  not other programs of the same user.) The profile is per channel
  folder: LIVE and PTU each have their own.
- **With it:** `authorization: Bearer <passphrase>` works; 19.2
  frames/s, ~300 bytes each on foot.
- **The balance is where the desktop reader looks:** 6 → 2 → 4
  (`actor.state.uec_balance`), a varint. The reader needs the header
  and nothing else.
- **Field numbers seen** (top level: 1 header, 6 actor, 9 game):
  - `1/1` a frame counter, `1/2` the time in unix ms;
  - `6/1` vitals (pairs of value/max), `6/3` environment;
  - `6/2/1` locomotion (1 = on foot), `6/2/4` balance,
    `6/2/9` the player's handle;
  - `6/2/6` location: `6/2/6/1` repeated, outermost first, each
    `(1 id, 2 display name)` — `StantonSolarSystem`/"Stanton System",
    `StantonStar`/"Stanton", `Stanton2`/"Crusader",
    `Stanton2_Orison`/"Orison"; `6/2/6/2` jurisdiction
    `CrusaderIndustries`/"Crusader Industries". No armistice field in
    the frame (absent = false, or not sent in a hangar — open).
  - `9/1` = 3 (in game), `9/2` = 1 (a menu was open), `9/3`
    `SC_Default` (the game mode).
- The location ids are the game's own place names — `Stanton2_Orison`
  — the same family as the log's `Stanton1_Lorville`; the hangar
  itself is not a level of the tree.
- Still to measure: main menu and loading; a station, an outpost,
  flight, quantum, a gateway; a seat; a tracked contract; a sale; a
  regenerate; the option on without the variable; the armistice flag.
- **The options screen does not let the passphrase be typed** (owner,
  same session): the box shows it and copies it, the only way to
  change it there is Regenerate. The dataminer's "set your own, up to
  128 characters" would then be a console variable or the file, not
  the menu — unverified.
- **Armistice** is `6/2/6/3` = 1, absent when off. Recorded leaving
  the Orison hangar by elevator: off in the hangar, on 19 s later;
  the location tree stayed `… > Orison` throughout (hangar, elevator
  and the spaceport's terminal hall are all just the landing zone).
  Owner: in a city the personal hangar is usually the only place
  outside armistice, and the flag follows the elevator — off while
  the elevator is attached to the hangar (its doors opening or
  closing there), on once it detaches. So "at a landing zone and not
  in armistice" reads as "in one's hangar": a usable signal for where
  freight-elevator and box scans happen, which the location alone
  cannot give.
  Limits of that reading (owner): only high-security space has
  armistice at all. Stations and outposts in Stanton do; in Pyro an
  outpost has none (and is a hunting ground), so "no armistice"
  there says nothing about a hangar. The hangar rule is for landing
  zones and stations that have armistice to begin with — the
  jurisdiction field may be the way to tell which those are.
- **Debug Info on** adds `9/5` to the frames (about 100 bytes), live
  as soon as the option is flipped, no reconnect: `9/5/1` fps,
  `9/5/2..5` frame / main / render / GPU time in ms, `9/5/6` video
  memory used and budget (MB), `9/5/7` network (ping first),
  `9/5/8` server figures (server fps first), `9/5/9` the universe
  time in unix ms of the game's own year (2991), `9/5/10` the shard
  name (`ptu_use1b_13459838_010`). Nothing in it Bosun needs: the
  shard and the universe time are the only non-performance fields.
- **Fifteen minutes recorded** (13:29:57–13:44:57 UTC, 17,352 frames):
  hangar → spaceport hall → freight screen, a ship claimed and
  repainted → back to the hangar → into the ship → out of the hangar.
  - The balance never moved (15,001,986): the claim and the paint
    cost nothing here, or were not charged on this build.
  - `9/2` (menu open) was 1 for nine seconds once, absent otherwise.
  - Armistice went off at 13:38:39 (back in the hangar) and on again
    at 13:44:18 (the ship flying out of it).
  - **Sitting down** (13:43:11): `6/2/1` 1 → 3 (seated), `6/2/3` the
    seat, `Krig_l21_wolf_Seat_Pilot_<entity id>`, `6/2/5` = 3 (the
    crew role). No frame of the events kind (top-level 5) came with
    it — as on 4.10.2, the seat is read from the state, not an event.
  - **The ship** arrives six seconds later as top-level `3`:
    `3/2/1` "Kruger L-21 Wolf" (a display name, no instance id),
    `3/2/2` `KRIG_L21_Wolf` (the class — what the Catalog keys on),
    `3/2/3` "Kruger Intergalactic", `3/2/4` the type; then lights,
    flight state, settings and power as flags, instruments under
    `3/2/8/3` (the only busy fields in the stream). Weapons are
    top-level `4` (`Krig_BallisticGatling_Bespoke_S4_<id>` twice).
  - The location tree did not change once: everything so far is
    "Orison".
- **Orison → Seraphim Station, recorded** (13:41:55 UTC on, the
  Wolf):
  - **The location ids are the log's codes.** On arrival the last
    level of the tree became `RR_CRU_LEO` / "Seraphim Station" — the
    very code Game.log writes for that station — two seconds after
    the jump ended (13:46:52). System, star and planet stayed
    (`StantonSolarSystem`, `StantonStar`, `Stanton2`). The tree did
    not empty in flight: it said Orison until it said Seraphim.
  - **Quantum** is `3/2/13`: `/1` the state (1 before the drive was
    armed, 2 armed, 4 travelling, 5 for a moment after, back to 2),
    `/2` and `/3` two 0..1 ratios (spool, calibration), `/4` the
    destination as `(1 id, 2 name)` = `RR_CRU_LEO` / "Seraphim
    Station", `/5` seconds left, `/6` distance left. Destination,
    time and distance were present only while travelling (a short
    hop: about two seconds).
  - `6/2/5` went 3 → 8 when the drive was armed and back to 3 after:
    this is the **operator mode**, not the crew role (3 in the normal
    flight mode, 8 in the quantum one). `3/2/12` flips with it.
  - **Armistice by the minute:** on over Orison, off at the end of
    the jump (13:46:50), on near the station (13:47:09), **off again
    inside the station's hangar** (13:48:38), seven seconds before
    the landed flag (`3/2/8/1/1` = 1). The hangar rule holds at a
    station too. `3/2/8/1/2` is the gear (3 down, 4 moving, 1 up, 2
    moving).
- **A contract accepted** ("Gilly #1", 13:51:38 UTC): the tracked
  contract is `6/2/7`. `/1` is a revision number (now 1) that stays
  in every frame; `/2` the details — `/2/1` the contract's id (a
  uuid), `/2/2` the title "Combat Gauntlet - Scenario #1", `/2/3`
  the giver "Gilly's Flight School", `/2/4/1` the current objective
  "Go to Asteroid Mining Base", `/2/6` = 1 (objectives in all; the
  count done is absent at zero). **The details came in ONE frame and
  were gone from the next:** they are sent when the revision changes,
  not continuously. A reader has to keep them, and one that connects
  later has to be checked for what it gets (open).
  Checked at once: a NEW connection gets the details in its first
  frame (1 of 39 frames in two seconds), then only the revision. So
  a reader that connects late misses nothing.
- **Seraphim → a mission's asteroid base** (13:53 UTC): the tree
  shrinks and grows as places are left and entered, level by level —
  `… > Stanton2 > RR_CRU_LEO`, then `… > Stanton2` (clear of the
  station), then `StantonSolarSystem` alone (in quantum, a second
  later), then on arrival `StantonSolarSystem > StantonStar >
  AsteroidCluster_MiningBase_Stanton2_Medium_08` / "Mining Base
  #R75-5PZ". So "nowhere in particular" is a short tree, and a
  mission place has an id and a display name of its own. The
  jurisdiction did not change. The quantum state passed through 3
  (aligning) this time; no destination was sent for this jump.
- **The contract through a fight** (waves of ships): every change
  bumps the revision (`6/2/7/1`: 2 on reaching the place, then 3, 4,
  5, 6 within a minute) and resends the details once. `/2/5` is the
  objectives done (1 after arriving), `/2/6` the objectives in all —
  it moved 1 → 2 → 3 → 2 → 3 as the mission added and closed steps,
  so done/total is a moving pair, not a progress bar. The objective
  text arrived as `Waves Defeated: %ls`: the game's own format
  string, unfilled — the wave count is not in the stream.
- **The contract completing, and its payout** (13:56:17 UTC):
  1. one last details frame: done 2 of 2, revision 9, no objective
     text;
  2. the next frame (50 ms on) has **no contract block at all** —
     the revision is gone too;
  3. 0.1 s later the balance steps 15,001,986 → 15,024,986: +23,000
     in one step.
  So a payout is "the tracked contract reached done = total and
  vanished, and the balance rose within a fraction of a second" — id,
  title and giver are known from the earlier frames. This is the
  mission income the logbook cannot see today (061's first blind
  spot), with a name on it. Only for the contract that is TRACKED;
  an abandoned or failed contract has to be measured (does it vanish
  without done = total?).
- **Dying in the seat** (two seconds later, the ship flown into the
  wreck): one frame of the events kind, `5/1/1` = 4 and 2 (leaving
  the seat, and death — the first events frame seen on any build);
  the vehicle block, the seat and the operator mode disappear and
  `6/2/1` returns to 1.
- **Guns and ammunition** (asked by the owner after the fight): the
  weapons block `4` lists each gun — `4/4/1` its class and entity id
  (`Krig_BallisticGatling_Bespoke_S4_<id>`), `4/4/2` powered,
  `4/4/3` ready, `4/4/4` in the fire group — and `4/5` the
  countermeasures by kind with their counts (48 and 5). **No
  ammunition count, no heat, nothing that says a gun fired:** through
  four minutes of firing two ballistic gatlings not one field of the
  block changed. The ship block has `3/2/11`, the hull as a 0..1
  ratio (1 → 0.51 in the crash), and `3/2/10/1`, a 0..1 ratio that
  moved through the fight (shields); `3/2/10/2` is four raw bytes (a
  float — the stray "field numbers" printed for it earlier were a
  misreading).
- **Respawning** (died 13:56:19, woke at Orison's hospital): for
  41 s the frames went on as before (on foot, at the mission site);
  at 13:57:00 the whole state emptied — no balance, no handle, no
  location, no locomotion — for eight seconds, and came back at
  13:57:08 as `… > Stanton2 > Stanton2_Orison`, armistice on, the
  jurisdiction two seconds after. No spawn or respawn event frame.
  For the reader: **an absent balance is "not known", never zero**
  (the desktop reader already ignores a frame without it) — though a
  real balance of 0 would also be absent on the wire, so "0 aUEC"
  cannot be told from "not sent".

## Idea: where you were when the game dropped you (owner, 2026-12-18)

After a crash or a kick the body and the ships stay in the world,
marked as the player's own for about half an hour before anyone may
salvage them. Knowing where one was — and on which shard — is then
worth a lot. What is at hand:

- **The shard** is in Game.log without any extra setting:
  `<Update Shard Id> New Shard Id: ptu_use1b_13459838_010` (PTU
  today; LIVE writes the same line). The telemetry has it too, but
  only in the debug group.
- **The place**: the telemetry's tree with display names, down to a
  mission site ("Mining Base #R75-5PZ"), the last quantum
  destination, armistice or not; the log's location codes as the
  fallback.
- **The ship**: hull class and name from the telemetry while seated.
- **That it was a drop, and when**: the logbook already marks a
  session that ended without the quit line (060, `clean: false`).
- Missing: coordinates. "At Mining Base #R75-5PZ" is as fine as it
  gets; in open space the tree is just the system.

So: on an unclean end, a card "you were at X in the Y, shard Z, at
hh:mm — about N minutes left". The half-hour is the owner's figure,
to be checked; whether the game puts a returning player back on the
same shard is not something we have measured.
- **Dying on foot** (a shuttle door at Orison, 14:03:53 UTC): one
  events frame with `5/1/1` = 2 alone — so 2 is death, and the 4
  that came with it in the ship was leaving the seat. Nineteen
  seconds later the state emptied for twelve seconds and came back
  at Orison, as after the first death. Still no respawn event.
- **Orison → HUR-L1** (14:12–14:20 UTC, the Wolf again):
  - The balance dropped 2,065 at 14:11:18, on foot at Orison before
    boarding (15,024,986 → 15,022,921) — what for is the owner's to
    say; the stream gives the amount and the second, nothing else.
  - The jump went in two legs. The long one (14:15:53 → 14:18:05)
    carried **no destination**; the short last one named it:
    `RR_HUR_L1` / "HUR-L1 Green Glade Station" — again the log's
    code. So the destination field is not dependable on its own.
  - **Jurisdiction follows the space:** "Crusader Industries" →
    `UEE` / "UEE" three seconds after the tree shrank to the system
    (14:15:58), and it stayed UEE at HUR-L1.
  - The tree on arrival: `StantonSolarSystem > StantonStar >
    RR_HUR_L1` — a Lagrange station hangs under the star, not under
    Hurston.
  - **Leaving the seat** wrote an events frame, `5/1/1` = 4
    (14:19:59), five seconds before the state said "on foot". Sitting
    down has not produced one yet.
  - Armistice off in the station's hangar (14:19:33), on when
    leaving it (14:20:52).
- **The imprint (where one regenerates) is not visible anywhere.**
  The owner transferred it to HUR-L1, reset it to the home location
  and transferred it again (14:21–14:24 UTC). The stream had no
  field for it and nothing changed in a frame; the balance did not
  move; Game.log wrote NOT ONE line for any of the three actions (no
  line at all in those minutes but the telemetry's own
  connect/disconnect notices). The only indirect trace is where one
  wakes up after a death — the location tree after the empty
  seconds. So the imprint can be learned after the fact ("you woke
  at Orison"), not when it is set.
- **The MOLE, pilot seat, open space** (14:32 UTC): ship "Argo
  MOLE" / `ARGO_MOLE` / "Argo Astronautics"; the seat is
  `ARGO_MOLE_SCItem_Seat_<id>` — no "Pilot" in the name, unlike the
  Wolf's, so a seat's name does not give the role on every ship.
  Weapons list only the pilot's two `KLWE_LaserRepeater_S2`; the
  mining lasers are not in it from this seat. `3/2/10/2` is 16 bytes
  here (four floats: the shield faces).
- **Scanning leaves nothing.** Two rocks were scanned (borase): no
  field for a ping, a scan's progress, a contact, a signature or a
  composition, in the stream or in Game.log.
- **The operator mode's numbers** (`6/2/5`), from what was seen
  against the dataminer's list "flight, combat, turret, missile,
  scanning, mining, quantum, refuel, salvage": 3 in the Wolf's
  normal mode, 8 with the quantum drive armed, 6 in the MOLE while
  scanning, 7 a moment later — which fits that list counted from 2
  (flight 2, combat 3, turret 4, missile 5, scanning 6, mining 7,
  quantum 8, refuel 9, salvage 10). The 7 = mining reading waits on
  the owner's word for what was switched at 14:32:23.
  Confirmed by the owner: one scouts in scanning mode (it shows the
  signature codes) and switches to mining mode at the rock to see
  its composition — that was the 6 → 7. So 6 = scanning, 7 = mining,
  and the numbering above stands for the five values seen (3, 6, 7,
  8; 2 and the rest by position only).
- **Scouting in the MOLE** (14:32–14:39 UTC): the mode went 6 → 7 →
  6 four times (7 held 46 s, 19 s, 26 s, 43 s) — one stretch of
  mining mode per rock looked at. Nothing else in the frame moved
  with a scan. The mining turret was not reached in this session:
  lasers, ore and quality from that seat are still unmeasured.
- Leaving the MOLE's seat (14:39:25) wrote **no** events frame,
  where leaving the Wolf's did — the mode fell 7 → 3 as the vehicle
  block vanished, and "on foot" followed two seconds later. The
  leave-the-seat event is not dependable; the state fields are.
- **Bed logout to the menu** (14:39:52): the stream **stays up** —
  same connection, frames keep coming, no reconnect needed.
  `9/1` game state: 3 in game → 1 → 2 for the loading screen (2 s)
  → 1 at the menu, so **1 = menu, 2 = loading, 3 = in game**; `9/3`
  goes `SC_Default` → absent → `SC_Frontend`. The whole player block
  empties in the same frame (balance, handle, location). Game.log
  marks it `<Channel Disconnected> cause=30016 reason="Remote
  Disconnect - Player requested disconnect"` then `Requesting game
  mode Frontend_Main/SC_Frontend` — a wanted end of the session with
  the game still running, to be told apart from a drop (for 060's
  clean flag and the last-known-place card).
  Today the desktop parser ends a session only on `SystemQuit` (or
  a log that stops without it): a bed logout leaves the session
  open, and time at the menu counts as play. Not changed — noted for
  the post-5.0 work.
- **At the menu and on quitting** (14:39:55–14:42:27): two and a
  half minutes of menu frames with nothing but game state 1,
  `SC_Frontend` and the debug block (its shard reads `local_shard`
  there). The stream ended in the same second as the log's
  `<SystemQuit>` line; the reader's connection simply closed. So for
  the app: frames with state 1 = game running, nobody in the
  universe; the stream closing = game gone.

### Still to measure (next PTU session)

- A mining turret seat: its name, the mode, whether the mining
  lasers are listed; the laser firing, a rock breaking, collecting.
- A purchase or a sale as a balance step; an abandoned or failed
  contract (does it vanish without done = total?).
- Loading into the universe and waking in a bed; Pyro's
  jurisdiction; Regenerate on the passphrase.
- Last, because it needs the launcher restarted: the telemetry
  option on WITHOUT the old `GRPC_CLIENT_SERVER_ENABLED` variable.

## Official: CIG's SDK, StarDeck and the Developer Terms (2026-12-18)

CIG announced telemetry the same day ("Introducing Telemetry &
StarDeck", comm-link 21500 — the article is drawn by script and was
not read here) and published two repositories under the GitHub
organisation `cig-oss`:

- `cig-oss/starcitizen-sdk` — "Star Citizen SDK sc-5.0.4": the two
  schema files (`crates/sc-telemetry-proto/proto/sc/game/telemetry/v1/
  api.proto`, `types.proto`, copies of the game source), Rust crates
  (client, mock server, field catalogue), the Telemetry Viewer (Tauri)
  and `docs/telemetry-service.md`. Game version named: Alpha 5.0.0,
  schema `sc.game.telemetry.v1`.
- `cig-oss/sc-stardeck-plugin` — StarDeck 1.0.1, CIG's own Stream
  Deck plugin (Rust). It finds the passphrase the way we meant to:
  from `GameTelemetryPassphrase` in the profile's `attributes.xml`.

Both are "source-available" under the **Star Citizen Developer Terms
and Licence**, not an open-source licence.

### What the service documentation settles

- The in-game option alone starts the service ("If the service
  started the local services server, 0 stops that server") — the old
  environment variable should not be needed; still to confirm here.
- The same switches as console variables for `user.cfg`:
  `server.game.telemetry.enabled`, `.passphrase` (up to 128 printable
  ASCII characters), `.trigger.actions.enabled`, `.debug.displayinfo`,
  `.stream.interval.ms` (50), `grpc.client.server.port` (2942, may be
  changed by the player), `grpc.client.server.external` (Local Only).
- Refusals: `UNAUTHENTICATED` wrong or missing passphrase;
  `RESOURCE_EXHAUSTED` for up to a second after a burst of wrong ones
  (so: never retry a wrong passphrase in a loop); `UNAVAILABLE` while
  the game has no passphrase yet. Regenerate closes open streams with
  `UNAUTHENTICATED`.
- The connection is not encrypted; External exposes passphrase and
  telemetry to the network.
- "The schemas can change in each game patch": fields are added,
  deprecated, removed numbers reserved; a breaking change gets a new
  package (`v2`).

### The schema against what we measured

Our wire readings hold. Names and corrections:

- `6/2` ActorState: 1 locomotion (1 on foot, 2 EVA, 3 seated),
  **2 crew_role (1 pilot, 2 gunner, 3 crew)** — the role comes as a
  field, the seat's name is not needed for it; 3 seat_name;
  4 uec_balance; 5 operator_mode; 6 location; 7 tracked_contract;
  **8 crime_stat** (as the HUD shows it); 9 player_name.
- Operator mode: 1 inactive, 2 flight, 3 combat, 4 turret, 5 missile,
  6 scanning, 7 mining, 8 quantum navigation, 9 refuel, **11 salvage**
  (10 is reserved — our guess of 10 was wrong).
- Events `5/1/1`: 1 spawn, 2 dead, 3 enter seat, 4 leave seat,
  5 respawn, 6 downed. We saw only 2 and 4; spawn, respawn and enter
  seat exist in the schema and did not arrive in our session.
- Game state: 1 front end, 2 loading, 3 in game (as read).
- Location: "cut at the first location hidden from the star map";
  jurisdiction "not set outside any jurisdiction".
- Quantum destination: "only set while aligning or traveling to a
  visible named location" — which explains the long leg without one.
- Contract: `contract_id` is the DEFINITION's id, "stable across
  accepts of the same contract" — not one acceptance; the objective
  text is meant to come "with its parameters filled in", so the
  `%ls` we saw is a defect on their side; `7` = `ends_at_unix_ms`,
  the time limit.
- Vehicle: 10 shields (1 level, 2 faces: 1, 2 or 4 of them),
  11 health, 12 master mode (+ spooled), 13 quantum travel (state:
  1 off, 2 idle, 3 aligning, 4 travelling, 5 cooldown).
- Weapons: name, powered, ready, in the preset; countermeasures by
  kind (1 decoy, 2 noise) with the charges left. No ammunition.
- Turret frame (`8`): one field, light amplification. **Nothing on
  mining, scanning, cargo, inventory or ammunition anywhere in the
  schema** — the turret session would not have found any.
- Actor vitals and environment (`6/1`, `6/3`): health, oxygen,
  hunger, thirst, body temperature, heart rate, gravity, pressure,
  intoxication; outside temperature, radiation, breathable air.
- Debug `9/5/11`: the shard's display name.

### The Developer Terms — what they ask of a tool that connects

Read from `LICENSES/LicenseRef-StarCitizen-Developer-Terms.txt`;
this is a reading, not legal advice. Sections 4–5 apply to whoever
"develop[s], test[s], distribute[s] or operate[s] a tool that
connects to Star Citizen"; players of a finished tool need not
register.

- **Free**: no fees, advertising, sponsorship, paywalls or paid
  bundles; voluntary donations allowed outside RSI services, with no
  benefits to donors. Bosun's standing rule already.
- **Own name, plain-text compatibility, "independent, neither
  endorsed nor supported"** on community releases. No game artwork
  or logos licensed.
- **Player control**: display data to the player it concerns; send
  only documented commands the player deliberately starts; a display
  update "must never trigger a gameplay action"; no automation, no
  changed game files, no hidden data, no other players' information.
  We send nothing.
- **Before installation**: explain what the tool does, its limits
  and how it uses data; give a support and a privacy contact.
- **Section 5, the one that bites**: "Keep telemetry on the player's
  device and connected local peripherals unless the documentation
  expressly permits a specific transfer and the player enables it.
  Do not sell player data, pool telemetry across players, track,
  profile or re-identify players". The documentation read here
  permits no transfer. **Bosun's desktop sends the balance it reads
  from the stream to the player's hosted logbook** (the Wealth
  monitor on the web is drawn from it), behind the player's consent
  per kind — the consent half is met, the "documentation expressly
  permits" half is not. Open, the owner's call: keep
  telemetry-derived readings on the device (the Wealth monitor would
  move into the desktop app or lose its source), ask RSI whether a
  player's own data in their own account is a permitted transfer, or
  go on as today. Until settled, nothing NEW from the stream
  (location, contract, ship, mode) should be planned as synced.
- Security duties (secrets out of code, fix vulnerabilities, report
  a compromise within 24 hours through RSI Support); RSI may change
  or retire fields with notice "where practicable"; age 18+.
- The terms cover the designated interface only: reading Game.log and
  taking screenshots stay where RESEARCH.md put them, under the EULA.
- For 066 (open source): our own code is ours ("You own your
  additions"), but anything copied from these repositories — the
  `.proto` files included — carries their licence, restricted to
  free Star Citizen use. Our reader walks the raw wire and holds no
  copy; keep it that way or keep such files apart and marked.

**Decided by the owner, 2026-12-18: carry on as today.** The balance
keeps syncing to the player's own logbook. Grounds: the player gives
explicit permission per kind, the footprint is small and controlled
(one player's own readings in their own account, nothing pooled,
sold or profiled), and the clause reads as aimed at companies
farming player bases. What keeps that true and must not erode: sync
only behind the player's consent per kind, never across players,
never to a third party, and say plainly in the app and the docs what
leaves the device.

- **Mining a rock leaves no trace in Game.log either** (PTU build
  13461600, session 17:04–17:25 UTC, a rock mined from the MOLE
  without a recording): from loading in to the end the log wrote a
  dozen lines in all — the group cache, a starmap route miss, the
  seat released at 17:15 — and not one on the laser, the rock
  breaking, or what was collected. With the schema silent too,
  mining content reaches Bosun only through the screens.

**Decided by the owner, 2026-12-18: the passphrase is typed in, not
taken.** Bosun gets a passphrase field in Settings and the player
pastes it there from the game's options. The app does NOT read it
out of `attributes.xml` on its own, although it could (and CIG's
plugin does): pasting it is the player's own act of letting Bosun
onto the stream — the consent is in the gesture. What follows for
the post-5.0 work: an empty field = telemetry not used, said plainly
with where to find the passphrase in the game; `UNAUTHENTICATED` =
"the passphrase is wrong or was regenerated — paste the new one",
with no retry loop (a burst of wrong ones locks every client out for
a second); the passphrase is kept on the machine like the other
secrets and never synced, never logged.
