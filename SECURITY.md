# Security policy

Bosun is a one-person project. Reports are read by the maintainer and
handled in the open where that does not put users at risk.

## Reporting a vulnerability

Report privately — **not** in a public issue, pull request, or Discord
channel:

1. Join the Bosun support server: https://discord.gg/T8fceZxsze
2. Send a **direct message to a moderator** (the server's member list
   marks them). Say it is a security report; include steps to
   reproduce, the impact you see, and whether you believe user data is
   exposed.

There is no e-mail address for reports. You should get an
acknowledgement within a few days; fixes ship as ordinary releases and
are noted in the changelog once users are no longer at risk.

## Scope

- the hosted app at **https://sc-bosun.space** (and its Supabase
  backend as reached through it)
- this repository: the web app, the desktop companion, the data-sync
  pipeline, the SQL migrations, and the GitHub Actions workflows

Out of scope: Star Citizen itself, the SC Wiki, UEX, scmdb and the
other third-party data sources Bosun reads; social engineering of the
maintainer or Discord members; volumetric denial of service.

Please do not access, modify, or exfiltrate data that is not yours while
testing — create your own account and use that.

## No bounty

Bosun is free, unfunded and runs no ads or tracking. There is no bug
bounty; credit on the `/thanks` page is offered to reporters who want it.

## Supported versions

Only the **latest release** of each app is supported: the web app is
whatever https://sc-bosun.space is serving, the desktop app is the
newest release at https://github.com/MightyOwl4/bosun-releases. Older
desktop builds receive no fixes — update instead.
