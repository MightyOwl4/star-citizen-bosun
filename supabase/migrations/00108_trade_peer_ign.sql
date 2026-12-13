-- 058 stage 2: a trade recorded from an aUEC transfer the logbook saw
-- keeps the other player's in-game name beside the facility handle
-- (UEX usernames are most often the IGN; Discord ones are not).
alter table trades add column peer_ign text not null default '';
alter table trades add constraint trades_peer_ign_len check (char_length(peer_ign) <= 80);
