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
