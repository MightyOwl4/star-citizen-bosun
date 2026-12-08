-- 050: stash lenses. `lenses.kind` has allowed 'items' since 00063;
-- the one thing a stash lens cannot store yet is its category subject.
--
-- 039 pinned subject_category to the two materials families. A stash
-- lens names the Stash's own type / subtype instead, spelled
-- `item:<type>` or `item:<type>/<subtype>` (the labels the Stash page
-- facets show, resolved against the catalog at evaluation time like
-- every category). The prefix keeps the two vocabularies apart: a
-- materials family never starts with `item:`.
--
-- Additive: every stored rule satisfies the wider check.

alter table lens_rules drop constraint lens_rules_subject_category_check;
alter table lens_rules add constraint lens_rules_subject_category_check
  check (
    subject_category in ('mineral', 'hand')
    or (subject_category like 'item:_%' and char_length(subject_category) <= 120)
  );
