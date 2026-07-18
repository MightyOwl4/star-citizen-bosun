-- Read-side role for PostgREST/Supabase. On hosted Supabase the anon
-- role already exists (the DO block is a no-op there); on the local dev
-- stack this creates it. Grants are idempotent.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
end
$$;

grant usage on schema public to anon;
grant select on all tables in schema public to anon;
alter default privileges in schema public grant select on tables to anon;
