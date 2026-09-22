-- 00060: deleting a preset silently retargeted open wishes (user
-- report 2026-09-16: the Defiance core wish, created as a q962
-- preset, fell back to the T3 baseline when the preset died — the
-- FK's on delete set null treats a live craft target as disposable).
-- The set-null stays for history (archived / fulfilled rows), but a
-- preset that still targets an OPEN, unfulfilled wish now refuses to
-- die — the UI deletes those wishes first, with the user's consent.
--
-- Also: wishlist entries born from the armor-set fan-out share a
-- set_group id, so deleting one piece's preset can offer taking the
-- whole set's presets and wishes down together.

create or replace function craft_presets_guard_open_wishes()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  -- runs as the deleting user: RLS scopes the lookup to their rows
  if exists (
    select 1
      from wishlist_entries e
     where e.preset_id = old.id
       and e.archived_at is null
       and e.crafted_count < e.count
  ) then
    raise exception
      'preset "%" is the live target of open wishlist entries — remove those wishes first',
      old.name;
  end if;
  return old;
end;
$$;

drop trigger if exists craft_presets_guard_open_wishes on craft_presets;
create trigger craft_presets_guard_open_wishes
  before delete on craft_presets
  for each row execute function craft_presets_guard_open_wishes();

alter table wishlist_entries
  add column if not exists set_group uuid;

comment on column wishlist_entries.set_group is
  'entries created together by the armor-set fan-out share one id — the delete-the-set offer keys off it';
