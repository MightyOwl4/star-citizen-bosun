# 074 — The browser extension, and "Load in SPViewer": plan

Status: **signed off** (2026-12-29). Reads with `spec.md`. The one
decision left to the owner is answered at the end.

## The shape in one paragraph

A new package, `extension/`, builds a Manifest V3 extension for
Chromium browsers. It has three parts: a script that is always on for
Bosun's own site and tells the page the extension is there; a
settings page with one switch per integration; and the SPViewer
integration, which runs on spviewer.eu only after the player has
turned it on and the browser has granted that site. Bosun's ship page
builds the hand-over from what it already shows, checks it, and gives
it to the extension through the page. The extension opens SPViewer on
the hull, reads from the open page how SPViewer numbers that hull's
ports, writes (or merges into) one saved loadout in SPViewer's own
browser storage, and has it loaded. No migration, no change to the
data sync, nothing new on any server.

## Found while planning (2026-12-29, SPViewer's public script and one open tab)

1. **A saved entry is not opened by itself.** SPViewer loads a saved
   loadout in exactly two cases: a share link (a record on its
   server, which Bosun does not create), or the player pressing Load
   in the loadout manager. In the proof of 2026-12-29 that button was
   pressed by hand. So "opens with the loadout in place" needs either
   the extension pressing it or the player. The owner chose the
   extension (below).
2. **Port numbering is SPViewer's own.** A port's key in an entry is
   `<number>-<port name>`, the number being the port's place in
   SPViewer's own list for that category (pilot weapons, manned
   turrets, coolers, ...). Those lists come ready-made from
   SPViewer's data; Bosun cannot work the numbers out for sure.
3. **The open page says them.** Each port on the page is a component
   whose properties name it: its kind (parent, child, sub-child), its
   numbers, its parent's name, its own name and its category. Read on
   the Cutlass Black: 96 ports, among them
   `0-hardpoint_cooler_right`, `1-hardpoint_cooler_left`, the turret
   guns under `0-hardpoint_turret` + `hardpoint_weapon_right` +
   `hardpoint_class_2`. So the extension reads the numbering from the
   page it has just opened. Exact for every hull, nothing asked of
   any server.
4. **SPViewer's data server is not ours to call.** It is
   token-guarded and answers only its own site. The extension makes
   no request to it. (Ruled out, not a fallback.)
5. **A category named in an entry replaces that whole category.** On
   load SPViewer empties the category and fills it from the entry: in
   the proof, naming only the quantum drive left the jump drive
   empty. So for every category the extension writes, it writes every
   port of it. Ports Bosun did not hand over are filled from the
   entry that is already there, or else from what the open page has
   on them (the stock fit).
6. **Categories the entry does not name stay as they are.** Missiles
   and paints are simply not in a first entry.
7. **Bosun has every name it needs.** Hull class name
   (`vehicles.class_name`), item class (`items.class`), port names
   with their parents (`vehicle_ports`), blueprint slot names. The
   ship page and the shared ship page already hold the same view of a
   loadout (`loadoutView`) and the slot qualities per part. The data
   sync is not touched.

## The extension (`extension/`, new)

TypeScript, bundled with esbuild into plain scripts; one runtime
dependency, `lz-string` (MIT), because SPViewer stores a loadout
compressed with it. Built and tested in Docker like every other
package (`extension/docker-compose.yml`, the `mcp/` pattern).
AGPL-3.0-or-later as the rest.

### Manifest

- `manifest_version: 3`, name **Bosun extension**, its own version.
- `permissions`: `storage`, `scripting`.
- `host_permissions`: Bosun's site only. A development build adds
  `https://bosun.localhost/*`; the released zip does not carry it.
- `optional_host_permissions`: `https://www.spviewer.eu/*`. Asked for
  by the browser when the player turns the integration on, given back
  when it is turned off.
- No `externally_connectable`, no remote code, no network request
  anywhere in the code. A test reads the built files and fails on
  `fetch(`, `XMLHttpRequest` and `WebSocket`.

### Parts

| File | Runs | Does |
|---|---|---|
| `bosun.content.ts` | on Bosun's site, always | writes the mark on the page; passes a hand-over on to the background; answers the page |
| `background.ts` | service worker | keeps the switches; opens the SPViewer tab; holds the hand-over for that tab until it is picked up |
| `options/` | the extension's own page | the list of integrations with switches, one sentence each, the version, the docs link |
| `integrations/spviewer/content.ts` | on spviewer.eu, integration on | reads and writes SPViewer's saved loadouts; keeps the note; shows the one-line message |
| `integrations/spviewer/page.ts` | same page, the page's own world | reads the port numbering from the page; opens the loadout manager and presses Load on the extension's entry |
| `integrations/spviewer/entry.ts` | pure | builds and merges an entry; names and numbers it |
| `integrations/index.ts` | pure | the list of integrations: id, name, site, sentence, protocol number |

An integration is one folder and one line in the list. Erkul, if it
ever comes, is a second folder and a second switch.

### How Bosun's page and the extension talk

- **The mark.** `bosun.content.ts` sets one attribute on the page's
  root element at load and whenever a switch changes:
  `data-bosun-extension='{"version":"1.0.0","integrations":{"spviewer":{"on":true,"protocol":1}}}'`.
  That is all Bosun's page ever reads from the extension.
- **The hand-over.** The page posts a message to its own window:
  `{ bosun: 'handover', integration: 'spviewer', protocol: 1, id, payload }`.
  The content script takes it only from the page's own window and
  origin, checks its shape again, and passes it to the background.
  It answers with the same `id`: `accepted`, or `refused` with a
  reason (`off`, `too-old`, `malformed`).
- **Too old.** The page knows the lowest protocol number it can talk
  to; the mark says which the extension speaks. Lower means the
  "newer version" popup. The number moves only when the hand-over
  changes shape.
- No extension id is needed anywhere, so a sideloaded copy in any
  folder works.

### The hand-over (protocol 1)

```ts
interface Handover {
  ship: { id: string; name: string; hullClass: string; hullName: string };
  ports: HandoverPort[];
}
interface HandoverPort {
  /** port names from the hull down: ['hardpoint_turret', 'hardpoint_weapon_right', 'hardpoint_class_2'] */
  path: string[];
  /** null = left empty on purpose */
  itemClass: string | null;
  /** the hull's own part, unchanged: a port only Bosun knows is then
   * passed over without a word */
  stock: boolean;
  /** only for a crafted part: slot name → quality 0–1000 */
  craft?: Record<string, number>;
}
```

`ship.name` is the player's name for the ship, or the model's name
when there is none; `ship.hullName` is the model's name, for the
entry's own "which ship" field.

### In the SPViewer tab

1. The background opens
   `https://www.spviewer.eu/performance?ship=<hull class, lower case>`
   in a new tab and keeps the hand-over for that tab (session
   storage: gone when the browser closes, never written to disk
   storage).
2. `page.ts` waits for the ports to be on the page (up to 15 s) and
   reads the numbering and what sits on each port.
3. `content.ts` looks the ship up in the note
   (`chrome.storage.local`: ship id → entry number, entry name). The
   entry is the one to update only if it is still there and still has
   that name.
4. `entry.ts` builds the entry:
   - matches each handed-over port to a page port by its path;
   - for every category that has at least one match, writes all of
     its ports: Bosun's where handed over, otherwise the existing
     entry's, otherwise the page's;
   - a crafted part gets its slot qualities; an uncrafted one gets
     the class name only;
   - an existing entry's other categories are kept as they are; an
     entry that cannot be read is replaced whole;
   - a handed-over port the page does not have, and a class name
     SPViewer does not know (told from its own item list on the
     page), are collected for the message;
   - the name: **Bosun — \<ship name\>**, with ` - 2`, ` - 3`, ...
     when any saved loadout of this hull already has it (the
     player's own included: SPViewer tells entries apart by name).
5. The entry is written to `SCSPVDatabase` → `vehiclesLoadout` in the
   fields SPViewer's own Save writes (the summary figures as "N/A",
   which SPViewer shows as such until the player saves it again).
6. The page is reloaded once. SPViewer's list of saved loadouts is
   filled by its own storage library, which does not see a write made
   beside it; after a reload the entry is in the list (found while
   building, 2026-12-29).
7. `page.ts` opens the loadout manager and presses Load on the entry
   just written, found by its name. If either button is not found
   within 5 s, nothing more is pressed. One line at the top of the
   page says what happened: loaded, or "saved as Bosun — M80, open
   the loadout manager and load it", and what could not be carried
   over, by name.

**Failing plainly.** Before anything is written the integration
checks that SPViewer is the SPViewer it knows: the database and store
exist with the fields it writes, and the page's ports could be read.
If not, nothing is written and the line says the integration needs a
newer extension. Never a half-written entry.

## Web (`web/`)

- `lib/extension.ts` — reads the mark (and watches it change), posts
  a hand-over and waits for the answer (2 s; no answer is "no
  extension").
- `lib/handover.ts` — pure. From the `loadoutView` rows, the part
  mixes and the catalogue it builds the hand-over and the list of
  what was held back. The check the spec asks for lives here: the
  component exists and has a class name, fits its port by type and
  size, every slot named is one of its blueprint's, every quality is
  0 to 1000. A part that fails is handed over as the port's stock
  part and named.
- `components/LoadInSpviewer/` — the button and its popup, with the
  four states of the spec: no extension, integration off, extension
  too old, held-back parts (said before SPViewer opens, with
  Continue). Used by `ShipPage` and `SharedShipPage` alike; the
  shared page's ship id is the share's own.
- `useVehicles` also selects `class_name`. A hull without one shows
  the button disabled with the reason.
- The link to the zip:
  `…/releases/download/web-<this site's version>/bosun-extension.zip`.
  The site knows its own version (`__APP_VERSION__`), and every web
  release carries the zip under the same file name, so the link is
  always right. On a development build it goes to the docs page.
- `PrivacyPage` gains the paragraph; `changelog.ts` names the
  extension in the release that first carries it.
- Tests: `handover.test.ts` (crafted, loose, shop q500, stock, empty,
  nested, each way of failing the check), `extension.test.ts` (the
  mark's states).

## Releasing (`.github/workflows`, `RELEASING.md`)

`release-web.yml` gains two jobs, on the pattern of the desktop
release (the job that runs npm holds nothing; the job that may write
installs nothing):

- `extension-build` — after the tag checks: install, test, build,
  zip as `bosun-extension.zip`, write `bosun-extension.zip.sha256`,
  hand both on as a workflow artifact. `contents: read`, no secret,
  no environment.
- `extension-attach` — needs `extension-build` and `migrate`: checks
  the checksum again and attaches both files to the release with
  `gh release upload`. `contents: write`, nothing installed. It has
  no reviewer of its own; it runs only once the owner has approved
  `migrate`.

`test.yml` gains an `extension` job (typecheck, tests, build).
`RELEASING.md` step 8 gains the two files to look for on a web
release. The extension's version is bumped by hand in
`extension/package.json` in a commit that changes the extension; the
build copies it into the manifest.

## Docs and the rest

- `docs-site`: a reference page **The Bosun extension** (what it is,
  installing it in four steps with the checksum, the settings page,
  what the SPViewer integration reads and writes, updating by
  loading a newer zip, removing it); the fleet guide and the ship
  screen's reference page gain **Load in SPViewer**.
- `CLAUDE.md`, `ARCHITECTURE.md`, `README.md`: the new package, in
  one paragraph each.
- `COMMITMENT.md` is not changed.

## Order of work

1. `extension/` skeleton: build, tests, Docker, CI job.
2. The mark and the settings page; `lib/extension.ts` and the button
   with its "no extension / off / too old" states.
3. `lib/handover.ts` with its tests; the button on both pages.
4. `entry.ts` with its tests, against entries saved by SPViewer
   itself as fixtures (the M80 and a turreted hull).
5. The SPViewer tab: reading the page, writing, the note, the
   message. Tried by hand on a small hull, a turreted one, a miner
   with modules and a ship with a jump drive.
6. The release jobs, tried with the workflow's manual run before any
   tag.
7. Docs page, Privacy paragraph, release notes.

## What stays uncertain

- **SPViewer changes without notice.** The storage format and the
  page's port components are theirs. Both are checked before writing
  and the integration stops plainly; the owner's note to the author
  after release is how this may get a firmer footing.
- **Hulls Bosun and SPViewer cut differently** (a module-swapping
  hull, a ship with turrets one side lists as fixed). Paths that do
  not match are named and left to SPViewer; how often that happens is
  seen in step 5.
- **Other Chromium browsers** (Edge, Brave, Opera) should load the
  same folder; only Chrome is tried before the first release.

## The owner's decision (answered 2026-12-29)

**Who presses Load in SPViewer: the extension.** It opens the loadout
manager and presses Load on its own entry, so one click in Bosun ends
with the ship fitted. When it cannot find the buttons it says which
entry to load and the player presses. The spec says so in "What and
why" and in "How it works".
