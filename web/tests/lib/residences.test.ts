import { isResidence, residencesOf } from '@/lib/residences';
import type { LocationRow } from '@/types/crafting';

const loc = (name: string, system = 'Stanton System'): LocationRow =>
  ({ uuid: name, name, system, has_storage: true } as unknown as LocationRow);

it('offers the residences present in the pool, vocab order, nothing else', () => {
  const pool = [loc('Everus Harbor'), loc('New Babbage'), loc('Levski', 'Nyx System'), loc('Lorville')];
  expect(residencesOf(pool).map((l) => l.name)).toEqual(['Lorville', 'New Babbage', 'Levski']);
  expect(isResidence(loc('Everus Harbor'))).toBe(false);
  expect(isResidence(loc("People's Service Station Theta"))).toBe(true);
});

it('falls back to the whole pool when no residence is present by name', () => {
  const pool = [loc('Everus Harbor'), loc('Baijini Point')];
  expect(residencesOf(pool)).toEqual(pool);
});
