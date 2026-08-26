import {
  craftedWithoutMix,
  holdingLocationUnknown,
  loadoutLinkBroken,
  shareWithoutVersion,
  unparsableBuild,
} from '@/lib/invariants';

it('crafted-without-mix: only a slotted blueprint with no mix rows breaches', () => {
  expect(craftedWithoutMix({ holdingId: 200, itemUuid: 'helix', hasSlots: true, mixSize: 0 })).toMatchObject({
    name: 'crafted-without-mix',
    key: 'holding:200',
  });
  expect(craftedWithoutMix({ holdingId: 200, itemUuid: 'helix', hasSlots: true, mixSize: 2 })).toBeNull();
  // a library part has no slots — uniform by nature
  expect(craftedWithoutMix({ holdingId: 201, itemUuid: 'xl1', hasSlots: false, mixSize: 0 })).toBeNull();
});

it('loadout-link-broken: missing holding or one that is not aboard', () => {
  const ship = 'ship-1';
  expect(loadoutLinkBroken({ shipId: ship, slotKey: '2', holdingId: 7, holding: undefined })).toMatchObject({
    ctx: { reason: 'missing' },
  });
  expect(
    loadoutLinkBroken({ shipId: ship, slotKey: '2', holdingId: 7, holding: { id: 7, location_uuid: 'home' } }),
  ).toMatchObject({ ctx: { reason: 'not-aboard' } });
  expect(
    loadoutLinkBroken({ shipId: ship, slotKey: '2', holdingId: 7, holding: { id: 7, location_uuid: ship } }),
  ).toBeNull();
  // loose parts link nothing
  expect(loadoutLinkBroken({ shipId: ship, slotKey: '2', holdingId: null, holding: undefined })).toBeNull();
});

it('holding-location-unknown: only an unresolvable non-null location', () => {
  expect(holdingLocationUnknown({ holdingId: 1, locationUuid: 'x', known: false })).toMatchObject({
    key: 'holding:1',
  });
  expect(holdingLocationUnknown({ holdingId: 1, locationUuid: 'x', known: true })).toBeNull();
  expect(holdingLocationUnknown({ holdingId: 1, locationUuid: null, known: false })).toBeNull();
});

it('share-without-version and unparsable-build', () => {
  expect(shareWithoutVersion({ slug: 'abc', hasVersion: false })?.key).toBe('share:abc');
  expect(shareWithoutVersion({ slug: 'abc', hasVersion: true })).toBeNull();
  expect(unparsableBuild({ holdingId: 3, build: '4.9.0-LIVE.12232306' })).toBeNull();
  expect(unparsableBuild({ holdingId: 3, build: '4.10' })).toBeNull();
  expect(unparsableBuild({ holdingId: 3, build: 'LIVE' })?.ctx).toEqual({ holdingId: 3, build: 'LIVE' });
});
