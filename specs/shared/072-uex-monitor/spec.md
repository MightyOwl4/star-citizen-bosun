# 072 — UEX monitor

Asked for by the owner on 2026-12-25. Status: **draft, first round of questions answered** (2026-12-25);
a few follow-ups are open (the last section). Scope: shared — web, desktop, the harbor
box, the database.

## What and why

Goods that are sought go fast on the UEX marketplace: a small lot of
a top-quality ore is listed and gone within two or three hours. UEX
has no saved searches, no alerts and no watchlist for listings
(research below), so a player who wants one keeps a tab open and
reloads it.

The **UEX monitor** does the reloading. A player saves a **watch** —
"Iron, quality 950 and up, to buy" — and Bosun tells them when a new
listing on UEX answers it: in the web app, and through the desktop
app as a Windows notification while they play.

It is a pointer, not a second marketplace. Bosun shows that a
listing appeared and what it says; reading it, judging it and
dealing happen on UEX, one click away.

## Words

- **Watch** — a saved search over UEX listings, owned by one player.
- **Hit** — one UEX listing that answered one watch, first seen at a
  given time.
- **UEX monitor** — the feature, and the tab that lists the watches.
- **The feed** — UEX's own list of its newest listings, which Bosun
  reads for everyone at once.

"Watchdog", "alert" and "saved search" are not used in the app.

## What a player can do

### The tab

**Trade → UEX monitor**, a new tab. It lists the player's watches,
each with what it looks for, when it last hit, and how many hits are
unread. A watch can be paused, edited and removed.

**A watch runs for a week.** It is active for 7 days from the moment
it is made, and **Renew** — at any moment — sets it to 7 days from
now. A watch that is not renewed deactivates itself: it stays in the
list with its filters, finds nothing, and one press of Renew starts
it again. Each watch shows how long it has left, and the tab marks
the ones about to lapse. A forgotten watch therefore stops costing
anything within a week.

### Making a watch

Two ways in, one result:

1. **A small form.** What (an item from Bosun's catalog, or words
   that must be in the listing's title), the kind of listing (wants
   to sell, wants to buy), one UEX marketplace category (added
   2026-12-25: "iron" alone answers ore, armour and decorations
   alike), a quality range, a highest price, a star system. Every field but "what" is optional. What can be watched
   is what UEX's marketplace search covers as goods: minables,
   harvestables and items. Services and contracts are not.
2. **A pasted UEX link.** A marketplace search link fills the form
   from the parts a watch has (words, item, category, buy or sell,
   quality and price range, star system). Parts a watch has no use for (sort,
   language, seller) are named as ignored, never silently dropped. The form is then the watch; the
   link is not kept.

A watch has a **pace**, set per watch: how often it is checked
against the listings that arrived since its last check — every
**15**, **30** (the default) or **60 minutes**, and at tier 3 also
**immediate**, which is every minute (tiers below). One check, one
notification: whatever a check finds is announced together, so
nothing has to be held back or batched afterwards.

### Hits

Under each watch, its recent hits: title, quality, price and unit,
place, how long ago it was listed on UEX and how long ago it was
found — both, because UEX reviews a listing before showing it and
the two can be hours apart. The last found is on top.

A watch reports only what arrives after it starts (owner,
2026-12-26): a new watch does not show what already answered it,
and a watch renewed from a pause or a lapse does not report what
arrived while it was off. The first build looked back over the
kept 48 hours when a watch was saved; with the review delay those
rows read as stale finds. The seller is not shown: the hit
opens the listing on UEX, which says who sells and whether it is still there.

- A click on a hit opens **that listing on UEX**
  (`/marketplace/item/info/<slug>/`).
- **Open in UEX** on a watch opens UEX's own search with the watch's
  filters, newest first.

Bosun builds no listing page, no negotiation and no price chart for
this. The maintenance of a second marketplace screen is exactly what
this feature avoids.

### Being told

- **In the web app:** a count on the Trade menu entry and the tab,
  and a short notice when a hit arrives while Bosun is open.
- **Browser notification:** optional, asked for once on the tab,
  shown only while a Bosun tab is open in the browser (see
  Commitment for why not with the tab closed).
- **Desktop app:** a Windows notification from the tray icon, and a
  line in the event overlay when it is shown. This is the one that
  reaches a player in the game. Off until switched on in Settings.

**One notification at a time, never a burst.** A check that finds a
dozen listings says so in one notification: it names the watch, how
many listings are new and the best of them ("Iron q1000 — 12 new
listings, from 4,200 aUEC/cSCU"). When several of a player's watches
hit in the same minute, they are folded into one as well ("UEX
monitor — 15 new listings on 3 watches"). A click opens the tab, or
the listing when there is exactly one. So a player gets at most one
notification a minute, and with paced watches far fewer.

Two things about Windows the feature has to live with, to be
checked on a real machine in the plan:

- Windows offers to turn an app's notifications off when they are
  dismissed often. One folded notification per check is the answer
  to that; a setting in the desktop app for a quiet period between
  two notifications (proposed: none by default) is the fallback.
- Windows may hold notifications back while a full-screen game runs
  ("do not disturb" — to be verified, with the game in the owner's
  borderless and full-screen modes). If it does, the event overlay
  is the channel that still shows in play, and the documentation
  says how to let Bosun's notifications through.

## How the watching works (what, not how)

UEX's API cannot run a search: `marketplace_listings` filters only
by listing id, slug, seller, item id and buy/sell. What it does give
is the feed: with no filter, the newest 500 listings of the whole
site, newest first, in one answer.

So Bosun reads the feed **once for everybody**, every minute, from
the harbor box, and keeps the listings it had not seen. One request
to UEX serves all players and all watches. A rare offer — Iron at
quality 1000 — can be gone in a blink, and the box ticks by the
minute anyway.

Each watch is then **checked at its own pace** against what arrived
since its last check: every minute for an immediate watch, every 15,
30 or 60 minutes for the others.

### What it costs, and what holds it down

Two costs, and only one of them is flat:

- **Requests to UEX do not grow** with players or watches: 1,440 a
  day, of an allowance of 172,800 a day and 120 a minute. Bosun's
  use today is a sliver of it.
- **The database's work does grow** — with the number of watches,
  with how often each is checked, and with the hits kept. The
  hosted database has its own compute and usage quotas, and an
  allowance set too generously is paid there. This, not the API, is
  what the limits below protect.

What holds it down:

- a player has a fixed number of watches, by **tier**, enforced by
  the database;
- checks are paced by tier: at most every 15 minutes for tiers 1 and
  2, every minute only at tier 3;
- "words" are plain words, at most 60 characters, never patterns;
- a watch that matches nearly everything (no item, one short word)
  is refused when saved: something must narrow it;
- a hit is kept **48 hours at most**, and a watch holds at most a
  fixed number of them (proposed: 200), oldest dropped first. An
  hourly watch hardly needs more;
- the listings read from the feed for this purpose are kept only as
  long as a watch can still need them (48 hours).
- a watch lapses after 7 days unless renewed, so the watches that
  cost anything are the ones somebody still wants.

No UEX key is needed: the feed is public, and Bosun reads it with
its own access. The monitor works for any signed-in player, with or
without a connected UEX account.

### Tiers

How many watches a player may keep, and how fast they may run,
depends on how they use Bosun. The tiers also answer a sudden crowd:
a wave of new accounts gets three slow watches each.

| Tier | Who | Watches | Fastest pace |
|---|---|---|---|
| 1 | every account | 3 | 15 minutes |
| 2 | an account at least four weeks old with signs of use over those weeks | 10 | 15 minutes |
| 3 | the desktop app in regular use: at least 2 days a week in each of the past four weeks | 20 | immediate (every minute) |

- **A tier is a flag, set once.** When an account first meets a
  tier's condition the tier is written on it and stays. It is never
  worked out again and never lowered, whatever the later use.
- **Tier 3's days** are days with a play session in the logbook
  where the player has the logbook on, and otherwise days on which
  the desktop app sent anything to the account (a scan, a box sync).
- **Tier 2's "signs of use"** (proposed, see Still open): the
  account holds something — materials, Stash items, a wish or a ship
  — and was changed by its owner in at least two of the four weeks.
- Immediate is tier 3's because it only makes sense with the desktop
  app, which is what reaches a player in the game.
- The tab says which tier the player is on and what the next one
  takes.
- Nobody reviews a tier; there is no list of players by tier.

### Limits that are said out loud

- **New listings only.** A watch hits when a listing first appears.
  A price lowered on an old listing does not come round again in the
  feed, so it is not noticed.
- **The feed cannot outrun Bosun at today's volume.** Measured on
  2026-12-25: the 500 newest listings reach back 49 hours, about 230
  listings a day. A read a minute has two days of slack; the tab
  says when the last read was all the same.
- **UEX approves listings before they show.** Of the newest fifty,
  half appeared more than ten minutes after their own date, some
  hours after. A hit is new when Bosun first sees it, whatever its
  date says, and the hit shows both.
- **Bosun sees a listing up to a minute late, the player up to a
  pace later.** This is a reminder to look, not a sniping tool.
- **If UEX changes or closes the feed,** the monitor stops finding
  hits and says so; watches stay.

## Out of scope

- Buying, messaging or negotiating from Bosun.
- A listing page, price chart or search results page of Bosun's own.
- Watching for price changes, sold-out flips or a seller.
- Watches made by themselves from the wishlist's missing materials
  (a natural next step, its own spec).
- Using the faster reads for the market estimates (the parked
  "intraday scan" idea: the same data would serve it, separately).
- Notifications on a phone, by e-mail or through Discord.
- Notifications from the website with no Bosun tab open.

## Commitment

- **§1 The game** — untouched. The Windows notification is the
  operating system's own, from the tray icon; nothing is drawn in or
  sent to the game.
- **§2 Money** — none. UEX's API is free to use in any project; no
  paid tier is involved on either side.
- **§3.1 No tracking** — kept, and it shapes the feature: a
  notification with the site closed would need a push service of the
  browser's maker to carry it, a second outside service hearing from
  the player's browser. That is not built. With the tab closed, the
  desktop app is the notifier.
- **§3.1, on the tiers** — a tier is not profiling in the promise's
  sense: it is one number, worked out from how much the player's own
  account holds and how often their own desktop app wrote to it,
  used for one thing, the number of watches. It is shown to the
  player with its reasons. The Privacy page names it.
- **§3.2 Yours alone** — a watch and its hits are visible to their
  owner only. Watches are matched inside the database; the box that
  reads the feed never reads a player's watches.
- **§3.3 Consent per kind** — the desktop app sends nothing new: it
  only reads its owner's hits. Its notifications are off until
  switched on; the browser asks its own permission question.
- **§3.5 Other players** — nothing about a seller is kept or shown.
  The Privacy page promises that no page of Bosun shows the UEX names
  of sellers and no account can read them; the monitor keeps that by
  not taking the name at all — neither in the feed it reads nor in a
  hit. A hit is the listing's title, quality, price and place; who
  sells is one click away, on UEX's own page. (Changed while
  building, 2026-12-25: the first draft showed the name.) New here:
  UEX's public listings are read every minute instead of once a day.
- **§3.6 Deleting, and the export** — watches and hits are the
  player's rows: they leave with the account and are in the data
  file.
- **§4.2 In the open** — what Bosun keeps (watches, hits) and reads
  (UEX's feed, more often) is added to the Privacy page and the docs,
  and named in the release notes.

No promise is weakened.

## Research (2026-12-25)

Sources: UEX's API documentation and live anonymous calls on the
day; the August study `docs/uex-marketplace-history.md`.

- **`GET marketplace_listings`** takes five inputs: `id`, `slug`,
  `username`, `id_item`, `operation` (`buy|sell`). There is no text
  search, quality, type, category, system, date, sort or paging
  input; such parameters are ignored without an error. No filter
  returns the newest 500 listings site-wide, newest `date_added`
  first (the documentation says 100). `id_item` returns the latest
  100 of an item, 1,000 together with `operation`. Sold-out rows are
  included. No sign-in is needed; answers are not cached.
- **A listing carries** id, slug, title, description, operation
  (sell, buy, and in practice rent and trade), type (item, service,
  contract), item, category, star system, unit, price, quality,
  place as free text, sold-out flag, dates, and the seller's name
  and UEX username.
- **No saved searches or listing alerts on UEX**, in the API or on
  the site. UEX does have account notifications (its own bell,
  e-mail, beta browser notifications) and a Discord webhook setting;
  what we could read suggests they concern the seller's own
  negotiations. Not verified: the "Webhooks" tab of the API page
  (sign-in needed).
- **Allowance:** 172,800 requests a day, or 120 a minute. Whether it
  is counted per app, per user or per address is not said, and the
  limit for calls without a token could not be established. The
  owner's app page (2026-12-25) shows the daily bar nearly empty.
- **Terms:** the API may be used "in any project, open source or
  closed, free or paid"; nothing on polling, caching or attribution.
  Endpoints may change or be removed, and access may be ended.
- **Links** (read from UEX's own filter controls in a browser,
  2026-12-25, and checked by loading a link built from them):
  `…/marketplace/home/?…` takes `search`, `type` (`item`),
  `operation` (`sell`, `buy`; also rent and trade), `id_item`,
  `id_category`, `quality_start`, `quality_end`, `price_start`,
  `price_end`, `id_star_system` (55 Nyx, 64 Pyro, 68 Stanton),
  `unit`, `availability`, `source`, `currency`, `language`,
  `advertiser`, `location` and `sort` (`date_desc` is newest first).
  The path form `…/home/id_category/36/` works too. One listing is
  `…/marketplace/item/info/<slug>/`. So every filter a watch has can
  be carried into UEX's own search, and a pasted link can be read
  back in full.
- **The feed, measured** (one read, 2026-12-25, a holiday): 500 rows
  spanning 49 hours; 44 listings in the last 6 hours, 234 in the
  last 24. 497 are items, 3 services; 465 sell, 26 buy, 6 rent, 3
  trade; 16 are sold out. Rows are in id order, newest first. The
  gap between a listing's date and its approval ran from 11 seconds
  through a median near 10 minutes to over 3 hours, so a listing can
  enter the feed below its top.
- **Already in Bosun:** the daily market run reads listings per
  material (024); the web app reads a player's own listings straight
  from UEX; the harbor box runs timed jobs (052); the desktop tray
  can raise a Windows notification.

## Decided (owner, 2026-12-25)

1. **Where it runs:** on the harbor box, one read of the feed for
   everyone.
2. **How often:** the box reads every minute; there is no point in
   less.
3. **Pace:** per watch, and it is how often the watch is CHECKED,
   not a brake on notifications: 15, 30 (default) or 60 minutes at
   tiers 1 and 2, plus immediate (every minute) at tier 3. This
   saves database work and leaves no notification signals to
   aggregate.
4. **Tiers:** 3, 10 and 20 watches. Tiers are flags: reached once,
   kept, never recalculated. Tier 2 takes four weeks and signs of
   use; tier 3 takes the desktop app on at least 2 days a week in
   each of the past four weeks — logbook sessions where the logbook
   is on, pushes otherwise.
5. **Who:** any signed-in player; no UEX account needed. The tiers
   are the answer to a crowd.
6. **What:** the goods of UEX's marketplace search — minables,
   harvestables, items. Listings that want to sell, and listings
   that want to buy (a small thing, worth having).
7. **Website with the tab closed:** stays silent; the desktop app is
   the answer.
8. **Hits:** limited by number and by time, 48 hours at most.
9. **The spec says where the cost is:** the API's is flat, but the
   database's compute and the hosting quotas would suffer from an
   over-generous allowance.
10. **Watches expire:** active for 7 days, Renew at any moment sets
    7 days from now, a lapsed watch deactivates itself and can be
    renewed.
11. **Notifications:** one per check and per minute at most, however
    many listings were found.

## Still open

Small; none blocks the plan. Proposals stand unless overruled.

1. **Tier 2's signs of use**, in numbers. *Proposed: the account is
   at least 28 days old, holds something (materials, Stash items, a
   wish or a ship), and its owner changed something in at least two
   of the last four weeks.*
2. **Hits per watch:** *proposed 200,* inside the 48 hours.
3. **A new watch's first term.** The owner wrote "2 week 1 week
   expiration". Read here as one week throughout. If the first term
   was meant to be two weeks and each renewal one, say so.
4. **A reminder before a watch lapses.** *Proposed: none beyond the
   tab's own mark* — a notification about a notification feature is
   the noise this spec tries to avoid.
