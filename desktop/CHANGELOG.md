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

## 1.1.0 — The box scan reads ahead

### Box scan
- With the vision helper on, it no longer waits for **Done**. It reads each shot about two seconds after its result shows in the collecting window, so most of the wait after Done is gone: on a scan of 53 boxes the review opened about 6 seconds after Done, with the helper having nothing left to read.
- The collecting window shows how far the helper is. A second sign on each line: `·` waiting, an eye while it is read, `+` read. A bar in the footer, "vision helper N%", shows the whole scan and steps back when you add shots.
- A shot that was read only in part is no longer red at once. It turns amber and goes to the front of the helper's queue; when the helper fills in the missing value the line stays amber, "read by the vision helper", and counts as a box. It turns red, with the buzz, only if the helper cannot complete it either. Retake a shot only when it is red.
- You hear the helper work: its hum, the one with the slow sonar sweep, runs while it reads and pauses for the shutter and the ping. No hum during a scan means the helper is not reading.
- If the helper stops answering in the middle of a scan, the window says "Vision helper not answering — OCR only" and the scan goes on with the built-in reading. Without a helper nothing changes.
- Turning the page also reads the tile counts of the page you left, so that is not left for Done either.
- After Done the collecting window stays, its buttons greyed, until the last reads are in; then the review opens.
- New option, tab **Scanning**, group **Box scan**: **Read ahead while collecting**, on by default. Switch it off if the game stutters while you collect; the helper then works only after Done, as before.

### Box review
- New button **Check again**: asks what your account holds at the place once more and compares the scan against it, keeping your edits, dropped boxes and ticks. For when you change your inventory after the scan was read, for example by collecting an order you had forgotten. You no longer have to scan again.
- Fixed: picking another location in the review failed instead of fetching that place's inventory.

### Settings
- The Settings window has four tabs instead of one long page. The options are the same; it opens on the tab you last used, and a value that cannot be saved brings its tab to the front.

Nothing changes in what Bosun reads, keeps or sends: the helper gets the same pictures of the tooltips as before, at the address you set, only sooner.

## 1.0.3

### Box scan
- Boxes in the kiosk's rightmost column read on the first try again. At some kiosks Bosun took the highlighted tile's frame for the tooltip and read a stack chip instead ("X1"), so those boxes needed four to six tries.
- Short numbers are no longer turned upside down: a quality of 681 could come back as 189.
- A tooltip cut short by the kiosk's scrollbar is read once more, wider, before it counts as a miss. A box of exactly 1 SCU whose "1" was read as a letter is understood.

### Settings
- New option, group **Reading**: **OCR priority** — low, normal or high. It decides whether a read or the game goes first while Bosun reads a screenshot, and only for that long. **normal** is the default and is how Bosun ran before. Choose **high** if you wait for a scan before doing anything else in the game and reads feel slow; the game can lose a few frames during a read. Choose **low** to spare the game. It changes the priority of Bosun's own program; the game is not touched.
- Tesseract, where installed, now starts at the same priority. It used to start below normal always.

## 1.0.2

### Box scan
- The small 1/8 SCU crate is read as a box. The kiosk states its capacity as "125.00mSCU"; Bosun took that for loose pieces and could not file it. It is the crate hand-gathered ore comes in, and the review now shows it as a 0.125 box with its fill.

### UEX monitor
- A sound plays with the notification: three short chirps. Windows holds a notification back while a game fills the screen (Do not disturb); the sound is heard anyway, and the notification waits in the notification centre for later. It follows the volume and **mute sounds** in Bosun's window. To have the notification without it, untick **Play a sound as well** in Settings. The sound is "Retro_UI_Click_42" by SignatureSoundsOrg on Freesound, given to the public domain.

## 1.0.1

### UEX monitor
- New option in Settings, group **UEX monitor**: **Notify me when a watch finds a listing**, off by default. With it on, Bosun reads what your watches on the website found once a minute and tells you with one Windows notification; a click opens the monitor on the site. You must be signed in.
- **Quiet period** (5 minutes unless you change it): finds that arrive soon after a notification are held and said together, so a busy watch does not send one a minute.
- Windows may hold a notification back while a game fills the screen (Do not disturb). The event overlay shows the monitor's last notice as well, and is not affected by that.

### Event overlay
- New option in Settings: show the event overlay from the start. Off by default; the tray menu still shows or hides it for the session.
- Times on the overlay are your computer's clock. They used to be UTC.

### Sign-in
- The window shows the handle you chose on the website, never the name your sign-in provider has for you. Without a chosen handle it says so.

### Refinery scan
- A remaining time that OCR read with a letter for a digit ("4lm 5ls" for 41m 51s) is understood, and when OCR's reading is no time at all the AI helper's reading is used. Such an order used to arrive with no time.

### What Bosun newly reads
- With the UEX monitor option on, the app reads your own watches and their finds from your Bosun account. To show your handle it reads your own profile line. Nothing new is sent.
- The log now notes how long each refinery read took, when the monitor read new finds and when it handed a notification to Windows. Numbers and plain words only; the log stays on your machine.

## 1.0.0 — Bosun 1.0

### 1.0
- Bosun is 1.0 and its code is open: this repository is the source of the file you download.
- An installer: `bosun-setup` installs for your Windows account only, without administrator rights, and adds a Start menu entry and an uninstaller. It touches neither the game nor your data in `%USERPROFILE%\.bosun`. The plain exe is still published beside it.
- Downloads now come from the Bosun repository's releases.

### Star Citizen 5.0
- The game's telemetry now asks for a passphrase. Paste it in Settings → Logbook; it is kept on this machine only. Bosun says when the game refuses it.
- The logbook reads your name from the lines 5.0 writes, so your place, moves and stays are followed again.
- Play on the test universe (PTU) is no longer recorded.

### Scanning
- Screens are captured only while the game is the window in front.
- The box-collecting window stays on top and never takes the keyboard, so the game keeps the focus and a scan is not cut short. A refused shot says why.
- A scan that fails because Windows has run out of memory says so in plain words.
- The vision helper's model server no longer keeps every scan it has read in memory.

### Settings and logbook
- Hints and notes are readable on a dark Windows theme.
- Logbook events too old to be sent to your account are counted apart from those waiting to be sent.
- An import of old sessions shows its progress in the main window.

## 0.5.4

- Logbook: Bosun now notes when you enter and leave the universe, so the website's Playtime counts the time you played, not the time the game sat at the menu. It widens one item on the list of what is sent, so Bosun asks for your agreement again; until you answer, the logbook reads nothing. "Import past sessions" reads the old logs once more to pick it up.
- Event overlay: it now shows only while you are in the universe and the game is in front. It used to attach to the splash and the short windowed boot.
- Event overlay: a scan sent to your account says "sent to Bosun" in green, a failed send is red. Reading and dismissing a scan stay blue ("local"), as nothing leaves the machine then.
- Box scan review: deleting inventory the scan did not see is now off until you tick it. Deleting later is easy; scanning again is not. The qualities in the list stay ticked, so one click still takes them all.
- Box scan review: a quality whose only box you remove from the scan now joins the "not in the scan" list, like a quality the kiosk never showed. Before, it was silently left alone.

## 0.5.3

- Logbook: Bosun now notes when the game was started and closed, so the website can show your playtime and count a late night as one day. It is a new item on the list of what is sent, so Bosun asks for your agreement again at start; until you answer, the logbook reads nothing.
- A game that crashed has no closing line in its log: the session is ended at the last line the log wrote.
- "Import past sessions" reads the old logs once more to pick up their start and end times. Nothing already imported is added twice.

## 0.5.2

- Box scan: a box standing on the elevator panel could make the scan take several hovered boxes for one, offering a single box and marking the rest of the place for deletion. Fixed.
- The exe carries the Bosun logo as its icon.
- Logbook: a commodity terminal listing kept only the first box size of each commodity; it now keeps them all.
- An event overlay for troubleshooting (tray menu → Event overlay): the last things Bosun captured and whether they were sent, shown in the bottom-right corner of the game's window, and only while the game is the window in front. Click-through, never takes focus; needs the game in windowed or borderless mode.
- Logbook: the "refinery order" event is renamed **ore sale**. The game writes that line when ore is sold at a refinery's ore terminal; a work order leaves no line. Events already kept are renamed.

## 0.5.1

- With the logbook on, the refinery scan and the box scan take their location from it: no more waiting on the station name or picking it. The dialog says "from the logbook", and tells you when the screen read another place.
- Logbook fix: coming back to a station you had left earlier in the session was missed, so the logbook (and the header on the web) could say you had left a place you were standing in. Repeated "left" entries for one departure are gone too.
- A place Bosun cannot name yet is learned from you: confirm one capture there, and the next one knows where it is.

## 0.5.0 — The logbook

- Logbook: with your agreement, Bosun reads the game's own log file and its local telemetry stream and keeps a logbook in your account — where you are, your aUEC balance, ships boarded and called, items and cargo moved, purchases, sales, commodity trades, refinery orders and aUEC transfers.
- It asks once at start, before reading anything. No answer is No. Two switches in Settings choose what is kept, and the logbook can be turned off there at any time.
- Never sent: anything about other players (two exceptions: the other side of an aUEC transfer, and the owner of a ship you board), the log itself, kiosk searches, your own handle.
- A shop purchase says whether it went to the local inventory or to something you wear; cargo sent up by freight elevator says how many stacks you put into a box just before.
- Past sessions can be imported from the logs the game keeps — a separate question, and a button in Settings.
- Settings shows whether the game's telemetry is enabled and can write the one Windows user setting that enables it, after asking.
- Your account keeps 90 days; this machine keeps the logbook until you clear it.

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
