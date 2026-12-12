import {
  evaluatePiecewise,
  formatCraftTime,
  modifierAt,
  snapToStops,
} from '@/lib/craftQuality';
import type { SlotModifierRow } from '@/types/crafting';

const mod = (partial: Partial<SlotModifierRow>): SlotModifierRow => ({
  blueprint_uuid: 'bp',
  slot_ordinal: 0,
  ordinal: 0,
  property_key: 'k',
  start_quality: 0,
  end_quality: 1000,
  modifier_at_start: 0.9,
  modifier_at_end: 1.1,
  ...partial,
});

it('modifierAt lerps linearly and clamps outside the range', () => {
  expect(modifierAt(mod({}), 0)).toBeCloseTo(0.9);
  expect(modifierAt(mod({}), 500)).toBeCloseTo(1.0);
  expect(modifierAt(mod({}), 750)).toBeCloseTo(1.05); // scmdb's ×1.050 example
  expect(modifierAt(mod({}), 1000)).toBeCloseTo(1.1);
  expect(modifierAt(mod({ start_quality: 200 }), 100)).toBeCloseTo(0.9); // clamp
  expect(modifierAt(mod({ modifier_at_start: null }), 500)).toBeNull();
});

it('evaluatePiecewise picks the segment containing q (Akura shell case)', () => {
  // flat ×1.0 up to 500, then rising to ×1.2 at 1000
  const segments = [
    mod({ start_quality: 0, end_quality: 500, modifier_at_start: 1, modifier_at_end: 1 }),
    mod({ start_quality: 500, end_quality: 1000, modifier_at_start: 1, modifier_at_end: 1.2, ordinal: 1 }),
  ];
  expect(evaluatePiecewise(segments, 250)).toBeCloseTo(1.0);
  expect(evaluatePiecewise(segments, 1000)).toBeCloseTo(1.2);
  expect(evaluatePiecewise(segments, 750)).toBeCloseTo(1.1);
  // outside all segments → nearest segment, clamped
  const gap = [mod({ start_quality: 600, end_quality: 1000 })];
  expect(evaluatePiecewise(gap, 100)).toBeCloseTo(0.9);
  expect(evaluatePiecewise([], 500)).toBeNull();
});

it('snapToStops picks the nearest tier constant', () => {
  const stops = [346, 588, 667, 796];
  expect(snapToStops(600, stops)).toBe(588);
  expect(snapToStops(650, stops)).toBe(667);
  expect(snapToStops(0, stops)).toBe(346);
  expect(snapToStops(999, [])).toBe(999); // no stops → unchanged
});

it('formatCraftTime renders m and h m', () => {
  expect(formatCraftTime(10)).toBe('10s');
  expect(formatCraftTime(180)).toBe('3m');
  expect(formatCraftTime(2940)).toBe('49m');
  expect(formatCraftTime(7500)).toBe('2h 5m');
});
