# 052 — Patch watch: knowing a release within the half hour

**Status**: CLARIFIED 2026-12-10 (owner answers folded in), plan next · **Scope**: one small
always-on watcher (the first tenant of the 037 box, or a stopgap — see
open question 1) + supabase (a cycle feed beside `pu_versions`) + web
(the patch prompt learns earlier, and can say what is coming).

## What & why

Bosun learns that a patch went live late. Two separate delays, both
measured against the moment CIG posted the LIVE release notes:

| Patch | Notes posted (UTC) | Bosun knew (`pu_versions`) | Game data snapshot |
|---|---|---|---|
| 4.10 | Aug 26 12:48 | +6 h 24 m | +2.2 days |
| 4.10.1 | Sep 16 14:53 | +5 h 06 m | +9 days |
| 4.10.2 | Oct 9 12:27 | +3 h 38 m | +3.5 days |
| 4.10.3 | Nov 12 15:17 | +8 h 49 m | +28.6 h |

The first delay is ours: an hourly GitHub cron that in practice fires
every ~7 h, asking UEX what the LIVE version is. The second is partly
ours (a 6 h cron that also drifts) and partly the wiki's (the data has
to exist there before it can be pulled).

Alpha 5.0 is in PTU for all waves since 2026-11-25 with near-daily
builds. On release day the players who rely on the patch roll, the
wipe decisions and fresh blueprints are exactly the ones who open
Bosun first — and today it tells them nothing for hours.

**Goal: Bosun knows a release within 30 minutes of the release notes
being posted**, and fetches the new game data as soon as it exists
instead of whenever a cron survives.

## The source

CIG posts every PTU build and every LIVE release as a thread in the
Spectrum "Patch Notes" forum — the feed the community Discord bots
relay. Its thread list is one anonymous JSON request (~100 KB, the 50
newest threads). Five years of titles follow one shape, with drift in
the brackets only:

- `[Evocati NDA] … Alpha 5.0 PTU Patch Notes 13189690`
- `[Wave 1]` / `[Wave 3]` / `[All Waves]` / `[All Backers] … PTU Patch Notes <build>`
- `[All Waves] … Alpha 4.10.3 PTU RC1 Patch Notes 13160301`
- `Star Citizen Alpha 4.10.3 LIVE Release Notes`
- point releases sometimes arrive as `… Alpha 4.8.1 LIVE - Hotfix 11952564`,
  and the pinned "Hotfix Central" thread is *renamed* as point
  releases land (`4.10 LIVE` → `4.10.3 LIVE`).

What the history says about timing (13 releases, 4.2 → 4.10.3):

- a LIVE release is always preceded by at least one **RC** thread,
  1–5 days earlier (usually 1–2);
- release notes are posted between ~12:00 and ~20:00 UTC, almost
  always Tuesday–Thursday;
- the notes thread and the patch going live are the same event for
  our purposes: CIG posts the notes as the patch opens.

## What the watch does

1. **Reads the cycle.** Every thread is classified from its title:
   version, channel (PTU / LIVE), audience (Evocati, Wave N, All
   Waves, All Backers), RC number, build. The newest facts per version
   are the **patch cycle**: *in PTU (All Waves) since Nov 25 · 9
   builds · no RC yet*.
2. **Changes pace with the cycle.** Quiet when nothing is in PTU;
   attentive once an RC exists; that is when a release is days away.
   The forum read is cheap enough that even the quiet pace meets the
   30-minute goal — the pace mostly governs what is *triggered* after.
3. **Declares the release — on two agreeing facts.** A LIVE thread
   whose version is newer than the newest known LIVE version is a
   *candidate*. Its opening lines are then read (owner, 2026-12-10),
   and it becomes the release only when they say so in CIG's fixed
   wording — *"Alpha Patch 4.10.3 has now been released onto the LIVE
   Environment! Launcher should now show: VERSION 4.10.3-LIVE.…"* —
   for the same version. All nine LIVE threads sampled (4.7 → 4.10.3,
   hotfix point releases included) open with that sentence. A
   candidate whose body does not confirm stays a candidate and is
   re-read each tick; after an hour unconfirmed it is reported. The
   release is recorded in `pu_versions` at once — the same row the
   UEX poll would have written hours later — so every existing
   consumer (the patch-roll prompt, "from 4.9" badges, share-link
   patch tags) moves with no change.
4. **Keeps the data sync on a real clock.** No release-day chase
   (owner, 2026-12-10: stale game data is tolerable, a late patch
   prompt is not). The box simply runs the game-data sync every 2–4 h
   on a timer that actually fires, instead of a 6 h cron that drifts
   to 7–9 h.
5. **Keeps a second opinion.** The UEX version poll stays as an
   independent source on a relaxed schedule. Either source may
   declare a release; neither can retract one (`pu_versions` is
   append-only).

## Guard rails

- **A title is a claim, not a fact.** Only a version that parses
  cleanly, is *newer* than the current one, sits on a thread posted
  by CIG staff in that forum and is confirmed by the thread's own
  opening sentence is accepted. A malformed or backwards title is
  logged and ignored, never written.
- **The build number in the notes is not trusted.** CIG copy-pastes
  that line: 4.10.1 and 4.10.3 both read `LIVE.12650677`, 4.8 and 4.9
  both `LIVE.1825000`, and the 4.8.2 notes say "Alpha Patch 4.8.1".
  The body confirms the *version and the channel*; the build stays
  what the game-data sync reports.
- **A false "live" is the expensive mistake** (it prompts users to
  roll their inventory). So: PTU and RC threads never write
  `pu_versions`; only LIVE does. If the two sources disagree for more
  than a day after a forum-declared release, that is reported to
  Sentry for a human to look at — nothing is undone automatically.
- **Polite reading.** One request per poll, an honest client name,
  back-off on errors. A thread body is fetched only for a LIVE
  candidate — a handful of requests per release, none in between. The endpoint is Spectrum's own
  web API, not a published one: it can change or be closed to
  datacenter addresses (scmdb did exactly that), in which case the
  watch reports itself blind and the UEX poll carries on as today.
- **No user data, no user traffic.** The watcher reads a public forum
  and writes two public tables. Browsers still talk only to Supabase.
- **EULA posture untouched**: nothing here touches the game.

## What users see

- The patch-roll prompt and everything keyed on the current patch
  appear within the half hour instead of 4–9 hours later.
- The cycle itself, as one quiet line where the current patch is
  shown, such as "5.0 is in PTU for all waves — RC1 since Tuesday" with a link to
  CIG's notes, so the days before a release can be used to prepare
  (finish refining, decide what to craft, read the wipe rules).

## CIG's persistence line (found while sampling, proposed)

Directly under the release sentence every LIVE thread carries
*"Long Term Persistence: Preserved"* (4.9 → 4.10.3), *"Enabled"*
(4.7, 4.8.x) or *"Not Preserved"* (4.8, with a note: "a full wipe of
LTP with only earned blueprints being preserved"). Since the body is
read anyway, that line is recorded verbatim and shown with the patch
prompt as **what CIG states** — never as what Bosun concludes: 4.10.2
was "Preserved" and still lost crafted guns. It sets no wizard
default. Drop this section if it is more than wanted.

## Non-goals

- No patch-notes content: Bosun links to CIG's thread, it does not
  copy or summarise the notes. Of a LIVE thread it reads the opening
  lines only: the release sentence, and the one-line persistence
  statement beneath it (below).
- No PTU game data. PTU builds are tracked as a calendar, not synced.
- No wipe prediction. What a patch wipes stays a per-patch human
  judgement (see the patch-roll rules).
- Not the whole 037 daemon. This is one job; 037's other tenants
  (backups, prices, org link payloads) keep their own spec.

## Decisions (owner, 2026-12-10)

1. **Where it runs: the AWS box, now.** The watch is the instance's
   first tenant; the 037 daemon grows around it later.
2. **The cycle is shown**: one quiet line, linking to CIG's thread.
3. **On release: nothing extra.** No data chase (see 4 above), no
   Discord post.
4. **CIG's persistence line is kept** — "important info it is".
5. **The GitHub crons stay as the safety net.** The box is what makes
   Bosun timely; the existing schedules are what makes it eventually
   right if the box is down.
6. **Why the notes' build number can differ**: CIG also ships
   unannounced hotfixes within a patch (one or two in 4.10.3), so a
   stale number may be a superseded build as much as a typo. Either
   way it is not read.

## Considered and left out

- **The testing-chat message of the day** (Spectrum lobby 38230).
  Observant players note that CIG's MOTD uses joke day names in weeks
  without a LIVE release. Left out: the lobby needs a signed-in RSI
  account, so reading it means keeping a personal session on a server
  and automating it against CIG's site — an account risk for a hint
  the forum already gives better (every release since 4.2 was
  preceded by an RC thread 1–5 days earlier). Its build announcements
  duplicate the forum threads. A week-level "not this week" would only
  save polls that cost nothing.
- **scmdb as the primary game-data source, wiki as fallback** — the
  real cure for the days-long snapshot lag. Its own feature.
