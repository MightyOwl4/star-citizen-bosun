# Security policy

Bosun is a one-person project, maintained by
[MightyOwl4](https://github.com/MightyOwl4). Reports are read by the
maintainer and handled in the open where that does not put users at
risk.

## Reporting a vulnerability

Report privately — **not** in a public issue, pull request, discussion
or Discord channel.

1. **GitHub, first choice.** On this repository open the **Security**
   tab and press **Report a vulnerability**. That starts a private
   advisory which only you and the maintainer can read, and the fix is
   worked out there.
   ([How private reporting works](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability).)
2. **Discord, if that is not possible** — you have no GitHub account,
   or the button is not there. Join the Bosun support server,
   https://discord.gg/T8fceZxsze, and send a **direct message to a
   moderator** (the member list marks them). Say it is a security
   report. Details go in the direct message, never in a channel.

There is no e-mail address for reports.

Please include: which part is affected (and the version or URL), the
steps to reproduce, the impact you see, and whether you believe other
people's data is exposed.

You should get an acknowledgement within a few days. Fixes ship as
ordinary releases; the advisory is published, and the change noted in
the changelog, once users are no longer at risk.

## Supported versions

Only the **latest release** of each part is supported. There are no
maintenance branches and no back-ports.

| Part | Supported |
|---|---|
| Web app | what https://sc-bosun.space is serving |
| Desktop app | the newest release — older builds receive no fixes, update instead |
| MCP server | the hosted server as deployed, and the newest `mcp/` source |
| Data sync | the newest release tag |

## Scope

In scope:

- **Web app** — https://sc-bosun.space and the backend it talks to:
  the database rules and functions (`supabase/`), sign-in, share
  links, organisations.
- **Desktop app** — the Windows companion (`desktop/`): capture and
  OCR, the local ledger, sign-in, the logbook.
- **MCP server** — the hosted Catalog server at
  `https://bosun-catalog-mcp.sc-bosun.workers.dev/mcp` and the code in
  `mcp/`, the signed-in tools and connection tokens included.
- **Data sync** — the pipeline in `tools/data-sync/`, and the release
  chain around it: the GitHub Actions workflows and the SQL migrations.

Out of scope: Star Citizen itself; the SC Wiki, UEX, scmdb and the
other third-party data sources Bosun reads; social engineering of the
maintainer or of Discord members; volumetric denial of service.

While testing, do not read, change or take data that is not yours —
make your own account and use that — and go easy on the hosted
services: they are free tiers shared with every player.

## No bounty

Bosun is free, unfunded and runs no ads or tracking. There is no bug
bounty; credit on the `/thanks` page is offered to reporters who want
it.
