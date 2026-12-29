/**
 * The public ship view (feature 027d/e): what a share link shows —
 * hero, header, base stats, components — read-only, no account data
 * beyond what the owner shared, frozen at the owner's last snapshot
 * and resolved against the catalog version they shared with (the
 * visitor's own selection is ignored here). Anonymous by design; the
 * shared_ship RPC is the only thing it asks the backend for besides
 * the public catalog snapshot.
 */
import { useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import {
  useBlueprints,
  useBlueprintSlots,
  useCraftingProperties,
  useItemPortsFor,
  useItems,
  useSlotModifiers,
  useVehiclePorts,
  useVehicles,
  useVehicleStats,
} from '@/lib/api/crafting';
import { useSharedShip } from '@/lib/api/share';
import { craftedProps, type CraftedProp } from '@/lib/craftedProps';
import { shareWithoutVersion } from '@/lib/invariants';
import { reportInvariant } from '@/lib/report';
import { heroImageCandidates } from '@/lib/heroImage';
import { loadoutView, type PortGroup } from '@/lib/loadout';
import { manufacturerShort } from '@/lib/manufacturers';
import { shipStatLines } from '@/lib/shipStats';
import { Loading } from '@/components/Loading/Loading';
import type { FleetLoadoutRow } from '@/lib/api/fleet';
import type { ItemPortRow } from '@/types/crafting';
import { LoadInSpviewer } from '@/components/LoadInSpviewer/LoadInSpviewer';
import { buildHandover } from '@/lib/handover';
import { HeroImage, SlotRow } from './ShipPage';
import styles from './ShipPage.module.scss';

const GROUP_LABEL: Record<PortGroup, string> = {
  core: 'Core', nav: 'Navigation', defence: 'Defence', offence: 'Weapons', utility: 'Utility', other: 'Other',
};

export function SharedShipPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const { selected: fallbackVersion } = useGameVersion();
  const { data: answer, isPending } = useSharedShip(slug);
  const tombstone = answer?.revoked ? answer : null;
  const bundle = answer && !answer.revoked ? answer : null;
  // the pinned catalog wins; a snapshot without one (pre-027e) reads
  // against the visitor's selection like before
  const version = bundle?.game_version ?? fallbackVersion;
  const versionId = version?.id ?? null;
  const ship = bundle?.ship ?? null;
  useEffect(() => {
    if (!bundle) return;
    const b = shareWithoutVersion({ slug, hasVersion: bundle.game_version !== null });
    if (b) reportInvariant(b.name, { key: b.key, ...b.ctx });
  }, [bundle, slug]);
  const { data: vehicles = [] } = useVehicles(versionId);
  const vehicleUuid = ship?.vehicle_uuid ?? tombstone?.vehicle_uuid;
  const vehicle = useMemo(
    () => vehicles.find((v) => v.uuid === vehicleUuid),
    [vehicles, vehicleUuid],
  );
  const { data: ports = [] } = useVehiclePorts(versionId, vehicle?.uuid ?? null);
  const { data: vstats = [] } = useVehicleStats(versionId, vehicle?.uuid ?? null);
  const { data: items = [] } = useItems(versionId);
  const { data: blueprints = [] } = useBlueprints(versionId);
  const { data: modifiers = [] } = useSlotModifiers(versionId);
  const { data: properties = [] } = useCraftingProperties(versionId);
  const { data: blueprintSlots = [] } = useBlueprintSlots(versionId);

  const itemsByUuid = useMemo(() => new Map(items.map((i) => [i.uuid, i])), [items]);
  // a crafted (quality-carrying) row wears the stash look; the rest
  // are library parts — the sentinel holding id only picks the tag
  const loadout = useMemo<FleetLoadoutRow[]>(
    () =>
      (bundle?.loadout ?? []).map((l) => ({
        ship_id: '',
        slot_key: l.slot_key,
        item_uuid: l.item_uuid,
        holding_id: l.quality !== null ? -1 : null,
        quality: l.quality,
        updated_at: '',
      })),
    [bundle],
  );
  // the frozen slot mix per slot key — the same shape ShipPage feeds
  // craftedProps from holding_slot_qualities
  const mixByKey = useMemo(() => {
    const by = new Map<string, Map<number, number>>();
    for (const l of bundle?.loadout ?? []) {
      if (!l.slots?.length) continue;
      by.set(l.slot_key, new Map(l.slots.map((s) => [s.ordinal, s.quality])));
    }
    return by;
  }, [bundle]);
  const holderUuids = useMemo(
    () => [
      ...ports.map((p) => p.equipped_item_uuid).filter((u): u is string => u !== null),
      ...loadout.map((l) => l.item_uuid).filter((u): u is string => u !== null),
    ],
    [ports, loadout],
  );
  const { data: itemPorts = [] } = useItemPortsFor(versionId, holderUuids);
  const itemPortsByItem = useMemo(() => {
    const by = new Map<string, ItemPortRow[]>();
    for (const ip of itemPorts) by.set(ip.item_uuid, [...(by.get(ip.item_uuid) ?? []), ip]);
    return by;
  }, [itemPorts]);
  const views = useMemo(
    () => loadoutView(ports, loadout, itemsByUuid, itemPortsByItem),
    [ports, loadout, itemsByUuid, itemPortsByItem],
  );
  const propNames = useMemo(
    () => new Map(properties.map((p) => [p.key, p.name ?? p.key])),
    [properties],
  );
  const craftedByKey = useMemo(() => {
    const by = new Map<string, CraftedProp[]>();
    for (const v of views) {
      const e = v.equipped;
      if (!e || e.source !== 'stash' || !e.item) continue;
      const mix = mixByKey.get(v.slot.key);
      const props = craftedProps(e.item.uuid, e.item.type, e.quality, mix, blueprints, modifiers, propNames);
      if (props.length > 0) by.set(v.slot.key, props);
    }
    return by;
  }, [views, mixByKey, blueprints, modifiers, propNames]);

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;
  if (isPending) return <Loading label="loading ship …" />;
  if (tombstone) {
    return (
      <p className={styles.hint}>
        This {vehicle?.name ?? 'ship'} loadout is no longer shared. <Link to="/">SC Bosun</Link>
      </p>
    );
  }
  if (!ship) {
    return (
      <p className={styles.hint}>
        There is no shared loadout at this link. <Link to="/">SC Bosun</Link>
      </p>
    );
  }

  const baseStats = shipStatLines(vehicle, vstats);
  const title = ship.name.trim();
  const snapshotAt = bundle?.snapshot_at
    ? new Date(bundle.snapshot_at).toLocaleDateString('en-GB', { dateStyle: 'medium' })
    : null;
  const pinned = bundle?.game_version;

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        {vehicle?.image_url ? (
          <HeroImage candidates={heroImageCandidates(vehicle.image_url)} />
        ) : (
          <div className={styles.heroEmpty} />
        )}
        <div className={styles.heroFade} />
      </div>

      <header className={styles.head}>
        <div className={styles.headText}>
          <h2 className={styles.model}>
            {vehicle?.name ?? '(vehicle not in this dataset)'}
            {title && <span className={styles.title}>{title}</span>}
          </h2>
          {vehicle && (
            <p className={styles.meta} title={vehicle.manufacturer_name ?? undefined}>
              {[
                manufacturerShort(vehicle.manufacturer_code, vehicle.manufacturer_name),
                vehicle.role,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
        <div className={styles.actions}>
          <LoadInSpviewer
            className={styles.ghostBtn}
            build={() =>
              buildHandover({
                // a shared ship has no id of its own here: the link stands for it
                ship: { id: `share:${slug}`, name: ship.name },
                vehicle: vehicle ?? null,
                views,
                ports,
                mixBySlotKey: mixByKey,
                blueprints,
                blueprintSlots,
              })
            }
          />
          <span className={styles.sharedBy}>
            shared loadout{bundle?.owner ? ` by ${bundle.owner}` : ''}
            {snapshotAt && (
              <span
                className={styles.snapshotMeta}
                title={pinned ? `resolved against the ${pinned.channel} ${pinned.build} catalog` : undefined}
              >
                snapshot {snapshotAt}{pinned ? ` · ${pinned.channel} ${pinned.build}` : ''}
              </span>
            )}
          </span>
        </div>
      </header>

      <div className={styles.columns}>
        <section className={styles.panel}>
          <h3 className={styles.sectionTitle}>Base stats</h3>
          <dl className={styles.stats}>
            {baseStats.map(([k, v]) => (
              <div key={k} className={styles.stat}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className={styles.panel}>
          <h3 className={styles.sectionTitle}>Components</h3>
          {views.map((v, i) => {
            const labelOf = (g: PortGroup): string | null =>
              g === 'offence' || g === 'utility' ? GROUP_LABEL[g] : null;
            const group = v.slot.group;
            const newGroup =
              i > 0 && labelOf(group) !== null && labelOf(views[i - 1].slot.group) !== labelOf(group);
            return (
              <div key={v.slot.key}>
                {newGroup && <h4 className={styles.groupLabel}>{labelOf(group)}</h4>}
                <SlotRow view={v} crafted={craftedByKey.get(v.slot.key) ?? []} blocked={null} readOnly />
              </div>
            );
          })}
        </section>
      </div>

      <p className={styles.shareFoot}>
        a <Link to="/">SC Bosun</Link> loadout — user-shared content —{' '}
        <a href="https://discord.gg/T8fceZxsze" target="_blank" rel="noreferrer">
          report misuse
        </a>
      </p>
    </div>
  );
}
