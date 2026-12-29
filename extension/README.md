# The Bosun extension

A small, optional browser extension for [SC Bosun](https://sc-bosun.space)
(spec 074). It hands a ship's loadout from Bosun's ship page to another
site the player has turned on, in the player's own browser. First and
so far only integration: **Load in SPViewer**.

Players: the documentation is at
<https://docs.sc-bosun.space/reference/extension/>.

## What it does, all of it

- **On Bosun's site, always:** writes one attribute on the page saying
  it is installed, its version and which integrations are on, and
  passes a hand-over the page gives it to its own background script.
- **On spviewer.eu, only while the integration is on, and only in a
  tab it opened for a hand-over:** reads the open ship's ports from the
  page, writes one saved loadout into SPViewer's storage in this
  browser (or updates the one it wrote for that ship before), reloads
  the page once and presses Load on that entry.
- **It sends nothing to anyone.** There is no network request in the
  code, and a test fails the build if one appears
  (`tests/build.test.ts`).

`COMMITMENT.md` at the repository root is the promise this is held to.

## Layout

| Path | What |
|---|---|
| `src/protocol.ts` | the mark and the hand-over: what the page and the extension say to each other |
| `src/bosun.content.ts` | on Bosun's site |
| `src/background.ts` | the switches, the tab, the hand-over held for it |
| `src/options/` | the extension's own page |
| `src/integrations/index.ts` | the list of integrations |
| `src/integrations/spviewer/` | `entry.ts` (pure: builds and merges the saved loadout), `page.ts` (in the page's world), `content.ts` |

A new integration is a folder under `src/integrations/` and an entry in
`index.ts`: its own switch, off by default, its site asked of the
browser only when the player turns it on.

## Commands (in this directory; everything runs in Docker)

```sh
docker compose run --rm extension npm install
docker compose run --rm extension npm run typecheck
docker compose run --rm extension npm run test:run
docker compose run --rm extension npm run build       # dist/, as released: sc-bosun.space only
docker compose run --rm extension npm run build:dev   # dist/, also on https://bosun.localhost
```

## Trying it

1. `npm run build:dev`, then in Chrome: `chrome://extensions` →
   Developer mode → **Load unpacked** → this directory's `dist/`.
2. Click the extension's icon, turn **Load in SPViewer** on, accept the
   browser's question about spviewer.eu.
3. On the local stack (`https://bosun.localhost`) open a ship and press
   **Load in SPViewer**.

After a rebuild, press the reload arrow on the extension's card and
reload Bosun's page.

## Releasing

The zip is built by the web release's workflow and attached to that
web release with its checksum (`RELEASING.md`). The version in
`package.json` is bumped by hand in a commit that changes the
extension; the build copies it into the manifest.
