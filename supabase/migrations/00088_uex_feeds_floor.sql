-- 00088 (045 v4): the floor. A listing with a "minimum trade 1M"
-- disclaimer must not advertise one box: `min_stock` is the owner's
-- per-listing minimum in the feed's measure (null = the account-wide
-- value floor, a preference, applies); `listing_price` is the
-- listing's own price per unit as UEX shows it, taken at tie time and
-- refreshed from the live listings, so the value floor can be judged
-- client-side without another lookup. Under the floor the client
-- wants 0 (sold out) — the relay pushes whatever `wanted_stock` says.

alter table uex_feeds
  add column min_stock integer check (min_stock is null or min_stock >= 0),
  add column listing_price numeric check (listing_price is null or listing_price >= 0);

grant update (min_stock, listing_price) on uex_feeds to authenticated;
