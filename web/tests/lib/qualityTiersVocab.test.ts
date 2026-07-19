import { curatedQualityTiers } from '@/lib/qualityTiersVocab';

it('polyfills Sadaryx with the user-observed T0-T7 ladder', () => {
  expect(curatedQualityTiers('Sadaryx (Mineral)')).toEqual([
    258, 510, 688, 797, 865, 940, 971, 1000,
  ]);
  expect(curatedQualityTiers('Sadaryx')).toEqual(
    curatedQualityTiers('Sadaryx (Mineral)'),
  );
});

it('returns null for uncurated materials', () => {
  expect(curatedQualityTiers('Stileron (Metal)')).toBeNull();
});
