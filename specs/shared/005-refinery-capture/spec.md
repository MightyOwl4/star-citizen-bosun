# 005 — Refinery order capture (desktop + shared schema + web)

## What & why

The desktop app's maiden feature: hotkey screen capture of the in-game
refinement terminal → extraction → validated work orders in the shared
DB → web panel with an explicit "transfer to <storage location>" that
converts yields into holdings. First real step of the vision's
automation pillar (web = full manual, desktop = automation helpers).

## Clarifications (answered 2026-07-19)

- Orders are separate state tied to the refinery's location — NOT
  holdings. Collection destination in game is station inventory OR a
  docked ship's cargo grid; ships unmodeled → transfer destination is
  any storage location. Future: "logistics"/in-transit states (cargo
  can be lost to bad landings, bugs, pirates) — status kept extensible.
- Yields shown in cSCU on the terminal; ÷100 → SCU at transfer/display.
- Player res 5120×2160; viewing angle and reflections vary.
- Terminal has horizontal scroll (more orders) and vertical scroll
  (more ore rows): v1 captures what's visible; re-captures MERGE yield
  rows by (material, quality).
- Station specialization table: out of scope (UEX refineries API later).
- **Pluggable extraction** (user requirement): the scanning step is a
  swappable backend — local OCR default; vision-LLM APIs (anthropic /
  openai-compatible) with user-supplied tokens in ~/.bosun/config.json.
  Domain validation runs identically on every backend's output.

## Requirements

- FR-040: schema — refinery_orders (user, location, order_number
  unique; status processing|transferred; captured_at; eta) +
  refinery_order_yields (order, material, quality PK; yield/done cSCU).
  Dev RLS (OAuth T12 lockdown list). "ready" derived from eta.
- FR-041: extraction contract — RefineryScreen of Fields carrying
  value/raw/confidence/status/source/bbox; backends: local-ocr
  (RapidOCR full pass + per-panel zoomed CLAHE second pass + lazy
  tesseract digit re-reads) and vision-api.
- FR-042: domain validation, backend-agnostic — material names fuzzy
  vs catalog; qualities snapped to the ore's 8 tier constants; row
  arithmetic todo+done=yield(±1); station vs storage locations
  (token-set, junk-tolerant); fused digit-run SEGMENTATION constrained
  by tier-prefix + arithmetic (deterministic recovery of merged cells);
  order numbers inferred from panel position when the glyph is lost
  (LOW_CONF). Degraded values are FLAGGED, never confidently wrong.
- FR-043: vocabulary fetched from the shared catalog (cached
  ~/.bosun/vocab.json) — no static copies that go stale.
- FR-044: CLI `python -m bosun.extract <image> [--push] [--extractor]`
  (containerized E2E surface); GUI: global hotkey → mss grab → confirm
  dialog (uncertain cells highlighted, editable) → push. Pushes upsert
  orders and MERGE yield rows; unresolved rows are skipped + counted.
- FR-045: web — Refinery orders panel on Materials (ETA countdown /
  ready, yield chips with element tiles, SCU conversion); Transfer flow
  with destination autocomplete (station prefilled) merging into
  holdings and flipping status.

## Non-goals (this cut)

- Live hotkey verification (needs the game; host-run — user).
- Perspective rectification (needs native-res/glare fixtures; layout is
  skew-tolerant for near-frontal captures).
- Specializations parsing, UEX job push, logistics states,
  multi-monitor UX, provider settings UI.
