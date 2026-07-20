-- Item image metadata (crafting polish): the wiki serves a wild mix of
-- portrait armor shots and 16:9+ weapon cutouts — forcing squares
-- serves no one. The sync sniffs each image's header bytes for mime
-- and pixel dimensions so the web can lay out by true aspect ratio.

alter table items add column image_width integer;
alter table items add column image_height integer;
alter table items add column image_mime text;
