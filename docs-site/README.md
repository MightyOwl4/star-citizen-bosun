# Bosun's documentation site

The pages behind docs.sc-bosun.space, written for players. Built with
[Astro Starlight](https://starlight.astro.build/); every page is a
Markdown file under `src/content/docs/`.

**State, 2026-12-23: the first edition.** Every page has real text,
written from the code as of web 1.0.1 and desktop 1.0.0, most screens
have a current picture, and the site builds. Still owed: pages for
what 1.0.1 added (donations, set sales, amending a transit), and a
few retakes of pictures that newer changes have overtaken.

## Two layers

- **Guides** (`guides/`) — one page per job a player does: scan a
  refinery screen, craft an item, share stock with a lens. They are
  short. A guide names an option and links to it; it does not explain
  it in place.
- **Reference** (`reference/`) — one page per screen, option and
  switch, and one per word Bosun uses in a special sense. This is
  what the guides link to, and what the help buttons in the app open.

Beside them: `privacy/` (what Bosun reads, what leaves your machine,
your data) and `help/`.

A screen or an option that changes takes its reference page with it,
in the same change.

## Running it

From the repository root, with the rest of the local stack:

    docker compose up docs proxy

then https://docs.bosun.localhost (certificates: `certs/generate.sh`,
once per clone). A build, to check that every page and link holds:

    docker compose run --rm --no-deps docs sh -c "npm install && npm run build"

The site calls no outside service: the search index is built with the
site and runs in the browser, and the fonts are served from the site
itself. The build tool's own usage reporting is switched off in the
compose file (`ASTRO_TELEMETRY_DISABLED`).

## Licence

The text and images are under CC BY-SA 4.0, as the repository's
`NOTICE` says for all documentation.
