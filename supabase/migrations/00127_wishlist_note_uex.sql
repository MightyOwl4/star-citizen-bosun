-- 00127: wishlist polish (071). Three facts more on a wish, the
-- player's own:
--   note          — why the wish is there ("for my guardian"), one line
--   uex           — the wish is made for sale on UEX: its craftable
--                   count is added to the fed listing's stock
--   uex_min_stock — finished items to keep in the Stash; under it the
--                   site reminds to craft (null = no minimum)
-- A set (set_group) carries one of each, written over every piece by
-- the client — the same way its quantity is (048).
--
-- Columns on an existing table: the table's grants and its "own rows"
-- policy (00033) cover them; nothing to grant.

alter table wishlist_entries
  add column if not exists note text
    check (note is null or char_length(note) between 1 and 60),
  add column if not exists uex boolean not null default false,
  add column if not exists uex_min_stock integer
    check (uex_min_stock is null or uex_min_stock between 0 and 9999);

comment on column wishlist_entries.note is
  '071: the player''s one-line note on the wish';
comment on column wishlist_entries.uex is
  '071: made for sale on UEX — craftable units count toward the fed listing';
comment on column wishlist_entries.uex_min_stock is
  '071: finished items to keep in the Stash; null = no minimum';
