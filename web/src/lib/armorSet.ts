/**
 * Armor-set awareness (2026-09-15): the game's blueprint keys encode
 * the set family — BP_CRAFT_<family>_<piece>_<variant> — so the four
 * (to six) pieces of a suit are siblings sharing one key signature,
 * paint variants staying distinct per variant suffix. Verified on
 * live data: siblings share identical slot structure (ordinals,
 * names, subjects), only quantities differ — so a preset carries 1:1
 * by ordinal, guarded by subject equality per valued slot.
 */
import type { BlueprintRow, SlotOptionRow } from '@/types/crafting';
import type { PresetValue } from '@/lib/api/presets';

/** the piece tokens keys use, in body order; `core` is the torso */
export const SET_PIECE_TOKENS = [
  'helmet',
  'undersuit',
  'core',
  'arms',
  'legs',
  'backpack',
] as const;

const TOKEN_ORDER = new Map<string, number>(SET_PIECE_TOKENS.map((t, i) => [t, i]));

/** the family signature: the piece token swapped for a wildcard;
 * null when the key names no piece (hardsuits, clothing, non-armor) */
export function setSignatureOf(bpKey: string): string | null {
  const parts = bpKey.split('_');
  const at = parts.findIndex((p) => TOKEN_ORDER.has(p));
  if (at < 0) return null;
  return [...parts.slice(0, at), '*', ...parts.slice(at + 1)].join('_');
}

function pieceTokenOf(bpKey: string): string | null {
  return bpKey.split('_').find((p) => TOKEN_ORDER.has(p)) ?? null;
}

/** every blueprint of the same set (self included), in body order —
 * a lone result means "no set here", the action stays hidden */
export function setSiblingsOf(
  bp: BlueprintRow,
  blueprints: readonly BlueprintRow[],
): BlueprintRow[] {
  const sig = setSignatureOf(bp.key);
  if (sig === null) return [bp];
  return blueprints
    .filter((b) => setSignatureOf(b.key) === sig)
    .sort(
      (a, b) =>
        (TOKEN_ORDER.get(pieceTokenOf(a.key) ?? '') ?? 99) -
        (TOKEN_ORDER.get(pieceTokenOf(b.key) ?? '') ?? 99),
    );
}

const subjectsAt = (options: readonly SlotOptionRow[], slotOrdinal: number): string =>
  options
    .filter((o) => o.slot_ordinal === slotOrdinal)
    .map((o) => o.material_uuid ?? o.item_uuid ?? '')
    .sort()
    .join('|');

/**
 * Carry a preset onto a sibling: values map by ordinal unchanged, but
 * only when every valued slot holds the same subject(s) on both
 * blueprints — null means the preset can't carry. Each options list
 * is the OWN blueprint's rows (caller filters by blueprint_uuid).
 */
export function mapPresetToSibling(
  values: ReadonlyMap<number, PresetValue>,
  sourceOptions: readonly SlotOptionRow[],
  targetOptions: readonly SlotOptionRow[],
): ReadonlyMap<number, PresetValue> | null {
  for (const ordinal of values.keys()) {
    const tgt = subjectsAt(targetOptions, ordinal);
    if (tgt === '' || subjectsAt(sourceOptions, ordinal) !== tgt) return null;
  }
  return values;
}
