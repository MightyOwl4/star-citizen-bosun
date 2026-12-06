# 049 — plan (desktop only)

## config.py
- `Startup(command: str = "", wait_s: float = 60.0)`, `Config.startup`
  from `"startup": {"command", "wait_s"}`.
- The dialog's contract, Qt-free and tested:
  - `SETTINGS`: (section | None, key) → default, the keys the dialog owns.
  - `read_settings(path)` → values as the FILE has them (not env).
  - `apply_settings(data, values)` → new dict: non-default set,
    default removed, emptied sections dropped, the rest untouched.
  - `save_settings(values, path)`; `env_overrides()` → key → env name.
  - `settings_problems(values)` → messages (hotkeys, key names, URL,
    numbers).

## startup.py (new, Qt-free)
- `StartupProcess(command, log_path)`: `start()` (shell, hidden, own
  process group, output → log), `exit_code()`, `stop()` (process tree:
  a job object on Windows — every descendant, even after the command
  exits, KILL_ON_JOB_CLOSE; `taskkill /T /F` if no job; `killpg`
  elsewhere), `tail()`.
- `bring_up(command, wait_s, is_up, holder, …)` → `Outcome(state,
  message)`; states `off | already-up | started | failed | timeout`.
  Injected clock/sleep/process factory for tests.

## app.py
- `probe_helper` worker: `bring_up` before `start_helper` when a
  command is set and the helper is on; label "starting the model…";
  `failed`/`timeout` → `bridge.startup_failed` → non-modal warning box.
- `app.aboutToQuit` → stop the held process.
- "Settings…" button + tray item → `ui/settings.py` dialog; on save,
  ask to restart; restart = flag, `app.quit()`, relaunch after the
  event loop ends (the old instance's hotkeys are released first).

## ui/settings.py (new)
Thin QDialog over the config functions; checked by the owner over
`make dev` (as the other dialogs are).

## Docs
README: "Settings" + "Startup command" sections.
