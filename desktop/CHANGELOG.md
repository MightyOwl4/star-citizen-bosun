# Bosun desktop — release notes

<!--
RELEASE CEREMONY: add the new version's section HERE, on dev, BEFORE
tagging. The release workflow reads the section whose heading starts
with the tag ("## 0.4.1") and puts it in the public release notes and
the Discord announcement. Newest first.

Format: "## <version> — <optional title>", then plain "- " bullets
(a "### heading" may group them). Written for players: what changed
for them, not how.
-->

## 0.4.1

- Refinery scans: a work order whose "YIELD" label was cut off at the panel's edge no longer grows phantom rows (the total and the keypad read as extra materials, often as Ice). The total now reads on far more panels.
- Refinery scans: a row whose numbers add up to less than its yield is flagged as a misread. The kiosk rounds up, never down, so a sum that matches or is one above is accepted.
- The notice that the startup command was skipped because the helper was already answering has a "Don't show this again" box. Real failures are always shown.
- Remembered dialogs (confirm, box scan, box review) no longer creep down the screen by a title bar's height each time they open.
- Housekeeping: dependencies brought up to date, with the security fixes among them.

## 0.4.0

- A settings dialog, opened from the main window or the tray menu.
- A startup command: Bosun can start the vision helper's model itself, and on quit it stops what it started.
- Box review: picking another location fetches that place's ledger, so "Before" and deletions follow the place you chose.
- Box scan: a torn read keeps the picture of what the finder saw, so a bad read can be reported with evidence.
