-- 00063: Lens kinds (021 follow-up, 2026-10-23). Lenses specialize by
-- the inventory nomenclature — a materials lens, a commodities lens,
-- an items lens — so one lens never mixes shelves and its preview can
-- be the shelf's own layout. The segregation is baked into the model
-- now; the UI builds materials lenses only until the other shelves
-- earn theirs (user call 2026-10-23).

alter table lenses add column kind text not null default 'materials'
  check (kind in ('materials', 'commodities', 'items'));
