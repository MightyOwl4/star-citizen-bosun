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
elevation issues appear); OCR thread caps and below-normal process
priority are mandatory (see RESEARCH.md §Decisions).

## Vision helper (feature 041, optional)

A user-run local vision-language model reads every refinery capture
IN PARALLEL with the built-in OCR. The two readings are merged field
by field: agreement clears the amber highlight, disagreement shows
both values (right-click or Ctrl+Space swaps), a row only OCR produced
with no matching material is dropped as panel furniture, a row only
the model saw is added amber. Nothing skips the confirm dialog. Bosun
ships no model; with no endpoint the app behaves exactly as before.

Setup (ollama, the default):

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
"captures": {"keep": 200}
```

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
`.confirmed` / `.dismissed`), pruned to the last `captures.keep`.
This is debug evidence when a read goes wrong and the labeled corpus
that scores readers. Delete anything in it whenever you like.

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
