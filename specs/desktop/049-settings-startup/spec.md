# 049 — Settings dialog and the startup command (desktop)

Status: implemented 2026-12-05 (dev), awaiting the owner's `make dev` check

## Why

The vision helper (041) is a loose integration on purpose: Bosun
expects an endpoint that speaks a protocol and leaves the choice of
model and runner to the player. The price is a chore — the player
starts the model by hand before every session. A **startup command**
takes the chore away without tightening the integration: Bosun runs
whatever line the player gives it, and nothing else about the helper
changes.

The command needs somewhere to be typed. That is the occasion to give
every user-intended setting a dialog; until now they lived only in
`~/.bosun/config.json`.

## Ubiquitous language

- **Startup command** — one shell line the player sets; Bosun runs it
  at start to bring the vision helper up.
- **Settings** — the dialog over `~/.bosun/config.json`. The file
  stays the source of truth and stays hand-editable.

## The startup command

1. It serves the helper, so it is tied to it: Bosun first asks the
   helper endpoint whether anyone answers. If so the command is NOT
   run (no second server by accident) and Bosun says so in a warning
   — once per session: the command was skipped, and that server is
   not Bosun's to stop on quit. With the helper switched off the
   command is not run either.
2. Otherwise Bosun runs the command — hidden, no console window, its
   output kept in `~/.bosun/startup.log` — and waits for the endpoint
   to answer, up to a set number of seconds (default 60). Then the
   ordinary helper probe runs, as it always did.
3. **Failure never stops Bosun.** If the command cannot be started,
   exits with an error before the endpoint answers, or the endpoint
   still does not answer when the wait is over, Bosun shows an error
   alert (what happened, the last lines of the command's output, the
   log path) and carries on: the window is already up and the helper
   probe runs regardless. A helper that answers anyway is used — the
   alert is the warning that it may not be the model the player meant;
   when none answers the helper line reads unreachable and OCR-only
   works. **Retry** tries again.
4. A command that returns cleanly at once (a launcher that hands off
   to a background service) is not a failure: Bosun keeps waiting for
   the endpoint.
5. **On quit Bosun stops what it started** — everything the command
   spawned that is still running, including what outlives the command
   itself (`ollama run <model>` launches the Ollama app and exits; the
   app and its server are stopped too — owner's report 2026-12-06).
   The same happens if Bosun dies. A server that was already up before
   Bosun is never touched.
6. Retry (the existing button) runs the same path: nothing is started
   twice while the first process is still alive.

The command runs with the player's own rights, exactly as if typed in
a terminal; it comes only from the player's own config file. It has
nothing to do with the game process (EULA posture unchanged).

## The settings dialog

Opened from the main window ("Settings…") and the tray menu. Groups:

- **Startup** — the command; seconds to wait for the helper.
- **Vision helper** — enabled; endpoint URL; model name; timeout.
  The model is external, but the endpoint has to be told which of its
  models to use and the probe checks it is served — so the field is
  the *name the endpoint lists it under*, nothing Bosun manages.
- **Hotkeys & box scan** — refinery hotkey; box-scan chord; scan mode
  (snap / dwell / hold); snapshot key; page key. The dwell fine-tuning
  numbers stay file-only.
- **Captures** — how many to keep; extended evidence.

Rules:

- **Save writes the file and offers "Restart Bosun now".** Settings
  are read once at start; nothing is re-wired live. Declining leaves
  the running session as it was.
- Only what the dialog shows is written; everything else in the file
  (providers and their sealed keys, server URL, fine-tuning) is kept
  as it is. A value equal to the default is removed from the file
  rather than pinned, so later default changes still reach the player.
- A setting an environment variable overrides (`BOSUN_HELPER*`,
  `BOSUN_EVIDENCE`) is shown greyed with the reason.
- A hotkey or key name Bosun cannot use is refused in the dialog, in
  words, before anything is written.
- A restart stops the started model with the old instance and the new
  instance starts it again.

## Out of scope

- Applying settings live; a second command (on quit, per capture).
- Cloud providers and API keys, the extractor choice, the server URL.
- Managing, downloading or choosing models.
