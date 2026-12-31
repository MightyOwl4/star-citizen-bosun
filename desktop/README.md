# Bosun desktop — automation/capture companion (Python + PyQt6)

Windows-only capture agent: hotkey → screenshot → screen-type detect →
OCR → confirm dialog → SQLite ledger (→ optional Supabase sync / UEX push).
See repo-root `ARCHITECTURE.md` for the full picture and the EULA hard
rules; `RESEARCH.md` for why every library was chosen.

Platform decision (2026-07-17): pure Python + PyQt6. Electron (+ optional
Python sidecar, gts-dashboard-style) was evaluated and declined — single
runtime, best CV ecosystem, smallest RAM footprint next to a running game
won. Build pipeline follows starfield-tool (uv + Makefile + PyInstaller).

## Layout

```
src/bosun/
  capture/   hotkey-triggered screen capture (mss / WGC)
  detect/    anchor-template screen-type detection (per-patch template packs)
  ocr/       tesseract digits + PP-OCRv4 text + rapidfuzz closed vocabs
  ledger/    SQLite ledger (schema arrives via specs/shared ledger spec)
  ui/        PyQt6: confirm/correct dialog, settings, overlay later
  sync/      Supabase sync (web app backend)
  uex/       optional UEX Corp API push
  app.py     GUI entry point (GUI imports stay inside main())
tests/       pytest — everything non-GUI runs headless in the container
fixtures/    raw screenshots per game patch (fixtures/<patch>/...) — collect
             these before writing any parser
```

## Commands (container-first — see repo-root CLAUDE.md rules)

- `make sync` — resolve deps / update `uv.lock` (in container)
- `make test` — pytest (in container; image bundles tesseract-ocr)
- `make lint` — ruff (in container)
- `make dev` — run the GUI. **Host-run exception**: needs an explicit OK
  first, since it installs deps on the host via uv.
- `make build` — PyInstaller packaging; not wired up yet (host-run,
  starfield-tool's `bin/build.sh` is the template).

Dependency notes: `opencv-python-headless` on purpose (no cv2 GUI — PyQt6
owns all windows); `pynput` for global hotkeys (swap for `keyboard` if
elevation issues appear). OCR load is capped (RESEARCH.md §Decisions):
rapidocr's onnxruntime sessions run on 2 threads (`BOSUN_OCR_THREADS`
overrides), and tesseract is a child process with `OMP_THREAD_LIMIT=1`.
Priority is the player's setting (**OCR priority**, `ocr.priority` in
the config: low, normal — the default — or high): for as long as a
read runs the whole Bosun process moves to below or above normal and
goes back after, and the tesseract child starts at the same level.
The whole process, not the worker thread: a lone low thread that
shares the GIL with the keyboard hook can stall key delivery.

## If it does not start, or misbehaves: `~/.bosun/bosun.log`

The exe is windowed — no console — so the app writes everything it
would have said to `%USERPROFILE%\.bosun\bosun.log` (1 MB, three old
files kept): the startup line (version, Python, Windows build, config
present or absent), the first-run vocabulary fetch, every scan-log
entry, every push or read failure with its traceback, every uncaught
exception on any thread, and Qt's own warnings. A failure before the
window exists also puts a plain message box on screen naming the
file. Ask for this file first when someone says "nothing happened".

The file is written to be posted: request URLs are not recorded (the
HTTP library logs warnings only), the home folder reads `~`, the
signed-in account's id reads `<account>`, and command lines (the
startup command, the restart) are left out.

**The server address must be https** (plain http is accepted for this
machine only: `localhost`, `127.0.0.1`, `::1`, `*.localhost`); the app
refuses to start otherwise. A sign-in is bound to the server that
issued it: with another `supabase_url` configured it is not used and
not sent, and the window shows "not signed in". **Sign out** forgets
the sign-in here and ends that session on the server.

A release build carries the catalog URL and anon key as defaults
(stamped by `bin/build-win.sh` from `BOSUN_SUPABASE_URL` /
`BOSUN_SUPABASE_KEY`; the release workflow takes them from the repo's
Actions variables and the build fails without them). A dev run has no
defaults and reads `~/.bosun/config.json`; `config.json` and the
environment override the build's values in that order.

## Settings and the startup command (feature 049)

**Settings…** (main window, tray menu) is a form over
`~/.bosun/config.json`: the startup command, the vision helper
(on/off, endpoint, model name, timeout), the hotkeys and box-scan
keys, how many captures are kept and for how long, and a **Delete
captures…** button. The file stays the source of
truth and hand-editable — the dialog writes only the keys it shows
and keeps everything else (providers and their sealed keys, the dwell
fine-tuning). A value equal to its default is removed from the file
rather than pinned. Settings are read once at start, so saving offers
**Restart Bosun now**. A setting an environment variable overrides is
shown greyed.

The **startup command** is one command line Bosun runs at start to
bring the vision helper up, so the model need not be started by hand:

```json
"startup": {"command": "ollama serve", "wait_s": 60}
```

- It runs only when the helper is on and nothing answers the helper
  endpoint yet — a server that is already up is left alone, and a
  warning says the command was skipped (once per session).
- It runs hidden (no console window); its output goes to
  `~/.bosun/startup.log`. Bosun then waits up to `wait_s` seconds for
  the endpoint to answer and probes the helper as usual.
- If it cannot be started, exits with an error, or the endpoint never
  answers, Bosun shows an alert with the command's last output and
  carries on: a helper that answers anyway is still used (the alert
  is your cue to check it is the model you meant), otherwise it works
  OCR-only; **Retry** on the helper line tries again. A
  command that returns cleanly at once (a launcher handing off to a
  background service) is not a failure.
- When Bosun quits it stops everything the command started that is
  still running — also what outlives the command itself (`ollama run
  <model>` launches the Ollama app and returns; the app and its server
  are stopped too). A server that was already up before Bosun is not
  touched.

The command runs with your own rights, as if typed in a terminal.

## Logbook (feature 056)

With the player's agreement Bosun reads two things the game itself
publishes and keeps a logbook from them — locally for ever, and in the
player's account for 90 days:

**Captures take their location from it** (feature 057): with the
*Location and balance* switch on, the refinery scan and the box scan
use the place the log says you stand in, before the name read off the
screen; the dialog says "from the logbook", and what the screen read
when that was another place. A game code is tied to a location by the
curated list (`game_place_codes`) or, failing that, by your own
**sightings** — a capture you confirmed at a place while the log
showed that code (most hits win). In flight, or at a code nothing
ties, the capture behaves as before.

**Event overlay** (tray menu → *Event overlay*): a debug readout in
the manner of the game's `r_displayinfo` — where the log says you are
and what that code means, the telemetry state, and the last 21 things
Bosun captured (logbook events and screen captures) with their state:
sent, waiting, refused, local. It is a narrow column in the bottom-right
corner of the GAME's window, growing upward, two lines per entry, and it is shown only while the game is the window in front
(alt-tab away and it goes; come back and it returns). A separate,
click-through, always-on-top window of Bosun's own: nothing is drawn
into the game, and all it asks Windows is which window is in front and
where it is. Other players' handles are never shown on it. Visible over
a windowed or borderless game only.

- **`Game.log`** (`<install>\LIVE\Game.log`, found automatically or
  named in Settings): followed read-only, by polling. The game rewrites
  it on every launch; old sessions sit in `logbackups` and can be
  imported.
- **The local telemetry stream** (gRPC on `127.0.0.1:2942`): present
  when Game Telemetry is set to Yes in the game's options. Since
  Star Citizen 5.0 the game answers only a request that carries its
  telemetry passphrase. Bosun has it one way: the player copies it in
  the game's options and pastes it into Settings. It is sealed for the
  Windows user in `~/.bosun/telemetry.json`, never logged and sent
  nowhere but to the game; Bosun does not take it from the game's
  profile, where it also sits. Without one no connection is opened. A
  refused passphrase (regenerated in the game, or another channel's)
  is said in Settings and tried again once a minute, never in a loop.
  One figure is read from the stream — the aUEC balance — and only
  the stream is ever asked for: the service's call that makes the
  game act is not in the code. The game's other three options (Game
  Telemetry Actions, Debug Info, Local Services Access) are not
  needed and Settings says to leave them off.
  Before 5.0 the stream needed the Windows user environment variable
  `GRPC_CLIENT_SERVER_ENABLED=true`, which Settings could write.
  Settings now shows it only where it is still set, with a button
  that removes it (HKCU only; no window is told, so it is gone for
  programs started after the next sign-in to Windows).

Both are passive reads of what the game writes or serves by itself: no
game memory, no injection, no game file touched, no input.

**Consent.** One question at start, before either source is opened;
closing it is No. The answer lives in `config.json`
(`"logbook": {"consent": …}` — `0` never asked, `-1` declined, `N` the
version of the event list agreed to; a longer list asks again). Two
switches choose the groups: *location, balance and ships* and
*inventory movements, purchases and transfers*. A group that is off is
dropped when read, never stored.

**What is read.** `logbook/parse.py` is an allow-list: a log line is
looked at only as far as its tag, and a tag that is not listed ends it
there. Other players fill the log — none of that is on the list. The
two named exceptions are the counterparty of an aUEC transfer and the
owner of a ship the player boards. The player's own handle is used to
tell "mine" from "not mine" and is never sent.

| Event | From |
| --- | --- |
| `location` (arrived / left, the game's location code) | `Update Inventory Location`, `RequestLocationInventory` |
| `balance` | telemetry |
| `ship_boarded` / `ship_left` | the ship-channel notice |
| `ship_called` / `ship_stored` | `SetVehicleSpawningInformations`, the stow line of a ship called this session |
| `item_moved` | `Inventory Mgmt Request Queued` |
| `cargo_left` | the freight elevator's `FillUnstowRequest`; `stacks_loaded` counts the kiosk's `MoveItemStack Success` lines at the same place in the ten minutes before (a box filled, then sent up — a count, never which items) |
| `purchase` / `sale` | the shop request with its `Success` response; `total` is for the whole quantity; a purchase says `to`: `worn` when the game re-queries a worn container within a second, else `local` |
| `commodity_trade` / `ore_sale` | the request, unless an error line follows within 5 s; `ore_sale` is the game's "refinery request" — ore sold at a refinery's ore terminal (a work order writes no line) |
| `session` | `started` from the log's own "Log started on" line (the one line read without a tag); `ended` from `<SystemQuit>` (`clean: true`), or — a crash, a killed game — at the stamp of the log's last line when the file is replaced or imported (`clean: false`) |
| `session` (062) | `joined` from `<Join PU>` (the server address and shard on the line are not read), `left` from `<CDisciplineServiceExternal::EndSession>`; the game closing in the universe writes no leave, the session's end ends the stay |
| `transfer` | the HUD notice of aUEC sent or received |
| `commodity_listing` | the box sizes a commodity terminal listed |

**Where it lives.** `logbook_events` and `logbook_kv` in
`~/.bosun/ledger.sqlite`; sent through the `logbook_append` RPC as the
signed-in player, every 30 s and at once on a location or balance
change. Signed out or offline, events wait. "Clear local logbook" in
Settings empties the local tables; the account's copy is deleted on the
website (Settings → Logbook).

## Tesseract (optional second opinion on digits)

`tesseract` is looked for on the PATH and then in
`C:\Program Files\Tesseract-OCR` (the UB Mannheim installer and
`winget install UB-Mannheim.TesseractOCR` both put it there and
neither edits PATH). It is always started by its full path, on one
thread and at the priority set in Settings; the folder Bosun runs from,
the folder of `bosun.exe` and relative PATH entries are never searched,
so a `tesseract.exe` dropped beside the app is not run.
The window's `extractor:` line, the tray menu and the startup log say
`tesseract found` / `not found`. Absent, uncertain digits get a zoomed
rapidocr second look instead.

## Vision helper (feature 041, optional)

A user-run local vision-language model reads every refinery capture
IN PARALLEL with the built-in OCR. The two readings are merged field
by field: agreement clears the amber highlight, disagreement shows
both values (right-click or Ctrl+Space swaps), a row only OCR produced
with no matching material is dropped as panel furniture, a row only
the model saw is added amber. Nothing skips the confirm dialog. Bosun
ships no model; with no endpoint the app behaves exactly as before.

Setup (ollama, the default):

   A model on the GPU still counts against system memory: Windows
   reserves system memory to match the video memory a program takes.
   With the 8B on the card the model server had 9.7 GB reserved and
   1.2 GB actually in RAM (measured 2026-12-19, RTX 5090, prompt
   store off). The reserve takes no RAM, but it counts against what
   Windows can hand out (RAM plus page file), beside the game's own
   — 47 GB that day. A fixed 40 GB page file on a 64 GB machine was
   not enough; a page file Windows manages is.

1. Install ollama, then `ollama pull qwen3-vl:8b-instruct` (~6 GB;
   `qwen3-vl:4b-instruct` is the ~3 GB lighter option). Pick by VRAM:

   | VRAM | run | expect |
   |---|---|---|
   | 32 GB | 8B on the GPU | 6.6 GB resident, 5–8 s per capture (measured, RTX 5090) |
   | 24 GB | 4B on the GPU; 8B only if the game leaves 7 GB free | ~4 GB resident (estimate) |
   | ≤ 16 GB | off the GPU: `CUDA_VISIBLE_DEVICES=-1` for ollama → CPU from system RAM (~7 GB free for the 8B, ~4 GB for the 4B) | a minute or more per capture (estimate); raise `helper.timeout_s` (e.g. 180) or it falls back to OCR |

   Take the `-instruct` tag: the bare `qwen3-vl:8b` is the *thinking*
   checkpoint, which cannot be told not to think — it spends 4–5 k
   characters reasoning per capture, runs 3–4× slower, and in testing
   collapsed duplicate-material rows and overran its output budget.
2. Run the server with the model kept resident for the whole session:
   set the environment variable `OLLAMA_KEEP_ALIVE=-1` before starting
   ollama. VRAM is decided once, when the game launches; a model that
   is already resident is memory the game never sees, while loading
   per capture would fight the game for it every time.
   Also set `OLLAMA_CONTEXT_LENGTH=8192`: ollama otherwise loads this
   model with a 32 k context and holds 10.3 GB of VRAM; 8 k is plenty
   for one 4K capture (~4.3 k image tokens + ~0.5 k output) and
   brings it to 6.6 GB. The status line shows what is resident.
   And set `LLAMA_ARG_CACHE_RAM=0`: ollama's model server otherwise
   keeps every finished prompt in RAM, up to 8 GB. Each tile Bosun
   sends is a different image (about 180 MB kept apiece), so nothing
   is ever found again and the store only fills — 5.6 GB after a
   day's scans, measured 2026-12-19. Without it the server held
   15.5 GB of Windows' memory, with it 9.7 GB (most of that mirrors
   the video memory and takes no RAM). A server that Bosun's startup
   command starts gets this setting by itself; one that starts with
   Windows needs the variable.
3. NVIDIA control panel → Manage 3D settings → ollama → *CUDA - Sysmem
   Fallback Policy* = **Prefer No Sysmem Fallback**. A tight fit then
   fails honestly (helper off) instead of paging VRAM to RAM and
   stuttering the game.
4. Start Bosun. The main window shows `vision helper: qwen3-vl:8b-instruct
   @ http://127.0.0.1:11434 · ready (1.8 s warm-up) · 6.6 GB resident,
   ctx 8k` — or why it is off.
   *Retry* re-probes after you start ollama late.

The capture hum tells you too: with the helper engaged the hum carries
a slow sonar sweep; the plain hum means OCR only (forgot to start the
model, or it is unreachable). The hum loops until the ping, and the
read runs on a worker thread, so the window stays live and the
status line says `reading… OCR + vision helper` while it works.

**How the helper reads.** OCR goes first; the helper then gets one
request per work-order panel, cropped from where OCR found the
panel (plus a banner crop for the station). It never sees OCR's
values — only the geometry. A whole-screen read of a three-panel
ultrawide dropped rows; crops at native resolution do not. The order
number is a fresh digit read of OCR's box. With no OCR panels at all
the helper reads the whole screen.

In-game `r_displayinfo` is fine to leave on: the station name stops
at the banner gap, so the debug overlay no longer rides into the
scan log.

Config (`~/.bosun/config.json`, all optional):

```json
"helper": {"enabled": true, "base_url": "http://127.0.0.1:11434",
           "model": "qwen3-vl:8b-instruct", "timeout_s": 30},
"captures": {"keep": 200, "max_age_days": 30}
```

The helper is asked about the refinery panels OCR found, cropped —
never about a whole frame: when OCR finds no panel the helper is not
asked for that capture. Its HTTP client ignores the system proxy.

Use `127.0.0.1`, not `localhost`: Windows resolves `localhost` to IPv6
first and ollama listens on IPv4 only, so each new connection waited
~2 s before falling back (a 5 s read became 20 s). The client rewrites
`localhost` to `127.0.0.1` anyway and keeps one connection open.

Env overrides: `BOSUN_HELPER=0` (off), `BOSUN_HELPER_URL`,
`BOSUN_HELPER_MODEL`. The helper only runs beside `local-ocr`; a
replace-mode cloud provider (`extractor: <provider id>`) turns it off.

**What the dialog asks.** Quality and yield only. To do and done are
still read, checked (to do + done = yield) and pushed, but never
shown; doubt about them turns the yield amber, and the yield's
tooltip gives the arithmetic. A rule marks where each order starts.

The dialog remembers the size and position you leave it in
(`~/.bosun/ui.json`); a remembered position is used only while it still
lands on a screen.

**Captures folder.** Every capture is kept losslessly in
`~/.bosun/captures/` with JSON sidecars (`.ocr`, `.helper`, `.merged`,
`.confirmed` / `.dismissed`), pruned to the last `captures.keep`
and to `captures.max_age_days` (30; 0 = no age limit), at start and
with every new capture. The first start that finds captures older
than the limit asks before deleting any ("Delete the old ones" /
"Keep all, no age limit" / "Ask me later").
This is debug evidence when a read goes wrong and the labeled corpus
that scores readers — keep the corpus with `"max_age_days": 0`.
Delete anything in it whenever you like; Settings has a button for
all of it.

**Only the game is captured.** Every trigger (the refinery hotkey,
the snapshot key, a dwell, a held sweep) takes a frame only while
Star Citizen is the window in front; otherwise nothing is grabbed and
a buzz and a tray note say so. A collecting session that gets no shot
for `sweep.idle_s` (300 s; 0 = never) closes itself into the review.

**Replay scoring** (dev, in the container; the host's ollama is
`http://host.docker.internal:11434` from inside):

```
docker compose run --rm tools uv run python -m bosun.replay \
    --readers ocr,helper,merged --helper-url http://host.docker.internal:11434 \
    --json build/replay.json
```

Per-class table against the confirmed captures plus the fixture truth
files: parasite rows, unsplit fused cells, quality / yield exact match,
order-number false flags, and the one that matters most, *confident
wrong* cells (wrong and not highlighted). The merged column is the
shipping gate for turning the helper on by default. Live end-to-end
test: `BOSUN_HELPER_URL=... uv run pytest -m helper`.

## Box scan (feature 042, experimental)

The freight kiosk (elevator / warehouse) shows your ore as boxes:
tiles with a quality label (`874Q`) and a stack count (`X1`), and a
tooltip per hovered tile with the material, the quality, the box
size and the fill (`Iron · 970 · 1 SCU`). The companion reads that
into the ledger's box rows (web 0.13.0 "By the box").

**How to scan (two steps).** Open the kiosk and stand square to it
(activating it locks the camera at the game's distance; you can
still slide sideways, but a skewed screen is not read), filter to
ore if you like, then press `Ctrl+Alt+Z` (or the *Collect boxes*
button): a small *collecting* window opens. Now **hover a box tile and hold
still for a moment** (or hover it and tap the snapshot key, Left
Shift by default) — the companion polls where the cursor is and,
the instant it has rested long enough for the game to draw the
tooltip, takes ONE frame (a shutter click says so). The tooltip is
read at once and the line appears in the window ("IRON · q970 · 1
SCU · full") with a ping; a buzz means no tooltip was read, so hover
again. Move to the next box, hold still, and so on; nothing is taken
while the mouse travels. The window counts hovered tiles against the
grid's labels ("q874: 1 of 4 tiles"). A warehouse taller than the
screen is scanned in pages: scroll, tap the page key (Right Shift by
default) or *Next page*, hover on. Press the chord again, or
*Done*, to end the collection: the shots are put together and the
*review* dialog opens. With the vision helper running it reads each
shot while you collect (075: a moment after you moved on, marks per
line, a bar in the footer, its hum; *Read ahead while collecting* in
Settings switches that off), and a page's grid is read when you turn
it, so little is left for Done. Cancel or
the X discards the shots. Still a passive screenshot anchored by the
OS cursor position; nothing is sent to the game.

**What it reads.** Each shot's tooltip goes through OCR; shots on
one tile are voted into one box; with the vision helper running, it
reads each tile's tooltip once more and the two are merged as for
refinery captures. The grid's tile labels give the expected number
of boxes per quality, so the dialog can say "3 of 4 tiles of q874
hovered". Empty containers (the refinery's empty-box bug) and other
items' tooltips are skipped and counted, never shown as rows.

**The review dialog.** The kiosk does not name its location, so the
dialog asks: the last location you confirmed is pre-filled amber
("last used — check it"), a header read is plain, none is red and
Confirm stays disabled until you pick one. Below, one row per
(material, quality) pair — Before (what the ledger holds there) ·
Scanned · Δ — expandable to its boxes (count × capacity · fill),
every cell editable, amber when a reader was unsure, red when it
cannot be pushed. Below them, **the qualities of the scanned ores
the ledger holds at that location that the scan did not see** — a
ghost, a box moved on — each ticked: ticked rows are deleted on
Confirm, and *Delete inventory not in the scan* is off until you tick it.
*Check again* asks the ledger for that place once more and compares
the scan as edited against it (an order collected after the scan).
Only the scanned ores qualify: a scan of iron says something about
iron there and nothing about the rest (a kiosk filtered to one ore
hides the others). **Confirm REPLACES exactly the scanned pairs at
that location and DELETES the ticked ones**, in one transaction;
everything else there is untouched. Cancel writes nothing. History shows the rows as
*scanned*.

**Hold mode** (`"mode": "hold"`) is the earlier gesture: hold the
chord and sweep the cursor over the tiles, frames at `fps` until
release or `max_s`. It has no per-box feedback and costs more OCR;
kept for anyone who prefers it.

**In the review.** Double-click a box cell to edit it (material,
quality, count, capacity, fill — the pairs regroup after a material
or quality fix); Ctrl+Space or right-click swaps in the other
reader's value where the two disagreed; Del or right-click drops a
box from the scan (a tile read twice, a tooltip that was no box) —
the pair shrinks by it or goes, and Confirm leaves a gone pair alone
at the location. Picking another location asks the ledger for that
place: the Before column and the "not in the scan" list become its
own, so a deletion proposed for the first guess never carries over
(offline, Before reads "?" and nothing is deleted).

**Captures folder.** A sweep keeps its sharpest frame as
`<stamp>-sweep.png` plus one tooltip crop per box (`.tip<N>.png`)
and the usual sidecars, under the same `captures.keep` prune. With
`"captures": {"evidence": true}` (or `BOSUN_EVIDENCE=1`) it also
keeps a per-frame log in the `.ocr` sidecar (every shot's cursor,
page and raw OCR text), the finder window of every shot that read
no tooltip (`.miss<N>.png`) or read one torn (`.torn<N>.png` — the
finder drew a panel and a field went unread; the quad it drew is in
the log line), and a collection that ends with no box keeps its
frames too — the debugging corpus; off by default.
`uv run python -m bosun.replay --kind boxes` scores the tooltip
readers (material, quality, capacity, fill, empty) and the finder's
detection rate; `uv run python -m bosun.extract --sweep <dir>` reads
a dumped sweep headlessly.

Config (`~/.bosun/config.json`, all optional):

```json
"sweep": {"hotkey": "<ctrl>+<alt>+z", "mode": "snap",
          "dwell_s": 0.4, "still_px": 4, "move_px": 40,
          "retry_s": 0.35, "retries": 4, "snap_key": "lshift",
          "snap_delay_s": 0.2, "page_key": "rshift",
          "fps": 4, "max_s": 20}
```

`dwell_s` is how long the cursor must rest before the shot (the
game needs ~0.3 s to draw the tooltip), `still_px` the hand jitter
that still counts as resting, `move_px` how far the cursor must
travel from the last shot before the next can fire (so a tile is
not shot twice while you read the window). The game often draws the
tooltip later than the dwell, so a shot whose read finds no tooltip
— or only half of one, a material or quality lost under a bright
icon — is taken again while the cursor stays put (at least `retry_s`
after the previous one, up to `retries` more times) until one reads
a whole box — the window keeps one row per rest and updates it, and
the buzz sounds only when the rest is given up. `snap_key` is the
**snapshot key**: while collecting, press it to take a shot at once
wherever the cursor is (`lshift`, `rshift`, `lctrl`, `rctrl`,
`lalt`, `ralt`, `space`, `capslock`, `tab`; `null` for none). It is
a key-state poll like the cursor read — no hook, no input. The grab
comes `snap_delay_s` after the key (the tooltip's chips fade in a
beat after its panel), and a chord with the Windows key (the
snipping tool's Win+Shift+S) never counts. `"mode": "snap"` (the
default) makes the key the only trigger; `"mode": "dwell"` also
fires by itself when the cursor rests.
`page_key` is the **page key** (same key names): scrolled the
warehouse? tap it, or press *Next page* in the window, and hover on
— the grid is read afresh, its tiles add to the total, and the
window says "page 2". **Never hover a tile on two pages: the app
counts it twice, by design** (it reads no scroll position). `fps` /
`max_s` belong to hold mode.
