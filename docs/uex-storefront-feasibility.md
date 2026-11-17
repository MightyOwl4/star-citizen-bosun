# UEX storefront integration — feasibility (2026-11-17)

*The ask (user): sell Bosun stock on the UEX marketplace with less
typing. Two shapes were on the table — (1) full integration, one click
from Bosun posts the listing; (2) inventory keepalive, the user links an
offer they made by hand and Bosun keeps its availability (the lens's
release quantity) and its description (templated, with the box list)
current. Related: 008 Stage 2 "UEX listing linkage", 043 boxes,
`docs/uex-marketplace-history.md` (the read side of the same API).*

## What the API offers (API 2.0, docs read + live probe 2026-11-17)

Writes to the marketplace are three endpoints, all needing the user's
**personal secret key** (40 chars, from the UEX profile page, sent as
the `secret-key` header) on top of the app's Bearer token:

| Endpoint | What it does |
|---|---|
| `POST /marketplace_advertise` | **create** a listing; returns `id_listing`, `url`, `date_expiration` |
| `DELETE /marketplace_listings?id=N` | **remove** a listing |
| `POST /marketplace_negotiations_messages` | post a message into an existing negotiation |

**There is no update endpoint.** Not for price, not for `in_stock`,
not for the description, not for sold-out. `data_edit` edits Datacenter
price reports, not listings. The gap is API-only. On the website (user,
2026-11-17, from their My Listings page):

- **stock is not part of the ad** — it is a `- n +` counter in the
  In Stock column of Marketplace → Manage → Listings, changed inline
  and instantly, no review; 0 shows as SOLD OUT;
- **the description lives inside the ad** and every edit of the ad
  goes back through staff review — slow, 2–4 h, unless the account is
  a Patreon supporter ($1 tier is enough), who gets VIP review in a
  couple of minutes;
- the cap is **500 listings** per account ("11 listing(s) of 500").

Create inputs that matter for ore: `id_category` (36 = Commodities),
`id_item` (UEX item id — we already map these for 008/024), `operation`
sell|buy|trade, `type` item, `unit` (scu|box|crate|cscu|unit|…),
`price` int, `currency` UEC, `title` (≤140, alphanumeric and dashes),
`description` (≤65535, free text — live listings show markdown links
and bullet lists rendering), `location` free text, `in_stock` int,
`availability` (immediate|ready_pickup|on_demand|negotiable|…),
`hours_expiration` ∈ {1,2,3,5,12,24,48,72,120,168,336,720},
`image_data` base64 ≤10 MB, `is_hidden`, `is_production` (0 = sandbox).
**No `quality` input is documented**, although live listings carry
`quality` 0–1000 (e.g. 954) — the web form sets it; whether the API
silently accepts the field is a sandbox test away. Failure statuses
worth handling: `user_not_verified` (RSI-verified account required),
`user_active_listings_limit_reached` (limit not published),
`category_not_found`, `item_not_found`.

Reads: `GET /marketplace_listings?username=<handle>` lists the user's
own live listings (public, no secret), `GET /marketplace_negotiations`
(secret) lists deals with `deal_value` when closed, `GET /user` (secret)
identifies the key's owner. Quotas: 120 req/min, 172 800/day per app
token; optional `X-Client-Version` lock per key.

## Terms

UEX terms §1.4: website use is "personal, non-commercial" (Bosun is);
§5.1–5.7: API may change or be withdrawn any time; §4.2.1 listings must
be honest and accurate; §4.2.3 items "acquired via … third-party tools"
are prohibited (Bosun is a ledger, not an acquisition tool — but it is
one more reason never to automate the game); §9.1.5/9.2.2 (events, by
analogy) prohibit flooding with duplicate listings and leaving stale
ones. Nothing forbids third-party posting; `marketplace_advertise` and
`is_production=0` exist for exactly that.

**External links in a listing** (checked for the "link a shared lens
instead of maintaining a box list" idea): the terms never ban links.
The only content bans are §4.1.3 — no reference to real-world currency
or "external marketplaces such as the CIG Pledge Store" — plus the
harassment/illegal/exploit clauses. §1.5 expects third-party links on
the site, §9.2.5 lets events link Discord servers, and live listings
already carry markdown links (to UEX store pages). A link to a Bosun
share page is a stock view, not a marketplace, so it sits outside
§4.1.3; the residual risk is a moderator's taste, not a rule, and a
Patreon account gets a fast answer either way. There is no public
marketplace FAQ (the Manage sidebar FAQ needs a login).

## Option 1 — one click from Bosun creates the listing

Feasible as designed, with one hard rule: **create-only**. Bosun can
fill the form from a holding + lens release qty + boxes (title
"Stileron Q681 – 7.4 SCU", unit scu, in_stock = box count or SCU,
location = the holding's place, description = template + box list,
hours_expiration from the lens) and post it; UEX approves it; Bosun
stores `id_listing` + `url` against the holding. After that the
listing is **frozen from our side** — any change means delete +
re-create, which resets approval, votes, favorites, open negotiations
and the listing id, and looks like the duplicate flooding the terms
frown on.

Costs: a UEX secret key per user in Bosun (encrypted at rest or kept
browser-local; it grants delete on their listings and reads their
email/Discord), the id_item mapping gaps (not every material has a UEX
item), the approval delay, and ToS fragility (§5.7). The sandbox makes
the build testable without touching the live market.

## Option 2 — keepalive of a hand-made offer

**Not possible on today's API.** The stock counter the website edits
inline is exactly the field a keepalive would drive, and the API has
no call for it (nor for the description). The only "keepalive" the API
allows is *delete when the stock is gone* — honest and useful (a
sold-out Bosun holding pulls the listing instead of leaving it stale,
which the terms explicitly dislike), but it is one bit, not a sync.
The description-with-boxes part can only ever be *push at creation*
(option 1) or *copy to clipboard for the hand edit* — which is what
the Boxes "Copy" button added 2026-11-17 already does.

**The better shape for the description (user):** don't maintain a box
list in the ad at all — put a **shared-lens link** in the description
once and let Bosun keep that page current. Links are allowed (above),
the ad never needs re-review, and the live link is refreshed by the
owner's client already (021 share links v2). What is missing on our
side: the share payload publishes quantities per material, not box
rows — `SharedLensPage` would need the boxes behind each exposed
holding (043 already feeds free stock from boxes, so the data is in
reach; the 64 KB payload cap is the constraint to watch). That is a
Bosun-only feature with no UEX dependency.

**Built 2026-11-17 as spec 044** (`specs/shared/044-shared-boxes/`):
opt-in "boxes" switch per personal share link, boxes in the payload,
the public page's note and the per-cell box dialog with Copy.

## Recommendation

- **Do not build option 2 now.** Record the want; ask UEX (Discord /
  API channel) whether a `marketplace_listings_edit` is planned —
  `user_trades_edit` and `data_edit` show the pattern exists elsewhere.
- **Option 1 is a real feature if the user wants it** but a modest
  one: create + delete + "open on UEX" link + a stale badge when the
  lens release qty drops below `in_stock` ("your UEX listing says 5
  SCU, you have 3 — pull or re-post?"). Spec it as 008 Stage 2 /
  a new spec; start with the sandbox probe (does `quality` take? what
  is the active-listings limit? how long is approval?).
- **Build the shared-lens-with-boxes page instead of option 2.** One
  link in the ad, zero re-reviews, Bosun keeps it true; the UEX stock
  counter stays a two-click hand edit on the My Listings page. A
  templated-description copy button (title line, quality, SCU,
  location, share link) remains a cheap companion for the first post.

Sources: uexcorp.space/api/documentation (index; `post_marketplace_advertise`,
`get_marketplace_listings`, `delete_marketplace_listings`,
`get_marketplace_negotiations`, `post_marketplace_negotiations_messages`,
`get_user`, `post_data_edit`, `get_marketplace_favorites`),
uexcorp.space/about/terms, `GET /2.0/release_notes`, live
`GET /2.0/marketplace_listings/` (500 rows, 60 in Commodities).
