# Bosun 0.12.0 — A second pair of eyes

*2026-11-10* · desktop companion **0.2.0**

## AI vision helper (desktop, experimental, optional)

- Run a small vision-language model on your own GPU (ollama,
  `qwen3-vl:8b-instruct`) and the companion reads every refinery
  capture twice: the built-in OCR and the model, each blind to the
  other's values, merged cell by cell. Where both agree the amber
  clears; where they disagree you see both readings and swap with a
  right-click or Ctrl+Space; a row only OCR produced that matches no
  material is dropped as panel furniture (the `// RESULTS` strip will
  not come back as a commodity); a row only the model saw comes in
  amber for you to accept. Every cell says who read it — hover it.
  Nothing skips the confirm dialog. No model is bundled: without one
  the app behaves exactly as before, and says so in its window.
- **It reads panel by panel.** One request per work order, cropped from
  where OCR found it, at native resolution: a whole-screen read of a
  three-order ultrawide dropped a row every time, crops read 4/4.
- **Fused cells get two more ways out.** A model row whose digits
  start with the fused string splits it; a fused row the model missed
  gets a zoomed re-read of the strip, filled in flagged.
- **The hum tells you.** With the helper engaged the capture hum
  carries a slow sonar sweep; the plain hum means OCR alone, so a
  forgotten model is audible before the dialog is up. The hum loops
  until the ping, and the read runs off the window thread — no more
  silent seconds with a frozen window; the status line says what is
  being read.
- **Captures are kept.** Every capture is retained losslessly
  (`~/.bosun/captures/`, last 200) with what each reader saw and what
  you confirmed — your evidence when a read goes wrong, and the corpus
  a replay command grades the readers against, per failure class.
- Setup, the VRAM table and the honest limits live on the
  **Capture** page under *AI Vision helper*. The endpoint is addressed
  as `127.0.0.1`: on Windows `localhost` cost two seconds per
  connection, and the helper opens several.

## Confirm dialog

- **Two numbers to confirm, not four.** The dialog shows quality and
  yield; to do and done are still read, checked (to do + done =
  yield) and sent, but any doubt about them colours the *yield*
  instead of two more cells. Hover a yield for the arithmetic.
- A rule in the theme's accent marks where each order starts, so three
  orders no longer blur into one list; the legend wears the cells' own
  colours.
- The dialog remembers the size and position you leave it in.
- The station name stops at the banner gap, so the in-game
  `r_displayinfo` overlay no longer rides into the scan log.

## Web

- The Capture page gains the **AI Vision helper** section: what it is,
  a VRAM table by card memory (32 GB measured, the rest marked
  estimate until players report), the five setup steps, and the CPU
  path for cards the game already fills.
