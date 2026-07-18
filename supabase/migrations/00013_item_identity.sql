-- Item identity fields (feature 004): the wiki item DETAIL payloads
-- carry the fields the crafting library needs — `class` there is the
-- component classifier ("Military", "Competition", …), `grade` is the
-- in-game letter grade, plus size and human-readable type labels. The
-- previously synced items.class/grade came from blueprint payloads
-- (entity class names / numeric grades) and stay as-is for reference.

alter table items
  add column size integer,
  add column classifier text,
  add column type_label text,
  add column sub_type_label text;
