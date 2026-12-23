---
title: "Run Bosun yourself"
description: "Your own copy, for you or your friends."
sidebar:
  order: 5
---

Whoever controls a system has full access to its data. On sc-bosun.space that is the operator, and [the commitment](/privacy/the-commitment/) says what the operator does and does not do with that access. The only way around it is to run Bosun yourself: locally, or as your own deployed copy, alone or with a group. Both are possible, because the code is open.

:::caution[No step-by-step guide yet]
A step-by-step guide for running Bosun yourself is still to be written. This page says only what the repository's README says today. It needs some experience with Docker and with a hosted database.
:::

## What you need

- The code, from the [Bosun repository](https://github.com/MightyOwl4/star-citizen-bosun). It is free software under the GNU Affero General Public License, version 3 or later.
- Docker. Nothing else is installed on your machine.
- A Supabase project of your own for the database. The free tier is enough.

## Start it locally

A Docker Compose setup at the repository root serves the site at `https://bosun.localhost`:

1. Run `certs/generate.sh` once.
2. Run `docker compose up`.

## Your own database

The database is not part of the local setup. Your Supabase project's address and public key go into `web/.env`; the file `web/.env.example` shows which. The migrations under `supabase/` build the schema.

## What changes when you run your own copy

- Your data is in your own database, and nobody else's.
- The commitment binds sc-bosun.space and the builds published from the Bosun repository. Someone who runs their own copy makes their own promises, and should say whether they keep these. If you run a copy for a group, that someone is you.
- Your data on sc-bosun.space does not move to your copy by itself. You can take it with you as a file; see [Your data](/privacy/your-data/).

Questions go to the [Discord](https://discord.gg/T8fceZxsze).
