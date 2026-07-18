import { elementCodeFor } from '@/lib/elementCodes';

it('maps refined, raw, and suffixed forms to the same code', () => {
  expect(elementCodeFor('Agricium (Metal)')).toBe('Ag');
  expect(elementCodeFor('Agricium (Ore) (UnrefinedOres)')).toBe('Ag');
  expect(elementCodeFor('Hephaestanite (R) (Raw_Minerals)')).toBe('Hp');
  expect(elementCodeFor('Raw Ouratite (Nonmetal)')).toBe('Or');
  // Carinite (Pure) is the same element as Carinite
  expect(elementCodeFor('Carinite (Pure) (Mineral)')).toBe('Cn');
});

it('uses real symbols for real elements and Strata picks elsewhere', () => {
  expect(elementCodeFor('Iron (Metal)')).toBe('Fe');
  expect(elementCodeFor('Gold (Metal)')).toBe('Au');
  // deliberate divergences from real chemistry, mirrored from Strata
  expect(elementCodeFor('Tin (Metal)')).toBe('Tn');
  expect(elementCodeFor('Tungsten (Metal)')).toBe('Tg');
});

it('returns null for non-mineables', () => {
  expect(elementCodeFor('Construction Materials (ProcessedGoods)')).toBeNull();
  expect(elementCodeFor('WiDoW (Vice)')).toBeNull();
});
