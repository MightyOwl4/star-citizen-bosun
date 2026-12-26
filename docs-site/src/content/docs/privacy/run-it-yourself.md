---
title: "Run Bosun yourself"
description: "Your own copy, for you or your friends."
sidebar:
  order: 5
---

Whoever controls a system has full access to its data. On sc-bosun.space that is the operator, and [the commitment](/privacy/the-commitment/) says what the operator does and does not do with that access. The only way around it is to run Bosun yourself: locally, or as your own deployed copy, alone or with a group. Both are possible, because the code is open.

:::caution[Written from the project's own daily use]
Every command here is one the project itself runs. The whole path, from an empty Supabase project to a working copy, has not yet been walked by someone outside it. If a step fails for you, say so on the [Discord](https://discord.gg/T8fceZxsze) and the guide gets fixed.
:::

It takes about an hour, most of it waiting for the game data to load. You need to be comfortable with a terminal.

## What you need

- The code, from the [Bosun repository](https://github.com/MightyOwl4/star-citizen-bosun). It is free software under the GNU Affero General Public License, version 3 or later.
- Docker, with Docker Compose. Nothing else is installed on your machine. On Windows, run the commands in Git Bash.
- A [Supabase](https://supabase.com) project of your own. It holds the database and the sign-in; the free tier is enough.
- A Discord or a Google developer application, for signing in. Bosun has no passwords of its own.

## 1. Get the code

```sh
git clone https://github.com/MightyOwl4/star-citizen-bosun.git
cd star-citizen-bosun
git checkout main
```

`main` is what is released. `dev` is work in progress.

## 2. Create the database

1. Create a project in Supabase. Keep the database password it shows you.
2. In the project, open **Connect** and copy the **Session pooler** connection string. Put your password into it.
3. Build the schema from the repository's migrations:

```sh
cd tools/data-sync
export DATABASE_URL='postgresql://…your connection string…'
docker compose run --rm --no-deps -e DATABASE_URL tools npm run migrate
```

It ends with "up to date" and the names of the last migrations. Run the same command again after every `git pull`: it applies only what is new.

## 3. Load the game data

Materials, blueprints, ships and places come from public sources (the Star Citizen Wiki's API and a public mirror of scmdb's crafting data). In the same terminal:

```sh
docker compose run --rm --no-deps -e DATABASE_URL tools npm run sync -- --channel LIVE
```

This takes around a quarter of an hour. Run it again after a game patch; if nothing changed it says so and stops.

Market prices come from UEX and need a UEX API token of your own (`UEX_API_TOKEN`, with `npm run sync:prices` and `npm run sync:market`). Without them Bosun works; the Trade screen's price estimates stay empty.

## 4. Set up sign-in

In your Supabase project, under **Authentication**:

1. **Sign In / Providers:** turn on Discord, Google, or both, with the client id and secret of your own developer application. Supabase shows the callback address to enter on the provider's side.
2. **URL Configuration:** set the site URL to `https://bosun.localhost`, and add `https://bosun.localhost/**` to the redirect URLs. For the desktop app, also add `http://localhost:8734/callback*`.

## 5. Start the site

Back at the repository root:

```sh
cp web/.env.example web/.env
```

Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from your project's **Connect** page (the project URL and the public "anon" key). Leave `VITE_SENTRY_DSN` empty: no error reports are sent anywhere.

```sh
certs/generate.sh
docker compose up
```

`certs/generate.sh` is run once; it makes a self-signed certificate. The site is at `https://bosun.localhost`, and this documentation at `https://docs.bosun.localhost`. Your browser will warn about the certificate the first time; it is your own.

The setup answers to your own machine only. Serving a group means hosting the built site somewhere (`npm run build` in `web/` gives plain static files) and using that address in step 4 in place of `bosun.localhost`.

## 6. The desktop app, optional

The published Windows build talks to sc-bosun.space. To point it at your copy, create `.bosun\config.json` in your Windows user folder before you sign in:

```json
{
  "supabase_url": "https://your-project.supabase.co",
  "supabase_key": "your public anon key"
}
```

The app refuses an address that is not `https`. Sign out and in again if you were signed in before: a sign-in from one server is never sent to another.

## What is not covered

- **Stock on UEX and the UEX monitor** need the `uex` function under `supabase/functions/` deployed to your project with its own secrets. This guide does not walk through it yet.
- **The catalogue server for AI assistants** (`mcp/`) is a separate deployment; its README has the steps.
- **Backups and updates are yours.** Supabase's free tier keeps none you can restore from by yourself; `docs/backup-runbook.md` in the repository shows what the project does.

## What changes when you run your own copy

- Your data is in your own database, and nobody else's.
- The commitment binds sc-bosun.space and the builds published from the Bosun repository. Someone who runs their own copy makes their own promises, and should say whether they keep these. If you run a copy for a group, that someone is you.
- Your data on sc-bosun.space does not move to your copy by itself. You can take it with you as a file; see [Your data](/privacy/your-data/).

Questions go to the [Discord](https://discord.gg/T8fceZxsze).
