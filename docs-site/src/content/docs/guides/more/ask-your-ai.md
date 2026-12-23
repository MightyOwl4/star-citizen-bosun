---
title: "Ask your AI"
description: "Connect an AI assistant to the game data, and to your own ledger if you choose."
sidebar:
  order: 1
---

Bosun's Catalog — materials, crafting blueprints and costs, mining locations, player-market price estimates, ship ports and the components that fit them — is available to any AI chat that speaks MCP. If you choose, the same chat can also read your own ledger.

## Before you start

You need an AI chat that can add a remote MCP server: Claude, Claude Code, Cursor, VS Code with Copilot, ChatGPT's developer mode and others.

The Catalog alone needs no Bosun account and no sign-up, and nothing of yours is shared with it.

## 1. Connect the Catalog

The server's address is:

```
https://bosun-catalog-mcp.sc-bosun.workers.dev/mcp
```

**Claude (claude.ai, any plan):** Settings → Plugins → Connectors → Find and add more plugins → Add custom connector. Paste the address. Three ready-made prompts — craft-plan, mining-run and price-check — then appear in the **+** menu.

**Claude Code:**

```
claude mcp add --transport http bosun-catalog https://bosun-catalog-mcp.sc-bosun.workers.dev/mcp
```

**Other clients:** paste the address wherever the client takes a remote MCP server. No sign-in is needed.

## 2. Let it read your ledger

This step is optional. A connection is one named, read-only grant that you can revoke.

1. On the website, open Settings → **Connections**.
2. Type a name for it, for example "Claude on my laptop", and click **New connection**.
3. Copy the token now. Bosun keeps only a fingerprint of it and cannot show it again.
4. Follow the lines shown under the token for your client. In Claude, the sign-in method is **API key**: paste the token alone and leave "Send as" on **Authorization: Bearer**. If Bosun was already added without a key, remove that connector and add it again.

Before you do, read what a connection can and cannot read on [Connections](/reference/web/settings/connections/). In short:

- It can read your Materials and Stash, wishlist, craft presets, the blueprints you marked as owned, fleet and loadouts, locker, and your craft, refinery, trade and transit history.
- It cannot change anything. It is not your sign-in and cannot be used as one.
- Whatever the chat reads is sent to the AI provider you connected, under their terms. Bosun sends nothing unless your chat asks.
- To cut it off, click **Revoke…** next to the connection. It stops working at once.

You can have up to ten connections.

## 3. Good questions to ask

About the game:

- "What do I need to craft a 33%-or-better Helix II for the MOLE?"
- "Where do I mine high-quality Quantanium, and what does it sell for?"
- "What does a P8-AR dismantle into, and what quality comes back?"
- "Which coolers fit my Zeus, and what would a crafted one give me?"

With a connection to your ledger:

- "What can I craft from my Iron 970?"
- "What am I short of for the wishlist?"

Every answer states the game build it describes. Your ledger is your record in Bosun as you last updated it; it can lag behind the game. Some of the models behind the answers are community-verified approximations: trust, but verify in game.

## What next

- [Connections](/reference/web/settings/connections/) — the full list of what is read and what is never included.
- [What Bosun promises](/privacy/the-commitment/) — the section on AI.
