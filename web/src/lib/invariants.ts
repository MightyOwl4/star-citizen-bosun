/**
 * Domain invariants (feature 028): facts the data model guarantees,
 * checked where the data is assembled. A breach is data the UI can
 * only display by guessing — it is reported like an exception (see
 * report.ts) and the fallback behaviour stays exactly as it was.
 * Pure: every predicate takes plain inputs and returns a Breach or
 * null, so tests never touch Sentry.
 */

export interface Breach {
  name: string;
  /** dedup key — one report per session per key */
  key: string;
  ctx: Record<string, string | number | null>;
}

/** a crafted holding (its blueprint has quality slots) without a slot mix — the 0.6.2 bug class */
export function craftedWithoutMix(input: {
  holdingId: number;
  itemUuid: string;
  hasSlots: boolean;
  mixSize: number;
}): Breach | null {
  if (!input.hasSlots || input.mixSize > 0) return null;
  return {
    name: 'crafted-without-mix',
    key: `holding:${input.holdingId}`,
    ctx: { holdingId: input.holdingId, itemUuid: input.itemUuid },
  };
}

/** a loadout row linked to a holding that is gone or not aboard this ship */
export function loadoutLinkBroken(input: {
  shipId: string;
  slotKey: string;
  holdingId: number | null;
  holding: { id: number; location_uuid: string | null } | undefined;
}): Breach | null {
  if (input.holdingId === null) return null;
  const reason = !input.holding
    ? 'missing'
    : input.holding.location_uuid !== input.shipId
      ? 'not-aboard'
      : null;
  if (!reason) return null;
  return {
    name: 'loadout-link-broken',
    key: `ship:${input.shipId}:${input.slotKey}`,
    ctx: { shipId: input.shipId, slotKey: input.slotKey, holdingId: input.holdingId, reason },
  };
}

/** a holding whose location is neither a synced location nor a ship */
export function holdingLocationUnknown(input: {
  holdingId: number;
  locationUuid: string | null;
  known: boolean;
}): Breach | null {
  if (input.known || input.locationUuid === null) return null;
  return {
    name: 'holding-location-unknown',
    key: `holding:${input.holdingId}`,
    ctx: { holdingId: input.holdingId, locationUuid: input.locationUuid },
  };
}

/** a share payload without its pinned catalog version (pre-027e rows aside) */
export function shareWithoutVersion(input: { slug: string; hasVersion: boolean }): Breach | null {
  if (input.hasVersion) return null;
  return { name: 'share-without-version', key: `share:${input.slug}`, ctx: { slug: input.slug } };
}

/** a recorded_build that is not `major.minor…` — patchOf() would group it verbatim */
export function unparsableBuild(input: { holdingId: number; build: string }): Breach | null {
  if (/^\d+\.\d+/.test(input.build.trim())) return null;
  return {
    name: 'unparsable-build',
    key: `holding:${input.holdingId}`,
    ctx: { holdingId: input.holdingId, build: input.build },
  };
}
