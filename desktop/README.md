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
