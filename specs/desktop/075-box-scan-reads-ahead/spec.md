# 075 — The box scan reads ahead, the review checks again, and Settings gets tabs

Asked for by the owner on 2026-12-30. Status: **built, on dev**
(2026-12-31; field-tested by the owner with the helper on); rides the
next desktop release.
Scope: desktop — the box scan's session, pipeline, collecting window
and review; the Settings window; the docs pages of all three.

## What and why

A box scan has two steps (042): **collecting**, where every shot is
read at once by OCR so the collecting window can say what it saw, and
the **final read** at Done, which ends in the review.

The final read does two long jobs, one after the other, on shots the
player finished with minutes ago:

1. It reads every shot by OCR a second time. The reads made while
   collecting are thrown away.
2. It then asks the vision helper about every box, one by one.

On a scan of thirty to sixty shots the player stands at the kiosk and
waits for both, and does nothing in the game meanwhile. The work could
have been done while they were still hovering tiles: the processor's
OCR and the graphics card's helper do not wait on each other, and
most shots are settled the moment the cursor leaves the tile.

So the scan **reads ahead**. Each shot is read once. The helper starts
on a shot as soon as Bosun is fairly sure the player has moved on from
it. Done waits only for what is still unread, often nothing.

Being wrong about "moved on" is cheap: the answer for a shot the
player retakes is dropped and the new shot is read.

It also takes a chore away. A shot whose tooltip read **torn** (a
value missing) shows today as a red miss, and the player feels bound
to retake it, although the final read would have asked the helper and
very likely got the value. With the helper reading ahead, the value
appears on the line while the player is still at the kiosk, in amber:
one reader's word, to be checked, by someone who looked at that box
seconds ago. A retake becomes a choice.

The Settings window has outgrown one page (it no longer fits a 1080p
screen without two columns, and this feature adds another option). It
is split into tabs in the same piece of work.

## Words

- **Shot** — one screenshot taken while collecting (as today).
- **Stop** — one rest of the cursor on a tile; a retry belongs to the
  same stop (as today).
- **Settled** — a stop Bosun takes the player to have moved on from.
- **Reading ahead** — the helper reading settled stops while the
  player is still collecting.
- **Final read** — what happens at Done (as today).

## What a player sees

### While collecting

- Shots are taken and read by OCR exactly as today, and each line says
  what was read, as today.
- A torn line is not shown as a red miss while the helper has yet to
  look at it: it is **amber**, and shows what was read, the missing
  value as waiting, and the helper's mark. Red is for a miss nobody
  can mend: no tooltip at all, or a torn line the helper could not
  complete. (Red is what sends the hand back to the tile, also when
  the helper would have saved the shot.)
- When the helper completes it, the missing value is filled in and
  shown in amber, the line says the vision helper read it, and the box
  counts as hovered in the progress. A retake of the tile still
  replaces it.
- Each line of a box gains a small mark for the helper: **waiting**,
  **being read** (an icon that says the vision helper is on it),
  **read**. A line the helper is not asked about (empty box, not a
  box, no tooltip) has no mark.
- The footer gains a thin bar with a percentage: how much of the
  helper's work for the shots taken so far is done. It moves back when
  shots are added and forward as they are read.
- If the helper stops answering, the footer says so once ("helper not
  answering — OCR only"), the marks go away and collecting carries on.
- With the helper off, or reading ahead switched off, the window looks
  as it does today.

### At Done

- The review opens as soon as the remaining helper reads are in. When
  everything was read ahead, that is at once.
- While something remains, the collecting window stays, its bar
  running to 100 %, with the same "reading…" sound as today.
- The review itself does not change, but for the button below.

### In the review: Check again

The review compares what was scanned with what Bosun's ledger holds
at that place, as the ledger stood when the review opened. Sometimes
the ledger was behind: an order was not yet collected in Bosun, a
purchase or a transfer not yet entered. The player sees it in the
review, as a wall of "new" boxes, and today can only dismiss the scan
and take it again, or push it and mend the ledger by hand. Both leave
a mess in the history.

- The review gets a button, **Check again**. The player puts the
  ledger right (on the website, or by collecting the order) and
  presses it.
- Bosun fetches the place's stock afresh and works out the comparison
  again: what is new, what changed, what is missing.
- The scan is not read again, and nothing the player corrected in the
  review is lost: edited values, the chosen place and rows left out
  stay as they are.
- While it fetches, the button says so; if the ledger cannot be
  reached, the review stays as it was and says why.
- It can be pressed as often as needed, and works with or without the
  helper.

### In Settings

- A new option, **Read ahead while collecting**, on by default. Off
  means the scan works as it did before this feature: the helper is
  asked only at Done.
- The window has tabs (see below). Every option keeps its name, its
  key in the config file and its meaning.

## How it works (what, not how)

### One OCR read per shot

The final read uses the tooltip reads made while collecting and no
longer reads any shot's tooltip a second time. The grid (the tile
labels, read off a few whole frames per page) is read once per frame
as well: a frame the collecting step already read for its grid is not
read again, and the few the final read picks for itself (a page's
sharpest and last frame) are read then. This holds whether reading
ahead is on or off, and with the helper off. What the vote, the dedupe, the tile counts and the warnings
produce from those reads does not change.

### When a stop is settled

A stop is settled **2 seconds after its result showed in the
collecting window**, if no newer shot of that stop arrived meanwhile.
The clock starts at the result, not at the shot: results can lag
behind the taps, the player often taps a whole row before the first
one shows, and it is the result they react to. A newer shot of the
same stop starts the clock again when its own result shows.

### What the helper reads, and in what order

- One read per settled stop, on the crop of that stop's best shot.
- **Torn reads first, after a wait.** Turning a miss into a value to
  check is worth more than confirming a read that was already whole.
  But a torn shot is the one most likely to be retaken, and the player
  often taps a whole row before the first result shows, so a torn stop
  waits out the same 2 seconds after its result showed and only then
  goes to the front of the queue. A retake inside that wait costs
  the helper nothing.
- **Then whole reads**, in the order they were taken.
- **Then everything else** the final read would have asked about.
- A stop that gets a new shot after it settled is unsettled: the
  helper's answer for it is dropped, and it is read again when it
  settles again.
- At Done, anything the final read needs and reading ahead did not
  cover is read then, and the review waits for it: a retake may still
  be needed, and the player should see that before the collecting
  window is gone. Nothing is left out because of the ordering.

### A torn read the helper completes

The value the helper supplies is merged the way the final read merges
it today: where OCR read nothing, the helper's value stands as one
reader's word and is marked for checking, never as agreed. The
collecting window shows that merged state. In dwell mode the retries
of a miss run as today and are not held back for the helper; whichever
gives a whole read first wins, and a whole OCR read replaces the
helper-completed one.

### The result does not change

The review a scan ends in is the one today's final read would have
produced from the same shots: same boxes, same disputes, same
warnings. Only when the work is done changes. This is the test the
feature is held to.

### Without the helper, at any moment

Everything in this feature that involves the helper exists only while
the helper is set up, switched on and answering. Bosun must work as an
OCR-only scanner at every moment, with or without Tesseract.

- **No helper** (switched off, not set up, or not answering when the
  session starts): no marks, no bar, torn lines are the red misses
  they are today, and the final read is OCR only. The one thing this
  feature still gives is the single OCR read per shot.
- **The helper stops answering during a session** (a failure or a
  timeout): today's rule holds — the asking stops and OCR stands for
  the rest. The footer says so once, the marks and the bar go away,
  and every torn line still waiting turns into the red miss it would
  have been, so the player knows to retake it. Values the helper
  already supplied stay.
- **Nothing waits on the helper.** A shot, a line, the page key,
  Cancel and Done never block on it. Done waits for outstanding reads
  no longer than the helper's own timeout allows.
- **Tesseract** is, as today, an optional third opinion on a disputed
  number. Its absence changes nothing here.

### What is measured

- The log gets the time the final read took and how much of the
  helper's work had been read ahead. There is no such figure for a box
  scan today.
- With extended evidence on, each shot's record gets its OCR time and
  its helper time.
- The owner's observation (2026-12-30): after a pause, even one as
  short as turning a page, the first results of a scan come late. The
  per-shot OCR time will show whether the first read after a pause is
  the slow one. Finding and fixing the cause is not promised here.

### Settings in tabs

Four tabs (question 4):

| Tab | Groups |
|---|---|
| **General** | Startup, Hotkeys |
| **Scanning** | Box scan (mode, keys, read ahead), Reading (OCR priority), Vision helper, Captures |
| **Logbook** | Logbook, as today |
| **Notifications** | UEX monitor, Event overlay |

- One Save and one Cancel for the whole window, as today. A problem
  on a tab that is not showing brings that tab to the front.
- The window opens on the tab it was last closed on.
- The docs' Settings page and the "Where to find it" line of every
  option's page name the tab.

## Commitment

- **The game is never touched.** Nothing new is read from the screen
  and no shot is taken that is not taken today: a shot still needs the
  player's key or their cursor resting on a tile. Reading ahead moves
  work on shots already taken to an earlier moment. No input is sent
  to the game.
- **Data stays the player's.** The helper is the player's own
  endpoint, asked for the same crops as today. Nothing new is sent
  anywhere else, and nothing new is kept beyond the two timing figures
  in the local evidence file.
- **Consent, nothing for sale, in the open:** not touched.

`ARCHITECTURE.md` hard constraint 3 (OCR in short bursts) is kept: the
number of OCR bursts per scan goes down, not up.

## Out of scope

- The refinery read. Its two readers already run side by side.
- Changing what the helper is asked, or how the two reads are merged.
- Running several helper reads at once.
- OCR in its own process (066 T18).
- Any new option beyond the one switch; no redesign of single options
  in Settings.

## Answers (owner, 2026-12-30)

1. **Settled:** 2 s after the result showed in the collecting window.
2. **Torn reads:** read ahead, to the front of the queue after the
   same wait; the completed value shows in amber. A torn line waiting
   for the helper is amber, not red and not neutral.
3. **The switch:** on by default.
4. **The tabs:** the four as listed.
5. **Done with reads outstanding:** wait for them.
6. **One spec,** tabs built first.
7. **Check again** in the review: added the same day.
8. **Without the helper** everything degrades to OCR only, at any
   moment, with or without Tesseract.
