-- 00087 (045 v2): feeds write themselves. The owner names ONE lens the
-- UEX lens; the client matches the player's live listings to its lines
-- and keeps the ties — rows it made are `auto` and it prunes them when
-- the listing is gone or stops matching; a hand tie stays until the
-- owner stops it. The listing's free-text location and what the
-- matcher made of it ride the row for the dialog.

alter table uex_feeds
  add column auto boolean not null default false,
  add column listing_location text check (char_length(listing_location) <= 200),
  add column location_note text check (char_length(location_note) <= 200);

grant update (listing_location, location_note) on uex_feeds to authenticated;
