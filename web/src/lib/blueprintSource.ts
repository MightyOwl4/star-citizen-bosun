/**
 * Where a blueprint comes from, in words (073). The data sync sorts
 * every blueprint into one of three states from the game's reward
 * pools; this turns a state and its pools into the line a player
 * reads. See docs: reference/web/crafting.
 */
import type { BlueprintRewardPoolRow, BlueprintSourceState } from '@/types/crafting';

/** The source's own grouping of pools → what a player would call it.
 * A grouping not listed here is named generically, never guessed. */
const POOL_KINDS: Record<string, string> = {
  blueprintmissionpools: 'missions',
  '48blueprints': 'missions',
  collectorwikelo: 'Wikelo’s trades',
  vanduulincursion: 'the Vanduul incursion missions',
  xenothreat2rewards: 'the XenoThreat event',
};

function kindsOf(pools: readonly BlueprintRewardPoolRow[]): string[] {
  const kinds = new Set<string>();
  for (const p of pools) {
    const kind = POOL_KINDS[p.pool_source ?? ''];
    if (kind) kinds.add(kind);
  }
  return [...kinds].sort();
}

function list(words: string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

export interface BlueprintSourceLine {
  state: BlueprintSourceState;
  /** the short line under the blueprint's name */
  text: string;
  /** the longer explanation, for a tooltip */
  detail: string;
}

export function blueprintSourceLine(
  bp: {
    source_state: BlueprintSourceState;
    is_available_by_default: boolean;
    unlocking_missions_count: number;
  },
  pools: readonly BlueprintRewardPoolRow[],
): BlueprintSourceLine {
  if (bp.is_available_by_default) {
    return {
      state: 'now',
      text: 'blueprint available by default',
      detail: 'Every character has this blueprint from the start.',
    };
  }
  if (bp.source_state === 'now') {
    const current = kindsOf(pools.filter((p) => p.current));
    const n = bp.unlocking_missions_count;
    const text =
      current.length > 0 && !(current.length === 1 && current[0] === 'missions')
        ? `given now by ${list(current)}`
        : n > 0
          ? `given now by ${n} mission${n === 1 ? '' : 's'}`
          : 'given now by missions';
    return {
      state: 'now',
      text,
      detail: 'Something in the game gives this blueprint today. scmdb.net lists the missions themselves.',
    };
  }
  if (bp.source_state === 'earlier') {
    const kinds = kindsOf(pools);
    return {
      state: 'earlier',
      text:
        kinds.length > 0
          ? `given earlier by ${list(kinds)} — no current mission gives it`
          : 'given earlier — no current mission gives it',
      detail:
        'The game still holds this blueprint as a reward, but nothing running today hands it out. ' +
        'Players who earned it can craft it.',
    };
  }
  return {
    state: 'none',
    text: 'no known source',
    detail:
      'No mission, event or trade in the game’s files gives this blueprint. ' +
      'If you have it, mark it as owned and it stays in your list.',
  };
}
