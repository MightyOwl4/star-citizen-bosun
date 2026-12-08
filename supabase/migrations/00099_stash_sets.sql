-- 00099 (051): Stash sets — a named LIST of Stash lines (item +
-- quality), one of each. Like a located kit since 046 it is a list,
-- never a claim: it owns no units and reserves none; "how many sets"
-- is computed by the client from the free pieces at one place.
--
-- A set is a SUBJECT. Its id is a uuid so a lens rule
-- (lens_rules.subject_uuids), a UEX feed (uex_feeds.subject_uuid) and
-- an org contribution (org_contributions.subject_uuid) can name it
-- exactly as they name an item — no second column anywhere.

create table stash_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- the pieces' composite FK target: a piece can only hang on a set
  -- of the same user
  unique (id, user_id)
);
create index stash_sets_by_user on stash_sets (user_id);

alter table stash_sets enable row level security;
create policy "own rows" on stash_sets
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, delete on stash_sets to authenticated;
grant update (name, updated_at) on stash_sets to authenticated;

create trigger stash_sets_cap before insert on stash_sets
  for each row execute function assert_row_cap('user_id', '100', 'Set cap reached: up to a hundred sets per account.');

create table stash_set_pieces (
  id bigint generated always as identity primary key,
  set_id uuid not null,
  user_id uuid not null default auth.uid(),
  item_uuid uuid not null,
  quality integer check (quality between 0 and 1000),
  foreign key (set_id, user_id) references stash_sets (id, user_id) on delete cascade
);
-- one set per line (null quality counts as one): "how many sets" has
-- one answer, and a piece is never argued over by two sets
create unique index stash_set_pieces_one_set_per_line
  on stash_set_pieces (user_id, item_uuid, coalesce(quality, -1));
create index stash_set_pieces_by_set on stash_set_pieces (set_id);

alter table stash_set_pieces enable row level security;
-- the composite FK makes the parent the caller's own
create policy "own rows" on stash_set_pieces
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, delete on stash_set_pieces to authenticated;

create trigger stash_set_pieces_cap before insert on stash_set_pieces
  for each row execute function assert_row_cap('set_id', '12', 'A set lists at most twelve pieces.');

-- a set and its pieces, whole or not at all.
-- p_pieces: [{item_uuid, quality}] — two or more
create function create_stash_set(p_name text, p_pieces jsonb) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if v_user is null then
    raise exception 'create_stash_set: not signed in';
  end if;
  if p_pieces is null or jsonb_typeof(p_pieces) <> 'array' or jsonb_array_length(p_pieces) < 2 then
    raise exception 'create_stash_set: a set lists two or more pieces';
  end if;
  insert into stash_sets (user_id, name) values (v_user, btrim(p_name)) returning id into v_id;
  insert into stash_set_pieces (set_id, user_id, item_uuid, quality)
  select v_id, v_user, (p->>'item_uuid')::uuid, (p->>'quality')::integer
    from jsonb_array_elements(p_pieces) p;
  return v_id;
end;
$$;
revoke all on function create_stash_set(text, jsonb) from public;
grant execute on function create_stash_set(text, jsonb) to authenticated;
