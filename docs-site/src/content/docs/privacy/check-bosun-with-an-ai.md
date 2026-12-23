---
title: "Check Bosun without being a developer"
description: "Let an AI assistant of your choice read the code for you."
sidebar:
  order: 4
---

Bosun's code is public so that its promises can be checked. Reading code is not for everyone. An AI assistant can do the reading for you and report in plain words.

The project keeps a ready-made prompt for this: **[Check Bosun with an AI assistant](https://github.com/MightyOwl4/star-citizen-bosun/blob/main/docs/check-bosun-with-an-ai.md)**. It asks the assistant to check every promise in [the commitment](/privacy/the-commitment/), and first of all two questions that matter whatever the commitment says:

- Does the desktop app touch anything that has nothing to do with Star Citizen or Bosun?
- Does it send out anything you did not ask for and agree to?

## Know your version

The code changes from release to release. A check of today's code says little about an app you installed months ago.

- **Already installed:** hover Bosun's tray icon. It says `Bosun v…`. The file you downloaded carries the same number, `bosun-1.0.0.exe` for example.
- **Not installed yet:** you will be downloading the latest release. Its number is on the repository's [Releases](https://github.com/MightyOwl4/star-citizen-bosun/releases) page.

Versions before 1.0 cannot be checked this way. They were built before the code was public, and the repository holds no release for them. Move to 1.0 or later first.

## Give the assistant the code

1. Open an AI assistant that can read a public GitHub repository, or one you can hand a downloaded copy of the code. Use the one you already trust.
2. To download the code of one version, open Releases, pick that version, and take **Source code (zip)**.
3. Copy the prompt from the page linked above and paste it. Fill in the two places in angle brackets: the repository's address, `https://github.com/MightyOwl4/star-citizen-bosun` (or attach the copy you downloaded), and your version.

## Read the report

1. Read the report. Ask about anything that is unclear, and ask the assistant to show the file and the line for whatever surprises you.
2. **Match your file to the release.** The assistant reads the source; this step ties the program on your disk to it. In PowerShell, run `Get-FileHash` on the file you downloaded and compare the result with the SHA-256 published on that version's release page. They must be identical.

Run the check again after a release that changes what Bosun reads. The release notes say when that is.

If the assistant finds something, tell us on the [Discord](https://discord.gg/T8fceZxsze). If it looks like a security problem, report it privately, as the repository's [SECURITY.md](https://github.com/MightyOwl4/star-citizen-bosun/blob/main/SECURITY.md) describes.

## What this can and cannot show

- **It reads the source, not the program on your disk.** The Windows build is made from a tagged commit by a workflow in the repository, and each release publishes the file's SHA-256. The assistant checks that this is how builds are made. Matching your own file is the step above, and only you can do it.
- **It is about one version.** A clean report for 1.0.0 says nothing about 1.2.0, and the other way round. The website is a separate thing with its own releases; the bottom of every page shows which one is running.
- **It cannot see the running service.** What the code says the database allows can be checked. Whether the person who runs the service keeps their word cannot; the commitment says so itself, in its section on the operator.
- **An AI can be wrong, in both directions.** It can miss something, and it can raise an alarm over nothing. Ask it for the file and the line, ask a second assistant, and if you know a developer, ask them too.

It is a second opinion, not a proof.
