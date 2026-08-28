# 031 — Item history · declare lost: tasks

- [x] T01 Migration 00057: channel / ref / note on `holding_changes`,
      trigger reads GUC → header → `edited`; RPCs stamp their channel;
      `write_off_holding`, `write_off_ship`. Prod + dev. rls-audit.
- [x] T02 `withChannel` header helper; trade / logistics / bulk add /
      delete declare their channel + ref.
- [x] T03 `useItemHistory` + pure `historyRows`; `HistoryView` on the
      Storage strip with item / channel / Lost filters; Stash row →
      History link.
- [x] T04 Declare lost: `LostDialog` from Edit holdings (items), ship
      page `LostShipDialog`; ports emptied; notes pre-filled.
- [x] T05 Tests (SQL trigger + write-offs, history lib, view smoke,
      dialog), changelog entry.
- [ ] T06 Smoke: sell an item → `trade` linked; move aboard → `equip`;
      declare a rifle lost with a note → Lost filter shows it.
