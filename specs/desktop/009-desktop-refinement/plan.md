# 009 — plan

- **Ledger schema v1** (`ledger/db.py`): migration loop (v0→v1) adds
  `scan_events` (at, source hotkey|file, station, orders, rows,
  outcome parsed|pushed|dismissed|error, detail). Helpers `log_scan`,
  `recent_scans(limit)`, `default_ledger_path()` (~/.bosun/
  ledger.sqlite). Pure sqlite — containerized tests cover migration,
  insert, ordering.
- **Auth UI** (`app.py`): auth row in the window — state label +
  Sign in (Discord)/(Google) buttons when signed out, Sign out when
  in. `auth.login()` blocks up to 180 s → run on a worker thread,
  results hop back over Qt signals (Bridge gains auth_done/auth_failed).
  Sign out deletes auth.json. Tray tooltip reflects state.
- **File feed** (`app.py`): "Scan screenshot…" → QFileDialog
  multi-select (png/jpg/jpeg/bmp/webp) + window drag-and-drop; each
  file cv2.imread → the same handle_capture path as the hotkey, tagged
  source="file". Unreadable files log an error event instead of
  crashing.
- **Scan log wiring**: handle_capture logs `parsed` (station raw,
  counts); confirm dialog's submit logs `pushed` (server counts),
  reject logs `dismissed`; pipeline/push exceptions log `error`.
  `show_confirm_dialog` returns whether it was submitted.
- **Log panel** (`app.py`): read-only list, newest-first, seeded from
  recent_scans at start, prepended live. Window grows to fit.
- Verification: `make test` + `make lint` (container); live GUI run is
  the user's (make dev) — buttons, drag-drop, log persistence.
