-- 072 follow-up: a watch may name one UEX marketplace category (the
-- tree on the left of UEX's Marketplace page). "iron" alone answers
-- ore, armour and decorations alike; the category says which.
--
-- The feed has kept each listing's category since 00128, so this is
-- one more filter on the player's own watch: nothing new is read or
-- kept. A category does not count as narrowing by itself — a watch
-- still needs a good or three letters (uex_watches_narrow).

alter table uex_watches
  add column id_category integer check (id_category > 0);

-- same signature as 00128: replaced in place, no second overload
create or replace function uex_watch_collect(p_ids bigint[], p_lookback boolean)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer;
begin
  insert into uex_watch_hits
    (watch_id, user_id, listing_id, slug, title, operation, quality, price,
     unit, currency, location, listed_at, seen_at)
  select w.id, w.user_id, f.listing_id, f.slug, f.title, f.operation, f.quality, f.price,
         f.unit, f.currency, f.location, f.listed_at,
         case when p_lookback then now() end
  from uex_watches w
  join uex_watch_state s on s.watch_id = w.id
  join uex_feed_listings f
    on f.operation = w.operation
   and (p_lookback or f.seq > s.cursor_seq)
   and (w.uex_item_id is null or f.uex_item_id = w.uex_item_id)
   -- a listing without a category never answers a category
   and (w.id_category is null or f.id_category = w.id_category)
   -- a listing without a quality never answers a quality bound
   and (w.quality_min is null or f.quality >= w.quality_min)
   and (w.quality_max is null or f.quality <= w.quality_max)
   and (w.price_max is null or f.price <= w.price_max)
   and (w.id_star_system is null or f.id_star_system = w.id_star_system)
   -- every word in the title, case-blind; plain text, never a pattern
   and not exists (
     select 1
     from unnest(string_to_array(lower(btrim(coalesce(w.words, ''))), ' ')) as t (word)
     where t.word <> '' and position(t.word in lower(f.title)) = 0)
  where w.id = any (p_ids)
  on conflict (watch_id, listing_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function uex_watch_collect (bigint[], boolean) from public, anon, authenticated;
