import {
  baseHulls,
  isFlyableHull,
  labelSaysMore,
  normalizeKey,
  parseStarJump,
  planFleetImport,
  professionOf,
  resolveHull,
  type ImportedShip,
} from '@/lib/fleetImport';
import type { VehicleRow } from '@/types/crafting';

let n = 0;
const hull = (name: string, slug: string, status: string | null = 'flight-ready'): VehicleRow => ({
  uuid: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  name, slug, class_name: null, production_status: status,
  manufacturer_name: null, manufacturer_code: null, role: null, career: null, size_label: null,
  cargo_capacity: null, personal_inventory_scu: null, crew_min: null, crew_max: null, health: null,
  shield_hp: null, speed_scm: null, speed_max: null, mass: null, insurance_claim_time: null,
  insurance_expedite_time: null, insurance_expedite_cost: null, image_url: null,
});

const catalog = [
  hull('Asgard', 'anvl-asgard'),
  hull('Asgard Wikelo War Special', 'anvl-asgard-collector-military', null),
  hull('C8 Pisces', 'anvl-c8-pisces'),
  hull('C8R Pisces Rescue', 'anvl-c8r-pisces'),
  hull('Golem', 'drak-golem'),
  hull('Golem OX', 'drak-golem-ox'),
  hull('Golem Alliance', 'drak-golem-btala', null),
  hull('Zeus Mk II ES', 'rsi-zeus-es'),
  hull('Idris-P', 'aegs-idris-p'),
  hull('Idris-P', 'aegs-idris-p-fw-25'),
  hull('Idris-P', 'aegs-idris-p-tsg'),
  hull('Zeus Mk II CL', 'rsi-zeus-cl'),
  hull('MISC Prospector', 'misc-prospector'),
  hull('C2 Hercules Starlifter', 'crus-c2-hercules'),
  hull('Javelin', 'aegs-javelin', 'in-concept'),
];
const byName = (name: string) => catalog.find((v) => v.name === name)!;

const ship = (shipSlug: string, label = '', variantSlug = ''): ImportedShip => ({ shipSlug, variantSlug, label });

describe('parseStarJump', () => {
  it('reads SHIP canvas items and ignores the scene noise', () => {
    const r = parseStarJump(JSON.stringify({
      type: 'starjumpFleetviewer', version: 1, canvasZoom: '1',
      canvasItems: [
        { itemType: 'SHIP', shipSlug: 'asgard', variantSlug: '', defaultText: 'Asgard', x: '1' },
        { itemType: 'TEXTGROUP', text: '2026-27 Fleet target' },
        { itemType: 'SHIP', shipSlug: 'arrastra', variantSlug: 'arrastra-nocturne', defaultText: 'Arrastra Nocturne' },
      ],
    }));
    expect(r).toEqual({ ships: [
      { shipSlug: 'asgard', variantSlug: '', label: 'Asgard' },
      { shipSlug: 'arrastra', variantSlug: 'arrastra-nocturne', label: 'Arrastra Nocturne' },
    ] });
  });
  it('rejects other files with a reason', () => {
    expect(parseStarJump('nope')).toEqual({ error: 'not a JSON file' });
    expect(parseStarJump('{"type":"other"}')).toEqual({ error: 'not a StarJump FleetViewer export' });
  });
});

describe('isFlyableHull', () => {
  it('keeps flight-ready base hulls, drops concept and reward variants', () => {
    expect(catalog.filter(isFlyableHull).map((v) => v.name)).toEqual([
      'Asgard', 'C8 Pisces', 'C8R Pisces Rescue', 'Golem', 'Golem OX', 'Zeus Mk II ES',
      'Idris-P', 'Idris-P', 'Idris-P', 'Zeus Mk II CL', 'MISC Prospector', 'C2 Hercules Starlifter',
    ]);
    // event editions and AI variants collapse to the base hull
    expect(baseHulls(catalog).filter((v) => v.name === 'Idris-P').map((v) => v.slug)).toEqual(['aegs-idris-p']);
    expect(resolveHull(ship('idris-p', 'Idris-P'), catalog)).toEqual({ vehicle: catalog.find((v) => v.slug === 'aegs-idris-p') });
  });
});

describe('resolveHull', () => {
  it('normalises dashes and spaces away', () => {
    expect(normalizeKey('Zeus Mk II ES')).toBe(normalizeKey('zeus-mkii-es'));
  });
  it('exact beats prefix beats suffix; shortest key wins', () => {
    expect(resolveHull(ship('zeus-mkii-es'), catalog)).toEqual({ vehicle: byName('Zeus Mk II ES') });
    expect(resolveHull(ship('golem'), catalog)).toEqual({ vehicle: byName('Golem') }); // not Golem OX
    expect(resolveHull(ship('golem-ox'), catalog)).toEqual({ vehicle: byName('Golem OX') });
    expect(resolveHull(ship('c8r', 'C8R Pisces'), catalog)).toEqual({ vehicle: byName('C8R Pisces Rescue') });
    expect(resolveHull(ship('prospector'), catalog)).toEqual({ vehicle: byName('MISC Prospector') });
    expect(resolveHull(ship('c2-hercules'), catalog)).toEqual({ vehicle: byName('C2 Hercules Starlifter') });
  });
  it('variant slug leads, never resolves to a reward variant', () => {
    expect(resolveHull(ship('asgard', 'Asgard', 'asgard-collector-military'), catalog)).toEqual({ vehicle: byName('Asgard') });
  });
  it('reports not-flyable and unknown hulls', () => {
    expect(resolveHull(ship('javelin'), catalog)).toEqual({ reason: 'not flyable yet' });
    expect(resolveHull(ship('liberator', 'Liberator'), catalog)).toEqual({ reason: 'unknown' });
    expect(resolveHull(ship('zeus', 'Zeus'), catalog)).toEqual({ reason: 'ambiguous' });
  });
});

describe('planFleetImport', () => {
  it('merges by count and carries labels that say more than the model', () => {
    expect(labelSaysMore('C8R Pisces', 'C8R Pisces Rescue')).toBe(false);
    expect(labelSaysMore('Prospector', 'MISC Prospector')).toBe(false);
    expect(labelSaysMore('Mining Alt', 'MISC Prospector')).toBe(true);
    const plan = planFleetImport(
      [ship('prospector', 'Prospector'), ship('prospector', 'Mining Alt'), ship('asgard', 'Asgard'), ship('galaxy', 'Galaxy')],
      catalog,
      [{ vehicle_uuid: byName('MISC Prospector').uuid }],
    );
    expect(plan.add).toEqual([{ vehicle: byName('Asgard'), title: '', count: 1 }, { vehicle: byName('MISC Prospector'), title: 'Mining Alt', count: 1 }]);
    expect(plan.present).toEqual([{ vehicle: byName('MISC Prospector'), count: 1 }]);
    expect(plan.unmatched).toEqual([{ ship: ship('galaxy', 'Galaxy'), reason: 'unknown' }]);
  });
});

describe('professionOf', () => {
  it('folds the wiki careers into six professions', () => {
    expect(professionOf('Combat')).toBe('combat');
    expect(professionOf('Snub Fighter')).toBe('combat');
    expect(professionOf('Gunship')).toBe('combat');
    expect(professionOf('Transporter')).toBe('transport');
    expect(professionOf('Starter')).toBe('transport');
    expect(professionOf('Ground')).toBe('industrial');
    expect(professionOf('Multi-Role')).toBe('exploration');
    expect(professionOf('Competition')).toBe('competition');
    expect(professionOf(null)).toBeNull();
  });
});
