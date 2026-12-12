import { curatedQualityTiers } from '@/lib/qualityTiersVocab';

it('polyfills Sadaryx with the user-observed T0-T7 ladder', () => {
  expect(curatedQualityTiers('Sadaryx (Mineral)')).toEqual(
    [258, 510, 688, 797, 865, 940, 971, 1000].map((value, index) => ({ index, value })),
  );
  expect(curatedQualityTiers('Sadaryx')).toEqual(
    curatedQualityTiers('Sadaryx (Mineral)'),
  );
});

it('drops unobserved tiers but keeps honest indices (Carinite has no T0)', () => {
  const carinite = curatedQualityTiers('Carinite (Mineral)')!;
  expect(carinite.map((t) => t.index)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  // T3 stays T3 — the configurator's default baseline must not shift
  expect(carinite.find((t) => t.index === 3)).toEqual({ index: 3, value: 716 });
  expect(carinite[carinite.length - 1]).toEqual({ index: 7, value: 1000 });
});

it('returns null for uncurated materials', () => {
  expect(curatedQualityTiers('Stileron (Metal)')).toBeNull();
});

it('Saldynium: the ore name resolves, T7 is an unobserved hole', () => {
  const tiers = curatedQualityTiers('Saldynium (Ore) (UnrefinedOres)')!;
  expect(tiers.map((t) => t.value)).toEqual([301, 575, 674, 757, 861, 938, 955]);
  expect(tiers.find((t) => t.index === 3)?.value).toBe(757);
});
