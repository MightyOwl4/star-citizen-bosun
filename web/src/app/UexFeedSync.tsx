/**
 * The UEX feed reconciler (045) — the LensShareSync pattern: the
 * owner's client computes what each fed lens releases (Tier 1: the
 * exposure engine is TS and reads private holdings), writes the
 * integer the listing should show into the feed row, and pokes the
 * relay, which holds the credentials and talks to UEX.
 *
 * v2: the UEX lens (a preference) matches the player's live listings
 * to its lines by itself — the matcher adds `auto` feeds and prunes
 * the ones whose listing is gone — and a listing counts only the
 * stock at its own place when the location preference is on.
 *
 * No polling, no timer retries (038 H3): a feed's `wanted` changes
 * only through the doorways the app already stands on (a holdings
 * mutation, a lens save, a preference change, the listings refetch),
 * the memo recomputes, and only a real difference is written and
 * pushed — debounced so transient states settle. One write per
 * distinct drift signature; a settled pass clears the memory.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useGameVersion } from '@/app/gameVersion';
import { usePreferences } from '@/app/settings';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { useHoldings } from '@/lib/api/materials';
import { useLensView } from '@/lib/api/lensView';
import { useStashSets } from '@/lib/api/stashSets';
import { useLensFeedWanted } from '@/app/useUexWanted';
import { useUexWishes } from '@/app/useUexWishes';
import {
  listingDrift,
  pushFeed,
  useAddFeed,
  useOwnListings,
  useRemoveFeed,
  useUexAccount,
  useUexFeeds,
  useUexItemIds,
  useUpdateFeed,
  writeWanted,
  type UexFeedRow,
} from '@/lib/api/uex';
import { queryKeys } from '@/lib/query';
import { reportError } from '@/lib/report';
import { currentUserId } from '@/lib/session';
import { matchListings, type MatchLine } from '@/lib/uex';

export function UexFeedSync() {
  const { data: account } = useUexAccount();
  const { data: feeds } = useUexFeeds();
  const prefs = usePreferences();
  // a refused key pauses every feed; nothing to feed mounts nothing heavy
  if (!account || account.status !== 'ok' || !feeds) return null;
  const lensIds = new Set(feeds.map((f) => f.lens_id));
  if (prefs.uexLensId !== null) lensIds.add(prefs.uexLensId);
  // 050: the stash UEX lens matches gear listings the same way
  if (prefs.uexStashLensId !== null) lensIds.add(prefs.uexStashLensId);
  if (lensIds.size === 0) return null;
  return (
    <>
      {[...lensIds].map((id) => (
        <LensFeedSync
          key={id}
          lensId={id}
          feeds={feeds.filter((f) => f.lens_id === id)}
          allFeeds={feeds}
          matcher={id === prefs.uexLensId || id === prefs.uexStashLensId}
          username={account.uex_username}
        />
      ))}
    </>
  );
}

const lineKey = (subject: string, quality: number | null, unit: string) => `${subject}:${quality ?? 'x'}:${unit}`;

function LensFeedSync({
  lensId,
  feeds,
  allFeeds,
  matcher,
  username,
}: {
  lensId: number;
  feeds: UexFeedRow[];
  allFeeds: UexFeedRow[];
  /** this is the UEX lens: listings match themselves here */
  matcher: boolean;
  username: string | null;
}) {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const qc = useQueryClient();
  const userId = currentUserId();
  // 050: the lens's own shelf — and `ready`, so an unloaded Stash is
  // never mistaken for an empty one
  const view = useLensView(lensId, versionId);
  const exposure = view.exposure;
  const { data: materials } = useMaterials(versionId);
  const { data: items } = useItems(versionId);
  const { data: itemIds } = useUexItemIds();
  // 051: a stash lens may expose sets — subjects with a name of their own
  const { data: stashSets } = useStashSets();
  const { data: listings } = useOwnListings(matcher ? username : null);
  // 071: what a UEX wish can craft is a line too, even with none held
  const wishes = useUexWishes();
  const { data: holdings } = useHoldings();
  const addFeed = useAddFeed();
  const removeFeed = useRemoveFeed();
  const updateFeed = useUpdateFeed();

  // ---- the matcher: listings ↔ lines, on the UEX lens only ----------
  const match = useMemo(() => {
    if (!matcher || !view.ready || !listings || !materials || !items || !holdings) return null;
    if (view.kind === 'items' && !wishes.ready) return null;
    const nameOf = new Map<string, string>();
    for (const m of materials) nameOf.set(m.uuid, m.name);
    for (const i of items) nameOf.set(i.uuid, i.name);
    const setNames = new Map((stashSets ?? []).map((s) => [s.id, s.name]));
    const lines: MatchLine[] = exposure.exposed.map((l) => ({
      key: lineKey(l.subjectUuid, l.quality, l.unit),
      subjectUuid: l.subjectUuid,
      quality: l.quality,
      unit: l.unit,
      name: nameOf.get(l.subjectUuid) ?? setNames.get(l.subjectUuid) ?? '',
      uexItemId: itemIds?.get(l.subjectUuid) ?? null,
      ...(setNames.has(l.subjectUuid) ? { set: true } : {}),
    }));
    // 067: held, but not on the lens (hidden by a rule, or reserved) —
    // a listing for it is tied and fed zero, so it goes out of stock
    // Each lens answers for its own kind of stock only — a Materials
    // lens for materials and gems, a Stash lens for gear — or the
    // Stash lens would take a material listing for "hidden" and zero it.
    const gems = new Set(items.filter((i) => i.commodity_uuid !== null).map((i) => i.uuid));
    const ownKind = (h: (typeof holdings)[number]) => {
      const gear = h.material_uuid === null && h.item_uuid !== null && !gems.has(h.item_uuid);
      return view.kind === 'items' ? gear : !gear;
    };
    const exposedKeys = new Set(lines.map((l) => l.key));
    const held = new Map<string, MatchLine>();
    for (const h of holdings) {
      if (!ownKind(h)) continue;
      const subjectUuid = h.material_uuid ?? h.item_uuid;
      if (!subjectUuid || h.quality === null || !(Number(h.quantity) > 0)) continue;
      const key = lineKey(subjectUuid, h.quality, h.unit);
      if (exposedKeys.has(key) || held.has(key)) continue;
      held.set(key, {
        key,
        subjectUuid,
        quality: h.quality,
        unit: h.unit,
        name: nameOf.get(subjectUuid) ?? '',
        uexItemId: itemIds?.get(subjectUuid) ?? null,
      });
    }
    // 071: an item (or a Stash set) a UEX wish can craft, with none of
    // it held or shown yet — its listing is tied like a held one (by
    // the UEX item id and the exact quality) and fed the craftable count
    if (view.kind === 'items') {
      for (const c of wishes.report.lines) {
        const key = lineKey(c.subjectUuid, c.quality, c.unit);
        if (exposedKeys.has(key) || held.has(key)) continue;
        held.set(key, {
          key,
          subjectUuid: c.subjectUuid,
          quality: c.quality,
          unit: c.unit,
          name: nameOf.get(c.subjectUuid) ?? '',
          uexItemId: itemIds?.get(c.subjectUuid) ?? null,
        });
      }
    }
    // feeds of every lens count: a listing is fed once, anywhere
    const m = matchListings(listings, lines, allFeeds, new Set(itemIds?.values() ?? []), [...held.values()]);
    // v4: a fed listing whose price, title or place moved on UEX
    // refreshes its row (the value floor reads the price from it)
    const byId = new Map(listings.map((l) => [l.id, l]));
    const refresh = allFeeds.flatMap((f) => {
      const l = byId.get(f.listing_id);
      const patch = l ? listingDrift(f, l) : null;
      return patch ? [{ id: f.id, patch }] : [];
    });
    return { ...m, refresh };
  }, [matcher, view.ready, listings, materials, items, itemIds, stashSets, exposure, allFeeds, holdings, view.kind, wishes.ready, wishes.report]);

  const matchSig = useMemo(
    () =>
      match && (match.add.length > 0 || match.prune.length > 0 || match.refresh.length > 0)
        ? JSON.stringify({ a: match.add.map((m) => [m.listing.id, m.line.key]), p: match.prune, r: match.refresh })
        : '',
    [match],
  );
  const lastMatch = useRef('');
  useEffect(() => {
    if (matchSig === '') {
      lastMatch.current = '';
      return;
    }
    if (matchSig === lastMatch.current || !match) return;
    const timer = window.setTimeout(async () => {
      lastMatch.current = matchSig;
      try {
        for (const m of match.add) {
          await addFeed.mutateAsync({
            lensId,
            subjectUuid: m.line.subjectUuid,
            quality: m.line.quality,
            unit: m.line.unit,
            listing: m.listing,
            measure: m.measure,
            auto: true,
          });
        }
        for (const id of match.prune) await removeFeed.mutateAsync(id);
        for (const r of match.refresh) await updateFeed.mutateAsync(r);
      } catch (e) {
        reportError(e, { kind: 'uex-feed-match' });
      }
    }, 1000);
    return () => window.clearTimeout(timer);
    // the mutations invalidate the feeds; the next pass sees them fed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchSig, lensId]);

  // ---- which feeds want a different integer than the row holds -------
  const { wanted } = useLensFeedWanted(lensId, feeds);
  const drifted = useMemo<Array<{ id: number; wanted: number; note: string | null; unpushed?: true }> | null>(() => {
    if (!wanted) return null;
    // the wanted list carries the feed's line shape; the push state is on the row
    const rowById = new Map(feeds.map((f) => [f.id, f]));
    return wanted.flatMap((w) => {
      // null = a boxes feed without box data: nothing honest to push
      if (w.wanted === null) return [];
      if (w.wanted === w.feed.wanted_stock && w.note === w.feed.location_note) {
        // the row already says so but UEX never heard it and never
        // refused it: the relay call was lost between the write and
        // the answer (a dropped fetch, a navigation). Nothing to
        // write — poke the relay again. Still no timers (038 H3):
        // the retry rides the next pass, a reload included.
        const row = rowById.get(w.feed.id);
        if (row && row.error === null && row.pushed_stock !== row.wanted_stock) {
          return [{ id: w.feed.id, wanted: w.wanted, note: w.note, unpushed: true as const }];
        }
        return [];
      }
      return [{ id: w.feed.id, wanted: w.wanted, note: w.note }];
    });
  }, [wanted, feeds]);

  // one write per distinct drift: a re-render before the refetch lands
  // (or a failed write) must not push the same numbers again — the
  // next real change makes a new signature, and a settled pass (no
  // drift) clears the memory so the same numbers can be wanted later
  const sig = useMemo(() => (drifted && drifted.length > 0 ? JSON.stringify(drifted) : ''), [drifted]);
  const lastSig = useRef('');
  useEffect(() => {
    if (sig === '') {
      lastSig.current = '';
      return;
    }
    if (sig === lastSig.current || !drifted) return;
    const timer = window.setTimeout(async () => {
      lastSig.current = sig;
      try {
        const toWrite = drifted.filter((d) => !d.unpushed).map(({ id, wanted, note }) => ({ id, wanted, note }));
        const written = toWrite.length > 0 ? await writeWanted(toWrite) : [];
        const ids = [...written, ...drifted.filter((d) => d.unpushed).map((d) => d.id)];
        for (const id of ids) {
          const a = await pushFeed(id);
          // a refused key pauses the account; the next pass sees it
          if (!a.ok && (a.status === 'invalid_secret_key' || a.status.startsWith('user_'))) {
            void qc.invalidateQueries({ queryKey: queryKeys.uexAccount(userId) });
          }
        }
      } catch (e) {
        reportError(e, { kind: 'uex-feed-sync' });
      } finally {
        // the relay wrote pushed_*/error; the refetch settles the drift
        void qc.invalidateQueries({ queryKey: queryKeys.uexFeeds(userId) });
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [sig, drifted, qc, userId]);

  return null;
}
