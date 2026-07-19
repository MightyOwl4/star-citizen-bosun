-- Supabase linter follow-ups (0011/0028/0029):
--
-- The two trigger functions (log_holding_change, handle_new_auth_user)
-- can't do anything when invoked via RPC ("trigger functions can only
-- be called as triggers"), but client roles have no business holding
-- EXECUTE on SECURITY DEFINER functions at all — revoke it.
-- delete_account keeps its authenticated EXECUTE: that warning IS the
-- feature (self-service deletion), accepted.
--
-- log_holding_change also predates the pin-the-search-path rule
-- (00016/00018 functions already set it) — pin it.

alter function log_holding_change() set search_path = public;

revoke execute on function log_holding_change() from public, anon, authenticated;
revoke execute on function handle_new_auth_user() from public, anon, authenticated;
