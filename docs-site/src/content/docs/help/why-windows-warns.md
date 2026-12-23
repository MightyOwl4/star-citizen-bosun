---
title: "Why Windows warns about the desktop app"
description: "What the warning means and how to check the file yourself."
sidebar:
  order: 3
---

The first time you run Bosun's installer or its exe, Windows shows "Windows protected your PC". This page says what that means and how to check the file yourself.

## What Windows is telling you

The warning comes from Microsoft Defender SmartScreen. It says the app is "unrecognized" and, after **More info**, that the publisher is unknown.

The reason is that Bosun's files are not signed yet. Windows has no signature to tell it who published the file, so it asks you before the first run. It is not a finding that something is wrong with the file, and it is not proof that the file is fine either. That is what the check below is for.

To go on:

1. Click **More info**.

   ![Windows protected your PC, with the More info link](../../../assets/screenshots/smartscreen-1.png)

2. Check that **App** names the file you downloaded, then click **Run anyway**.

   ![The same dialog after More info: the app's file name, Unknown publisher, and the Run anyway button](../../../assets/screenshots/smartscreen-2.png)

Windows asks once for each file.

## Check the file

Every release publishes the SHA-256 of both files: on the release page, and as a small `.sha256` file beside each download. A SHA-256 is a fingerprint of a file. If yours matches, you have exactly the file the release built.

1. Open PowerShell in the folder with the download.
2. Run, with your version number:

   ```
   Get-FileHash bosun-setup-1.0.0.exe
   ```

3. Compare the result with the SHA-256 on the release page. Upper or lower case does not matter; every character must match.

If it does not match, do not run the file. Download it again from [Bosun's releases](https://github.com/MightyOwl4/star-citizen-bosun/releases/latest), and if it still differs, tell us on the [Discord](https://discord.gg/T8fceZxsze).

## Check what the file does

A matching fingerprint says the file is the one Bosun published. It does not say what the program does. For that:

- The source is open, and both files are built from it by the repository's own release workflow, from the tagged commit.
- You do not need to be a developer to have it read: [Check Bosun without being a developer](/privacy/check-bosun-with-an-ai/) gives you a ready-made prompt for an AI of your choice. It is a second opinion, not a proof.
- [What Bosun promises](/privacy/the-commitment/) says what the app will never do.
