# Star Citizen Ore-Pipeline Inventory Tracker — Feasibility Research

*Research date: 2026-07-13. Game version at time of research: SC Alpha 4.8.3 LIVE. Findings verified via multi-source adversarial verification (23 confirmed claims, 2 refuted); items marked "unverified" came from single fetched sources.*

## Verdict

**Feasible, with strong precedent, and the timing is unusually good.** Screen-capture + OCR of Star Citizen's UI is a proven, working pattern (multiple open-source tools do it today), non-injecting overlays are shipped publicly without documented anti-cheat problems, and the market leader in exactly this space — **Regolith Co — shut down in June 2026**, leaving its users without a home and its OCR code open source for reuse. The main risks are legal gray-zone (EULA data-collection clause) and UI churn across patches.

---

## 1. Existing tools & the gap

| Tool | What it does | OCR/capture? | Status |
|---|---|---|---|
| **Regolith Co** (regolith.rocks) | Mining work orders, refinery-order & rock-scan capture from screenshots, yield/share calculators | **Yes** — screenshot-upload OCR (PaddleOCR PP-OCRv4 via `@gutenye/ocr`, browser-side) | **Shut down** — "End of Operations" page, stub committed 2026-06-01. OCR library (`@regolithco/ocr`) still open source, pushed 2026-04-12 |
| **UEX Corp** (uexcorp.space) | Crowdsourced commodity prices, refinery yields/workloads, terminals, trade routes; tracks 4.8.3 LIVE | No OCR on the site itself; its ecosystem has "Data Runner" clients (SC-Datarunner-UEX uses Tesseract to feed terminal prices in) | Active; public API v2.0 |
| **SC Toolbox (Beta V2)** | 9-tool always-on-top overlay suite; Mining Signals module reads scan %, mass, resistance, instability live from the HUD | **Yes** — SC_OCR: CNN (ONNX) + per-ship anchor templates | Active (release Jun 2026), CIG Staff Pick on RSI Community Hub, 130+ testers |
| **SC_Signature_Scanner** | Transparent always-on-top overlay; reads mining signature numbers, shows mineral name | **Yes** — mss capture @500ms + OpenCV + Tesseract (PSM 7, digit whitelist, 3-frame majority vote) | Active fork (seneca0815-rgb; original Diftic repo 404s) |
| **StarCitizen-ScanIdentifier** | Region capture → scan-signature lookup against local DB | **Yes** — PyAutoGUI + Tesseract + Pillow + PyQt6 + SQLite | Releases through Jan 2025 |
| **Arkanis Overlay** | In-game (topmost-window) search, trading, location data built on UEX API | No — API-driven | Active, 114+ releases, latest Jan 2026 |
| **Elguapoes Warchest** | Mining/refinery logger, mineral tracker, rock-break calculator | No — manual entry | Listed on UEX community tools |
| **sc-refinery-tracker** | Web app, manual "Add Job" dialog, browser localStorage | No | Stale since 2022 |
| **StarLogs** | Real-time Game.log parser → second-screen web dashboard (Flask + SSE) | No — log parsing | v0.9.1 Nov 2025 |

**The gap (verified 3-0):** every existing OCR tool targets the *mining scanner HUD panel*. Nobody OCRs **inventory screens, mining-bag/cargo readouts, or refinery terminals into a unified cross-location ledger** that tracks ore through mining → refinery → local inventory → transfer. Regolith was the closest (refinery-order screenshot OCR) and it's gone — its users are a ready-made audience, and its shutdown announcement is worth reading for why it ended (sustainability? burnout? game changes?) before committing.

## 2. Legal / anti-cheat risk

**EULA (verified verbatim against the live text):**
- Prohibits "cheats, automation software (bots), hacks, mods or any other unauthorized third party software designed to modify the Game experience."
- Separately prohibits software that "intercepts, mines, or otherwise collects information from or through the Game… including any software that reads areas of RAM." **Memory reading is explicitly out.**
- Passive screen capture is *not* explicitly named — but a claim that the EULA "leaves passive capture unaddressed" was **refuted 0-3** in verification: the data-collection clause plausibly covers screen scraping. This is a **gray zone, not a safe harbor**. Community devs ship anyway with "use at your own risk" disclaimers.
- Escape hatch: "RSII may, at its sole and absolute discretion, allow the use of certain third party user interfaces." No formal approval process exists, but SC Toolbox being a **CIG Staff Pick on the official Community Hub** is de-facto tolerance of overlay+OCR tools.

**Easy Anti-Cheat (in SC since ~3.15.1, Dec 2021):**
- CIG's documented enforcement is **file-integrity based**: EAC blocks login / kicks when programs "alter or interfere with the Star Citizen game files, no matter how innocent."
- Neither EAC KB article mentions overlays or screen capture as ban triggers; CIG's overlay guidance treats them as crash-troubleshooting items, not violations.
- Practical dichotomy: passive external capture (like OBS *window* capture) works fine; **injected hooks** (OBS *game* capture's graphics-hook DLL) have been broken by EAC. SCOverlay explicitly avoids DLL injection to stay EAC-safe.
- Context: CIG ran a **permaban wave in July 2025** against cheaters/dupers and promised tighter restrictions — tolerance posture can shift without notice.

**Design rules that fall out of this:** never read memory, never inject/hook, never touch game files, never automate input (that's the "bots" clause). Capture externally, display in a separate topmost window or second screen. RatScanner (Escape from Tarkov) validates this posture: 5+ years, ~1,000+ daily users, purely external capture, no proven bans, no developer blessing.

## 3. Data sources beyond OCR

- **UEX API 2.0** (free Bearer token, 172,800 req/day, 120 req/min) is both a data source and a backend:
  - GET: commodity prices/history/routes, refinery methods/yields/capacities, terminals, locations.
  - POST: `user_refineries_jobs_add` accepts `id_terminal`, `id_refinery_method`, `cost`, `time_minutes`, and an `items[]` of `{id_commodity, quantity, yield}` — **an exact match for the fields on an in-game refinery terminal order**. Also `user_trades_add` and `data_submit`.
  - Caveats: crowdsourced averages (per-user data only via the user_* endpoints), each user needs their own UEX secret key, no edit endpoint for refinery jobs.
- **Game.log parsing** (StarLogs precedent): viable and used in the community, but the log exposes combat/death/vehicle-destruction/disconnect/system events — **no mining, cargo, or inventory events**. Log parsing can't replace OCR for this project; possibly useful for session/location context only. *(single-source, unverified)*
- **No official game API exists.** OCR is the only route to inventory/refinery screen contents.

## 4. Technical approach

**Capture (Windows-only — EAC/SC only run on Win10/11):**
- **Windows.Graphics.Capture**: per-window capture, works across hybrid iGPU/dGPU setups, one consent picker per target (reusable across sessions). Frames arrive as D3D11 surfaces (BGRA8) — copy to CPU before OCR. Yellow capture border is OS-drawn; removable only on Win11. **Recommended.**
- **DXGI Desktop Duplication**: no picker/border, but must run on the GPU driving the display — flaky on hybrid laptops.
- Simpler MVP option: hotkey-triggered screenshot of a region (mss/PyAutoGUI), like every existing SC tool. RatScanner's lesson: **scan on user action (hotkey/click), not continuous OCR** — less compute, fewer false positives.

**OCR:**
- **Tesseract**: ~10 MB, CPU-only, fast (~0.8s/doc); works on SC UI with preprocessing (existing tools use PSM 7 + digit whitelists + multi-frame voting).
- **PaddleOCR PP-OCRv4**: more accurate, ~500 MB, slower on CPU — but **validated on SC UI by Regolith**, whose open-source `@regolithco/ocr` (ONNX, runs in Node and browser) plus its Levenshtein fuzzy-matching against known ore/refinery/method vocabularies is directly reusable.
- SC Toolbox's approach for stylized panels: small CNN classifier + anchor-template matching per screen type — robust for fixed-layout panels.
- Domain constraints do the heavy lifting: ore names, refinery names, and methods are closed vocabularies; quantities are digits. Fuzzy-match everything against known lists.

**Presentation:** topmost transparent window (proven: SC Toolbox, Arkanis, SC_Signature_Scanner — game must be Borderless/Windowed, which is the SC norm) or a second-screen/phone web dashboard (proven: StarLogs' Flask+SSE pattern). **No injection, ever.**

## 5. UI volatility risk (the real ongoing cost)

- SC ships ~quarterly majors plus point patches. Alpha 3.23 (May 2024) reworked Starmap, mobiGlas, FPS HUD, and interaction UI **in one patch**, invalidating any pre-3.23 templates; it even shipped **two coexisting looting/inventory UIs with a user toggle**.
- CIG is migrating legacy Flash UI to "Building Blocks" **piecemeal across patches** — ongoing churn, not a one-time event. Inventory UI/UX was reworked again around 4.7 (unverified).
- Mitigations: anchor-template detection per screen type with a versioned template pack downloadable independently of app releases; confidence thresholds with a manual-correction UI as first-class (not an afterthought); test-screenshot corpus per patch; expect PTU/EPTU users to send you next-patch screenshots early. This maintenance burden is likely a factor in why Regolith shut down — budget for it.

## 6. Recommended architecture & MVP

```
┌─ Star Citizen (Borderless) ─┐
│                             │   hotkey-triggered capture
│  inventory / refinery / bag │ ──────────────────────────┐
└─────────────────────────────┘                           ▼
                                  ┌──────────────────────────────────┐
        topmost overlay or        │ Companion app (Windows)          │
        web dashboard  ◄───────── │ Windows.Graphics.Capture         │
        (localhost, phone/2nd     │ → screen-type detect (anchors)   │
         screen)                  │ → OCR (Tesseract digits /        │
                                  │   PaddleOCR text) → fuzzy-match  │
                                  │   closed vocab → confirm UI      │
                                  │ → SQLite ledger:                 │
                                  │   item, qty, location, container,│
                                  │   state(mined→refining→stored→   │
                                  │   in-transit), timestamps        │
                                  └───────────┬──────────────────────┘
                                              │ optional push
                                              ▼
                                  UEX API (user_refineries_jobs_add,
                                  user_trades_add) + GET price data
```

**MVP (in order):**
1. **Refinery-order capture** — best structure-to-value ratio: clean terminal text, fields map 1:1 to UEX's POST schema, and it's the exact feature orphaned by Regolith's shutdown. Hotkey → capture → parse → confirm/correct dialog → SQLite (+ optional UEX push).
2. **Local inventory scan** — capture ore/commodity rows + quantities at a location; ledger keyed by location.
3. **Pipeline states** — mining bag → refinery work order (with completion timers from refinery data) → stored inventory → manual "in transit to X" moves; one unified cross-location view.
4. Later: mining-bag HUD capture, price-aware "where should I refine/sell" using UEX GET data, template-pack auto-update, **crafting wishlist** (blueprint ingredients from the Star Citizen Wiki API diffed against the ledger — see §6b; pure API work, no OCR).

**Stack suggestion:** the whole precedent ecosystem is Python (mss/PyAutoGUI, OpenCV, pytesseract, PyQt6, SQLite) — fastest path. If you'd rather have Regolith's battle-tested OCR, that pulls toward TypeScript/Electron or Tauri+Node sidecar to reuse `@regolithco/ocr` directly.

## 6b. Crafting data for the wishlist feature (researched 2026-07-13)

Goal: a crafting wishlist that computes what/how much to mine/refine. **No OCR needed for recipes — structured sources exist:**

- **Star Citizen Wiki API — the winner**: `https://api.star-citizen.wiki/api/blueprints` (free JSON, open source). Verified live: each blueprint has `output_name`/`output_class`/`output` (item specs), `craft_time_seconds`, `is_available_by_default`, `unlocking_missions`, and an `ingredients[]` where each entry is `{name, kind: "resource"|"item", quantity_scu | quantity}` — e.g. Omnisky III Cannon = 0.36 SCU Agricium (resource) + 7× Hadanite + 7× Dolivine (items). **Resource ingredients are in SCU — the same unit as refinery output and cargo**, so wishlist→ledger math is direct. Even includes dismantle-return quantities. Data comes from unpacked game files (octfx/ScDataDumper pipeline), auto-updated per patch.
- **scmdb.net** — Missions, Crafting & Mining DB (blueprint↔mission mapping, Item Fabricator ore-bonus calcs). JS SPA, no public API found; good as a human reference for mission-sourced blueprints, not as a data feed.
- **sc-craft.tools** — 1,000+ blueprints extracted from game files, auto-updated per patch; browse-only (no API found; site 403s scrapers). Similar: star-crafting.com, sccrafter.com, sccraftlab.com, citizen-starter-guide.com blueprint finder.
- **Self-extraction fallback** if the wiki API ever lags a patch: unp4k → ScDataDumper / scunpacked (richardthombs/scunpacked, StarCitizenWiki fork) parse game XML → JSON.

**Wishlist design consequence:** wishlist items → sum blueprint `ingredients[]` → diff against the OCR'd inventory ledger → "still need X SCU of ore Y (≈Z SCU raw at refinery yield W, from UEX refinery data)". Resource-kind ingredients map to refinery outputs; item-kind ingredients (gems like Hadanite) map to hand-minable/FPS-mining tracking. Cache blueprint JSON locally keyed by game patch.

## Decisions made (2026-07-13, follow-up discussion)

- **Stack: Python.** The whole SC OCR tool ecosystem is Python; every component has a proven precedent. Regolith's accelerator still applies: PaddleOCR is Python-native (its JS lib was a port *of* it), so the PP-OCRv4 models Regolith validated on SC UI are usable via `paddleocr` or the lighter `rapidocr-onnxruntime`; only the fuzzy-matching needs porting (`rapidfuzz` + closed ore/refinery/method vocabularies, a few lines).
- **Chosen libs:** `mss` (capture; `windows-capture` if WGC per-window frames needed) · `keyboard`/`pynput` (hotkeys) · OpenCV (preprocessing/anchors) · `pytesseract` PSM 7 + digit whitelist for quantities, PP-OCRv4 for text · `rapidfuzz` (vocab matching) · stdlib `sqlite3` · PyQt6 topmost overlay and/or FastAPI+SSE second-screen dashboard · `httpx` (UEX) · PyInstaller/Nuitka packaging.
- **Platform: Windows 10/11 only** for the capture agent (SC+EAC only run there; WGC needs Win10 1803+, yellow capture border suppressible only on Win11, `GraphicsCaptureSession.IsSupported()` runtime check). Ledger/dashboard/UEX layers stay portable. Game must run **Borderless/Windowed** for any overlay.
- **OCR on CPU only — but treat CPU as contested too.** SC is one of the few games that scales across many cores (measurable 9800X3D→9950X3D difference), so *both* CPU and GPU are contested; CPU still wins for OCR because VRAM is the scarcest, least-addressable resource (typical cards 12–16 GB; SC observed taking ~22 GB at 4K/5K2K, per user's own experience), while system RAM is cheap to add. Consequences: OCR must be a short burst, not a steady load — cap OCR threads (Tesseract OMP_THREAD_LIMIT=1–2; rapidocr/onnxruntime intra-op threads=1–2), run the worker at below-normal process priority, and keep model weights in system RAM. Normalize captures (resolution/UI-scale-dependent anchors; HDR can shift colors — tone-map to SDR or document a supported display config for MVP).
- **Scan on hotkey/user action, not continuous OCR** (RatScanner lesson: less compute, fewer false positives).
- **Development moves to Windows next session** (dual-boot) so capture/OCR can be tested against the live game.

## Next-session kickoff (on Windows)

1. `git init` this repo if not done (research + future code travel together; consider pushing to a remote so the Linux copy stays in sync).
2. Install: Python 3.12+, Tesseract-OCR Windows build (UB Mannheim installer), `pip install mss opencv-python pytesseract rapidfuzz pyqt6 httpx rapidocr-onnxruntime keyboard`.
3. **Collect fixtures first**: with SC running (Borderless), grab raw screenshots of (a) refinery terminal order screen, (b) local inventory with ore boxes, (c) mining bag/cargo readout — several resolutions/locations if possible. Put in `fixtures/<patch-version>/`. All parser work is then testable offline (including back on Linux).
4. Scaffold: `capture/` (mss region + hotkey) → `detect/` (anchor/template screen-type detection) → `ocr/` (tesseract digits + ppocr text + rapidfuzz vocab) → `ledger/` (SQLite: item, qty, location, container, state mined→refining→stored→in-transit, timestamps) → `ui/` (confirm/correct dialog first; overlay later) → `uex/` (optional push).
5. MVP target: hotkey → refinery-order capture → parse → confirm dialog → SQLite. Answer open question #2 (does 4.8.x terminal UI still match Regolith's templates?) while collecting fixtures.
6. Get a UEX API key (free Bearer token, uexcorp.space) and read Regolith's shutdown statement + `@regolithco/ocr` repo before writing the parser.

## Open questions

1. Read Regolith's shutdown statement and its GitHub issues — why did it end, and how much of its work-order model is worth adopting wholesale?
2. Does the current (4.8.x) refinery terminal / inventory UI differ from Regolith's templates? (Its OCR was last pushed 2026-04-12 — probably close to current.)
3. Worth asking CIG (Spectrum/support ticket) whether passive screen-capture OCR falls under the EULA data-collection clause, given the third-party-UI discretion clause and the post-2025 enforcement posture?
4. Exact per-patch churn rate of inventory/refinery screens specifically (vs HUD) — check patch notes 4.0→4.8 for those screens.

## Key sources

- https://github.com/ScPlaceholder/SC-Toolbox-Beta-V2 · https://github.com/seneca0815-rgb/SC_Signature_Scanner · https://github.com/Radozada/StarCitizen-ScanIdentifier · https://github.com/ArkanisCorporation/ArkanisOverlay
- https://regolith.rocks (shutdown notice) · https://github.com/RegolithCo (open-source OCR)
- https://uexcorp.space/api/documentation/ (incl. `post_user_refineries_jobs_add`)
- https://robertsspaceindustries.com/en/eula · CIG EAC KB articles 4412282759191 / 4412276152343
- https://github.com/RatScanner/RatScanner (Tarkov precedent) · https://github.com/Ozy311/StarLogs (Game.log parsing)
- https://learn.microsoft.com/en-us/windows/apps/develop/media-authoring-processing/screen-capture · https://starcitizen.tools/Update:Star_Citizen_Alpha_3.23.0
