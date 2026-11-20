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
