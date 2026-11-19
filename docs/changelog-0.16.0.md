# Bosun 0.16.0 — Stock on UEX

*2026-11-19* · spec 045 on 0.15.1

## UEX marketplace

- Your UEX listings follow your stock. Name one lens the **UEX
  lens** (Settings → Integrations → UEX marketplace) and every live
  sell listing whose item and quality match a line it releases is
  tied by itself: Bosun keeps the listing's in-stock number equal to
  the release — sold out when nothing is left, back when stock
  returns — and unties it when the listing goes. Title, price and
  description are never touched. UEX built the stock endpoint on
  request (thanks, Pomi).
- A listing counts only the stock at its own place (on by default):
  the place named in the ad — "Kel-To - Teasa Spaceport - Lorville"
  — is matched against where your holdings sit (the place and its
  parents), so 800 Stileron split between Lorville and Ruin Station
  never advertises 800 at Lorville. A place Bosun does not know gets
  the whole release, and the dialog says so.
- The same settings page takes your UEX secret key (checked on
  paste, stored encrypted, forget any time) and the whole-SCU
  choice: cut off (7.4 → 7, the default) or round. "UEX listings…" on
  the Lenses page is the ledger: each tie, what its number counts
  (SCU, boxes or pieces, preset from the listing's unit), what UEX
  has and when, or why UEX refused — plus the listings no line
  answers for, and a hand tie for the odd one.

## Trade

- The market grid can be evaluated through a lens, as the Materials
  table can: the lens chips sit at the end of the filter bar. The UEX
  lens wears the UEX wordmark wherever lenses are picked — Lenses,
  Materials, Trade.
- Two checks beside Sell… while the UEX lens is on. "Show listings"
  reads your live UEX listings, says how many are tied and how many
  have no line, and pins the UEX mark to every cell a tied listing
  answers for (red-tinted when UEX refused its last push); the check
  is remembered until you reload. "Update stock" pushes every tied
  listing's number now and then stays off until the stock behind one
  of them changes, whether or not the automatic push ran in between.

## Under the hood

- The push runs through a small relay function (`uex`, beside the
  SCMDB sink) that alone holds Bosun's UEX app token and the players'
  keys (AES-256-GCM under a relay-held secret); the browser never
  sees either. Dev builds call UEX without `is_production`, which UEX
  treats as a dry run. Migrations 00086/00087 add `uex_accounts` and
  `uex_feeds`; the RLS audit covers both.
