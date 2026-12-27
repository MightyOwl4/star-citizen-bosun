import { describe, expect, it } from 'vitest';
import { blueprintSourceLine } from '@/lib/blueprintSource';
import type { BlueprintRewardPoolRow } from '@/types/crafting';

const pool = (pool_source: string | null, current: boolean, n = 1): BlueprintRewardPoolRow => ({
  blueprint_uuid: 'bp',
  pool_name: `pool-${pool_source}-${n}`,
  pool_source,
  current,
});
const bp = (source_state: 'now' | 'earlier' | 'none', missions = 0, byDefault = false) => ({
  source_state,
  unlocking_missions_count: missions,
  is_available_by_default: byDefault,
});

describe('blueprintSourceLine', () => {
  it('a default blueprint says so, whatever else is known', () => {
    expect(blueprintSourceLine(bp('now', 0, true), []).text).toBe('blueprint available by default');
  });

  it('given now: by missions, counted when the wiki counted them', () => {
    expect(blueprintSourceLine(bp('now', 3), [pool('blueprintmissionpools', true)]).text).toBe(
      'given now by 3 missions',
    );
    expect(blueprintSourceLine(bp('now', 1), []).text).toBe('given now by 1 mission');
    expect(blueprintSourceLine(bp('now'), [pool('48blueprints', true)]).text).toBe('given now by missions');
  });

  it('given now by something other than plain missions names it', () => {
    expect(blueprintSourceLine(bp('now'), [pool('collectorwikelo', true)]).text).toBe(
      'given now by Wikelo’s trades',
    );
    expect(
      blueprintSourceLine(bp('now', 2), [pool('blueprintmissionpools', true), pool('vanduulincursion', true)]).text,
    ).toBe('given now by missions and the Vanduul incursion missions');
  });

  it('given earlier names the kind of source, once', () => {
    const line = blueprintSourceLine(bp('earlier'), [
      pool('xenothreat2rewards', false, 1),
      pool('xenothreat2rewards', false, 2),
    ]);
    expect(line.state).toBe('earlier');
    expect(line.text).toBe('given earlier by the XenoThreat event — no current mission gives it');
  });

  it('a grouping Bosun has no name for is not guessed', () => {
    expect(blueprintSourceLine(bp('earlier'), [pool('ors', false)]).text).toBe(
      'given earlier — no current mission gives it',
    );
  });

  it('no known source', () => {
    const line = blueprintSourceLine(bp('none'), []);
    expect(line.text).toBe('no known source');
    expect(line.detail).toMatch(/mark it as owned/);
  });
});
