import { describe, expect, it } from 'vitest';
import {
  aggregateCommodities,
  commodityUnit,
  isCommodity,
  splitLocationCells,
  LOCATION_CELL_CAP,
} from '@/lib/commodities';
import { rawForMap } from '@/lib/materialFamily';
import type { MaterialRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';

const noFlags = {
  has_ship_mineables: false,
  has_ground_vehicle_mineables: false,
  has_harvestables: false,
  has_fps_mineables: false,
  density_g_per_cc: null,
  instability: null,
  resistance: null,
  volatility: null,
  volatility_health_decay: null,
  signature: null,
};

const mat = (
  uuid: string,
  name: string,
  kind: MaterialRow['kind'],
  category: string | null,
  refines_to_uuid: string | null = null,
): MaterialRow => ({
  uuid, name, kind, unit: 'scu', tier: null, category, refines_to_uuid,
  ...noFlags, image_url: null,
});

const RANTA = mat('m-ranta', 'Ranta Dung (Organic)', 'raw_resource', 'Organic');
const WIDOW = mat('m-widow', 'WiDoW (Vice)', 'raw_resource', 'Vice');
const ARGON = mat('m-argon', 'Argon (Gas)', 'unknown', 'Gas');
const MEDS = mat('m-meds', 'Medical Supplies (ProcessedGoods)', 'unknown', 'ProcessedGoods');
const INERT = mat('m-inert', 'Inert Materials (Mineral)', 'unknown', 'Mineral');
// pipeline rows that must stay OFF this shelf
const AGRI_REF = mat('m-agri-ref', 'Agricium (Metal)', 'refined', 'Metal');
const AGRI_RAW = mat('m-agri-raw', 'Agricium (Ore)', 'raw_resource', 'Ore', 'm-agri-ref');
const HADANITE = mat('m-hada', 'Hadanite (Mineral)', 'raw_resource', 'Mineral');
// refines toward salvage output — converting stock is pipeline, not flat
const SCRAP = mat('m-scrap', 'Scrap (Waste)', 'raw_resource', 'Waste', 'm-cm');
const CM = mat('m-cm', 'Construction Materials (ProcessedGoods)', 'refined', 'ProcessedGoods');
// source junk
const BLANK = mat('m-blank', ' (Organic)', 'raw_resource', 'Organic');
const HEAT = mat('m-heat', 'Heat (HeatPlaceholder)', 'unknown', 'HeatPlaceholder');

const CATALOG = [RANTA, WIDOW, ARGON, MEDS, INERT, AGRI_REF, AGRI_RAW, HADANITE, SCRAP, CM, BLANK, HEAT];

let holdingId = 1;
const holding = (materialUuid: string, locationUuid: string, quantity: number, quality: number | null = 0): HoldingRow => ({
  id: holdingId++,
  user_id: 'u-1',
  material_uuid: materialUuid,
  item_uuid: null,
  location_uuid: locationUuid,
  quality,
  quantity,
  unit: 'scu',
  recorded_build: '4.9',
  updated_at: '2026-08-20T00:00:00Z',
});

describe('isCommodity', () => {
  const rawFor = rawForMap(CATALOG);
  const names = (list: MaterialRow[]) => list.filter((m) => isCommodity(m, rawFor)).map((m) => m.uuid);

  it('admits the flat sell-or-hold goods across categories', () => {
    expect(names([RANTA, WIDOW, ARGON, MEDS])).toEqual(['m-ranta', 'm-widow', 'm-argon', 'm-meds']);
  });

  it('includes Inert Materials — the crafting-view veto does not apply here (023)', () => {
    expect(isCommodity(INERT, rawFor)).toBe(true);
  });

  it('rejects the crafting pipeline: refined, its raw ore, harvestable gems', () => {
    expect(names([AGRI_REF, AGRI_RAW, HADANITE])).toEqual([]);
  });

  it('rejects refine-linked stock in either direction (salvage chain)', () => {
    expect(names([SCRAP, CM])).toEqual([]);
  });

  it('rejects blank-named junk and placeholder categories', () => {
    expect(names([BLANK, HEAT])).toEqual([]);
  });
});

describe('commodityUnit', () => {
  it('hand-gathered goods count in pieces: the harvest flag, or the curated gap list', () => {
    const medmon = { ...mat('m-medmon', 'Golden Medmon (Food)', 'raw_resource', 'Food'), has_harvestables: true };
    expect(commodityUnit(medmon)).toBe('count');
    // Ranta Dung: all wiki gather flags false, curated in commodity-units.json
    expect(commodityUnit(RANTA)).toBe('count');
    // cargo commodities stay SCU — drugs, gases, processed goods
    expect([WIDOW, ARGON, MEDS].map(commodityUnit)).toEqual(['scu', 'scu', 'scu']);
  });

  it('rides along on the aggregated rows', () => {
    const rows = aggregateCommodities([], [RANTA, ARGON]);
    expect(rows.map((r) => [r.material.uuid, r.unit])).toEqual([
      ['m-argon', 'scu'],
      ['m-ranta', 'count'],
    ]);
  });
});

describe('aggregateCommodities', () => {
  it('lists the FULL commodity catalog, held or not, name-ascending', () => {
    const rows = aggregateCommodities([], CATALOG);
    // the shop-refined metal rides along as a 'shop'-scoped dual row (023b)
    expect(rows.map((r) => r.material.uuid)).toEqual([
      'm-agri-ref', 'm-argon', 'm-inert', 'm-meds', 'm-ranta', 'm-widow',
    ]);
    expect(rows.find((r) => r.material.uuid === 'm-agri-ref')!.scope).toBe('shop');
    expect(rows.filter((r) => r.scope === 'all')).toHaveLength(5);
    expect(rows.every((r) => r.total === 0 && r.perLocation.length === 0)).toBe(true);
  });

  it('sums per location, orders locations qty DESC, ignores quality', () => {
    const rows = aggregateCommodities(
      [
        holding('m-ranta', 'loc-a', 1),
        holding('m-ranta', 'loc-b', 5),
        // stray non-q0 row still counts — quality is meaningless here
        holding('m-ranta', 'loc-a', 2, 500),
        holding('m-widow', 'loc-a', 0.5),
      ],
      CATALOG,
    );
    const ranta = rows.find((r) => r.material.uuid === 'm-ranta')!;
    expect(ranta.perLocation).toEqual([
      { locationUuid: 'loc-b', quantity: 5 },
      { locationUuid: 'loc-a', quantity: 3 },
    ]);
    expect(ranta.total).toBe(8);
    expect(rows.find((r) => r.material.uuid === 'm-widow')!.total).toBe(0.5);
  });

  it('ignores ore, graded metal, and item holdings', () => {
    const rows = aggregateCommodities(
      [
        holding('m-agri-ref', 'loc-a', 9, 907),
        holding('m-agri-raw', 'loc-a', 9, 0),
        { ...holding('m-ranta', 'loc-a', 1), material_uuid: null, item_uuid: 'i-1', unit: 'count' },
      ],
      CATALOG,
    );
    expect(rows.every((r) => r.total === 0)).toBe(true);
  });

  it('shop-refined metal counts ONLY its q0 shop stock here (023b)', () => {
    const rows = aggregateCommodities(
      [
        holding('m-agri-ref', 'loc-a', 12, 0),
        holding('m-agri-ref', 'loc-b', 3, 0),
        holding('m-agri-ref', 'loc-a', 9, 907), // graded — Materials' business
      ],
      CATALOG,
    );
    const agri = rows.find((r) => r.material.uuid === 'm-agri-ref')!;
    expect(agri.total).toBe(15);
    expect(agri.perLocation).toEqual([
      { locationUuid: 'loc-a', quantity: 12 },
      { locationUuid: 'loc-b', quantity: 3 },
    ]);
  });
});

describe('splitLocationCells', () => {
  const cells = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ locationUuid: `loc-${i}`, quantity: n - i }));

  it('under the cap: everything shown, no tail', () => {
    expect(splitLocationCells(cells(LOCATION_CELL_CAP))).toEqual({
      shown: cells(LOCATION_CELL_CAP),
      restQty: 0,
      restCount: 0,
    });
  });

  it('over the cap: folds the remainder into restQty/restCount', () => {
    const { shown, restQty, restCount } = splitLocationCells(cells(8));
    expect(shown).toHaveLength(LOCATION_CELL_CAP);
    expect(shown[0].quantity).toBe(8);
    // cells 6..8 hold quantities 3, 2, 1
    expect(restQty).toBe(6);
    expect(restCount).toBe(3);
  });

  it('rounds the folded quantity (float discipline)', () => {
    const { restQty } = splitLocationCells(
      [
        ...cells(LOCATION_CELL_CAP),
        { locationUuid: 'loc-x', quantity: 0.58 },
        { locationUuid: 'loc-y', quantity: 0.1 },
      ],
    );
    expect(restQty).toBe(0.68);
  });
});
