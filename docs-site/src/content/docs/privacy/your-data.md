---
title: "Your data: take it, delete it"
description: "Download everything as a file; delete a part or all of it."
sidebar:
  order: 2
---

What you enter or capture is yours. You can take all of it with you as a file, and delete a part or all of it yourself, at any time. Nobody has to be asked.

## Download your data

1. On the website, open **Settings → Account**.
2. In the row "Your data", press **Download my data**.

You get one JSON file, named like `bosun-my-data-2026-12-20.json`, with everything Bosun keeps under your account. It is made in your browser and sent nowhere.

It leaves out three keys (your UEX key, the fingerprint of an AI connection, the SCMDB link's token) and what belongs to an organisation as a whole.

## Delete your logbook

The logbook is kept in two places, and each is deleted where it lives.

- **In your account:** on the website, **Settings → Logbook → Delete logbook…**, then **Delete it**. This deletes the history and the current location and balance from your account.
- **On your computer:** in the desktop app's Settings, **Clear local logbook**. This deletes the copy kept on that machine, including events not yet sent.

Neither touches the other. The desktop app sends new events unless you turn the logbook off there. The steps are in [Delete your logbook](/guides/logbook/delete-your-logbook/).

Your account keeps 90 days of logbook history and deletes older events daily.

## Other things you can take back

- A share link ends when you delete it.
- An AI connection stops the moment you revoke it, under [Settings → Connections](/reference/web/settings/connections/).
- "Forget" on the [UEX page](/reference/web/settings/integrations-uex/) removes your UEX key.
- Detaching your lens, or leaving an organisation, takes your stock out of its pool.
- The desktop app's Settings has **Delete captures…** for the screenshots it kept. See [Delete captures](/reference/desktop/settings/delete-captures/).

## Delete your account

1. On the website, open **Settings → Account**.
2. Under "Danger zone", press **Delete account…**.
3. Type your [handle](/reference/concepts/handle/) to confirm, then press **Delete forever**.

The account and everything under it are gone from the service at once: holdings, orders, presets, ships, trades, the logbook, lenses, share links, connections, and your place in any organisation. There is no undo. Download your data first if you want a copy.

Deleting your account does not delete what the desktop app keeps on your computer. Clear that in the app.

## Backups

Backups are kept for 45 days and then destroyed.

Every deletion is also written to a log, by account number only, which is copied out of the database every hour and kept apart from the backups. If a backup ever has to be restored, the deletions in that log are carried out again before the service comes back. A deleted account does not return with a restore.

This is promised in [Bosun's commitment](https://github.com/MightyOwl4/star-citizen-bosun/blob/main/COMMITMENT.md), section 3.6. That the backups are destroyed after 45 days is one of the things no test can hold; the commitment says so itself.
