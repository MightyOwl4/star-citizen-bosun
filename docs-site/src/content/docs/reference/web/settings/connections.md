---
title: "Connections"
description: "AI assistants allowed to read your ledger."
sidebar:
  order: 5
---

A connection lets an AI chat, such as Claude or anything else that speaks MCP, answer from your own Bosun: "what can I craft from my Iron 970", "what am I short of for the wishlist". Each connection is one named permission to read, and you can revoke it at any time.

## Where to find it

Account menu → **Settings** → **Connections**. There are no connections until you make one.

## What a connection can and cannot do

- **What it can read:** your Materials and Stash, wishlist, craft presets, which blueprints you marked as owned, fleet and loadouts, locker, and your craft, refinery, trade and transit history.
- **What it cannot do:** change anything. A connection is read-only. It is not your sign-in and cannot be used as one.
- **Where it goes:** whatever the chat reads is sent to the AI provider you connect, under their terms. Bosun sends nothing unless your chat asks.
- **Never included:** your e-mail, sign-in identities, UEX key, share links, organisations, or the names of players you traded with.

## Each part of the tab

### The list

One row per connection: its name, the day it was made and the day it was last used (or "never"). **Revoke…** asks once, then **Revoke** cuts it off; **Keep** backs out. A revoked connection stops working at once.

### New connection

Type a name (up to 60 characters, for example "Claude on my laptop") and press **New connection**. You can have ten connections; with ten in the list, revoke one to make another.

### The token

Bosun then shows the connection's token, once. Press **Copy** and store it where your AI client needs it. Bosun keeps only a fingerprint of the token and cannot show it again. If you lose it, revoke the connection and make a new one.

Under the token, the tab gives the setup for **Claude Code**, **Claude (web and desktop app)** and **Cursor and other clients**, with the server address and the token already filled in. **I have copied it** closes the box.

## Related guides

- [Ask your AI](/guides/more/ask-your-ai/)
- [Your data: take it, delete it](/privacy/your-data/)
