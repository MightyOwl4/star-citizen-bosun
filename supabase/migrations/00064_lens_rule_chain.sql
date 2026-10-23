-- 00064: Lens rule chain (021 refinement, 2026-10-23). The engine
-- moves from first-match-decides to the common rule-engine shape the
-- user asked for: expose/hide rules evaluate to the END of the list
-- (the LAST match decides), except a rule flagged `is_final` breaks
-- the chain for the stock it matches. A fourth kind joins the
-- vocabulary: `cap` — a lens-output ceiling ("at most this much
-- leaves through this lens"), trimmed after the chain, coexisting
-- with `reserve` ("keep this much back"). Both are needed for the
-- real-life pattern: keep 1 SCU of the q907 Iron for crafting,
-- share up to 2 through the org lens, trade the rest elsewhere.

alter table lens_rules drop constraint lens_rules_kind_check;
alter table lens_rules add constraint lens_rules_kind_check
  check (kind in ('include', 'exclude', 'reserve', 'cap'));

-- expose/hide only (the engine ignores it elsewhere): stop evaluating
-- further rules for stock this rule matches
alter table lens_rules add column is_final boolean not null default false;
