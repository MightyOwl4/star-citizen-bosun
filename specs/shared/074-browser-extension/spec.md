# 074 — The browser extension, and "Load in SPViewer"

Asked for by the owner on 2026-12-29. Status: **draft, all questions answered** (2026-12-29); ready for a plan.
Scope: shared — a new package (the extension), web (the ship page, a
docs page), the data sync only if a class name turns out to be missing.

## What and why

A player who has fitted a ship in Bosun, crafted parts and all, cannot
look at that ship in a performance calculator without building it a
second time by hand: pick the hull, pick every component again, open
the crafting panel of each one and move every slider. Neither SPViewer
nor Erkul can take a loadout from outside.

So Bosun hands it over. On a ship's page, **Load in SPViewer** opens
SPViewer on that hull with every component the player changed already
fitted, each crafted one at its exact craft level.

A website cannot put anything into another website. A browser
extension can, in the player's own browser and with the player's
leave. Bosun gets one, small and optional, built so that SPViewer is
its first use and not its only one.

Nothing here is automation of the game. On SPViewer the extension
does what the player would do by hand and no more: it writes one
saved loadout where SPViewer keeps the player's saved loadouts, in
the player's browser, then opens the loadout manager and presses Load
on that one entry. SPViewer opens it with its own code, as it opens
any loadout the player saved.

## Words

- **The extension** — the **Bosun extension**, by that name
  everywhere, so nobody takes it for the desktop app.
- **Integration** — one thing the extension does on one other
  website. Each has a name, a site, and its own switch. "Load in
  SPViewer" is the first.
- **Hand-over** — a ship's loadout as Bosun's page gives it to the
  extension: the hull, and per changed port the component and its
  craft level.
- **Craft level** — the quality of each blueprint slot of a crafted
  component (Shell 700, Coolant 850, Pump Impeller 600), as Bosun
  holds it for a crafted part. A part without slot qualities has no
  craft level: it is **uncrafted**, whatever single quality it shows.
- **Sideloaded** — installed from a folder the player downloaded, not
  from a browser's store.

## What a player sees

### Without the extension

- The ship page shows **Load in SPViewer** all the same. Pressing it
  opens a small popup that says what is needed in two lines and links
  to the docs page that walks through the installation. Nothing else
  changes anywhere.
- A shared ship page (a fleet share link, signed out or not) shows
  the button too, and behaves the same.

### Installing it

- The extension is a zip attached to the web release on the Bosun
  repository, with a checksum file beside it. The popup and the docs
  page link straight to the file and show the four steps: unzip, open
  the browser's extensions page, turn on developer mode, load the
  folder. The site's download button still goes to the desktop app.
- Once loaded it is on for Bosun's own site and for nothing else.

### The extension's own page

- A short list of integrations, each with a switch, **off** until the
  player turns it on, and one sentence under each saying what it does
  on its site.
- Turning one on makes the browser ask its own permission question
  for that site. Refusing leaves the switch off.
- The version, and a link to the docs page.

### On the ship page, with the extension

- **Load in SPViewer** with the integration on: SPViewer opens in a
  new tab, always a new one, on that hull with the loadout in place.
- With the integration off: the same popup, saying the SPViewer
  integration is off and how to turn it on.
- With an extension too old for what the page needs: the popup says
  so and links to the newer zip. (A sideloaded extension does not
  update itself; this is how the player learns of a new one.)
- Whatever could not be carried over is said before SPViewer opens,
  by name: a component SPViewer does not know, a port it does not
  have. The rest is still handed over.

### In SPViewer

- The ship opens with the player's components and craft levels. The
  loadout is also in SPViewer's loadout manager under the name
  **Bosun — \<the ship's name in Bosun\>**, where the player can
  rename it, keep it or delete it as any other.
- A ship with no name of its own goes by its model, as it does in
  Bosun. When a second ship of the same hull would get a name already
  taken by another of Bosun's entries (two unnamed M80s, or two ships
  the player named alike), the entry is numbered:
  **Bosun — M80**, **Bosun — M80 - 2**, and so on.
- Handing the same ship over again updates that ship's own entry; it
  does not pile up copies, it never lands on another ship's entry,
  and it keeps what the player changed in SPViewer on the ports Bosun
  does not deal with. An entry the player renamed is theirs: it is
  left alone and a new one is made.

## How it works (what, not how)

- **What is handed over.** The hull's class name; for **every** port
  Bosun's ship page shows on that hull, changed or not, the
  component's class name and, when the part is crafted, its craft
  level per slot. An empty port is handed over as empty. Naming every
  port means the two sites cannot disagree about what "stock" is.
  With it goes the ship's name and the ship's id in Bosun, a random
  id that tells ships apart and says nothing about the player.
  Nothing about the player goes along: no account, no handle.
- **Which entry is which ship's.** The name is a label, not how an
  entry is found. The extension keeps a note on the device, in its
  own storage: this ship's id in Bosun, the entry SPViewer saved for
  it, and the name it gave that entry. A second hand-over goes by the
  note. The entry is updated only if it is still there and still
  carries that name; otherwise a new one is made. The note is lost
  when the extension is removed or its storage cleared, and then the
  next hand-over makes a new, numbered entry: at worst a copy, never
  a wrong ship overwritten. Nothing of the note is written into
  SPViewer's own record.
- **What is not Bosun's is left to SPViewer.** Missiles, paints and
  anything else Bosun's ship page does not deal with are not handed
  over. So is a port only one side knows. SPViewer keeps its own fit
  there, and nothing is said about it.
- **Handing over again keeps the player's own changes.** If the
  ship's entry is already in SPViewer, the extension opens that entry
  and replaces only the ports Bosun hands over. What the player
  changed there on the other ports (different missiles, a paint)
  survives. An entry it cannot read is replaced whole.
- **Bosun answers for what it hands over.** Before the hand-over the
  page checks its own loadout against its own catalogue: every
  component exists in the current game data and fits its port by
  type and size, every slot named belongs to that component's
  blueprint, every quality is 0 to 1000. What fails is left at stock
  and named to the player; it is never handed over as it is.
- **Crafted or not.** Only a part with slot qualities is handed over
  as crafted, at exactly those. Everything else is handed over
  uncrafted: a part fitted "loose" with one quality, a shop-bought
  part at quality 500, the hull's own stock parts.
- **Nested ports.** A gun on a mount and a jump drive under a quantum
  drive are named with their parent, because that is how SPViewer
  finds them (swapping the drive alone leaves the jump drive empty).
- **The same names on both sides.** Checked on the M80, 2026-12-29:
  port names, item identifiers and blueprint slot names are the
  game's own and identical in Bosun and in SPViewer. SPViewer finds a
  component by its class name; Bosun holds that name for every item.
- **What SPViewer needs.** Tried on 2026-12-29 with a hand-written
  entry of two ports: SPViewer opened it, looked both components up
  in its own data and applied the craft level (a cooler at 700 / 850
  / 600 read 37.9 units against 34 stock, which is what Bosun's
  curves give). The entry needs class names and slot qualities only.
- **Bosun knows the extension is there** because the extension says
  so on Bosun's pages: that it is present, its version, and which
  integrations are on. Bosun reads nothing else from it.
- **It does not go through SPViewer's server.** SPViewer's share
  links are records in SPViewer's own database. Bosun creates none.
- **When SPViewer changes its format,** the integration stops working
  until the extension is updated. It must fail plainly: a line on
  the ship page, no half-written loadout.
- **It does what the player could do by hand** — pick the parts, set
  the sliders, press Save, press Load — and nothing the player could
  not.
- **What it does on SPViewer's page,** all of it: it reads from the
  open page how SPViewer numbers that hull's ports and what sits on
  them; it reads and writes the player's saved loadouts in the
  browser's storage for that site; it opens the loadout manager and
  presses Load on its own entry. If it cannot find those buttons it
  says which entry to load and leaves the pressing to the player.
- **The zip is released with a web release:** built by the web
  release's workflow and attached to that release, checksum beside
  it, under that release's notes. It has no tag and no release
  candidate of its own. Its own version number moves only when the
  extension changes.

## Commitment

- **§1 The game** — untouched. The extension runs in a web browser on
  two websites; it has nothing to do with the game or its files.
- **§2 Money** — none. Sideloading costs nothing; a store listing, if
  ever, is free to the player.
- **§3.1 No tracking** — the extension sends nothing to anyone: not
  to Bosun, not to SPViewer's server, not to a third party. It has no
  network access of its own beyond the two sites' pages.
- **§3.2 Yours alone, §3.4 To your account and nowhere else** — the
  hand-over leaves Bosun's page for the player's own browser storage
  on SPViewer's site and stays there. It carries a loadout, the
  ship's name and the ship's id in Bosun, and no identity of the
  player. The extension keeps one note per ship handed over (that id,
  the entry it made, the entry's name) in its own storage on the
  device; the note goes nowhere and is gone with the extension. This
  is the player moving their own data by their own click.
- **§3.3 Consent per kind** — extended in spirit to the extension:
  it is on for Bosun's own site, and for any other site only after
  the player has turned that integration on. Each integration says
  what it reads and what it writes on its site. A new integration is
  a new switch, off by default, and is named in that release's notes.
- **§3.5 Other players** — nothing.
- **§4 In the open** — the extension's source is in the Bosun
  repository under the same licence; the zip is built from it with
  the website; the docs page says what each integration does.
- The Privacy page gains a paragraph on the extension, and the first
  release that carries it names it in its notes.

## Out of scope

- Erkul. Same idea, not looked at; it would be a second integration.
- The other direction: reading a loadout out of SPViewer into Bosun.
- A browser-store listing, and Firefox (which removes an unsigned
  add-on at every restart). Chromium browsers by sideloading first.
- Handing over anything but a ship's loadout.

## Open questions

None. Answered on 2026-12-29 and folded in above: the name (Bosun
extension); every port of Bosun's ship page handed over; uncrafted
unless the part has slot qualities; the button always shown, with a
popup; always a new tab; shown on shared pages too; the zip attached
to the web release with its checksum; what is not Bosun's (missiles,
a port only one side knows) left to SPViewer without comment; a
second hand-over keeps the player's changes on the other ports; an
entry is found by the extension's own note and not by its name, and
ships that would share a name are numbered; the extension presses
Load in SPViewer itself, and leaves it to the player when it cannot.

Not part of this specification, by the owner's decision: writing to
SPViewer's author. The owner does that after the release, with the
working integration as the example and a request for an official way
in.
