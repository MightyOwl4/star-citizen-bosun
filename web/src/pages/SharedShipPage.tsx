/**
 * The public ship view (feature 027d): what a share link shows —
 * hero, header, base stats, components — read-only, no account data
 * beyond what the owner shared. Anonymous by design; the shared_ship
 * RPC is the only thing it asks the backend for besides the public
 * catalog snapshot.
 */
import { useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import {
  useBlueprints,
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
import { heroImageCandidates } from '@/lib/heroImage';
import { loadoutView, type PortGroup } from '@/lib/loadout';
import { manufacturerShort } from '@/lib/manufacturers';
import { shipStatLines } from '@/lib/shipStats';
import { Loading } from '@/components/Loading/Loading';
import type { FleetLoadoutRow } from '@/lib/api/fleet';
import type { ItemPortRow } from '@/types/crafting';
import { HeroImage, SlotRow } from './ShipPage';
import styles from './ShipPage.module.scss';

const GROUP_LABEL: Record<PortGroup, string> = {
  core: 'Core', nav: 'Navigation', defence: 'Defence', offence: 'Weapons', utility: 'Utility', other: 'Other',
};

export function SharedShipPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: bundle, isPending } = useSharedShip(slug);
  const ship = bundle?.ship ?? null;
  const { data: vehicles = [] } = useVehicles(versionId);
  const vehicle = useMemo(
    () => vehicles.find((v) => v.uuid === ship?.vehicle_uuid),
    [vehicles, ship?.vehicle_uuid],
  );
  const { data: ports = [] } = useVehiclePorts(versionId, vehicle?.uuid ?? null);
  const { data: vstats = [] } = useVehicleStats(versionId, vehicle?.uuid ?? null);
  const { data: items = [] } = useItems(versionId);
  const { data: blueprints = [] } = useBlueprints(versionId);
  const { data: modifiers = [] } = useSlotModifiers(versionId);
  const { data: properties = [] } = useCraftingProperties(versionId);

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
  const holderUuids = useMemo(
    () => [
      ...ports.map((p) => p.equipped_item_uuid).filter((u): u is string => u !== null),
      ...loadout.map((l) => l.item_uuid),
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
      const props = craftedProps(e.item.uuid, e.item.type, e.quality, undefined, blueprints, modifiers, propNames);
      if (props.length > 0) by.set(v.slot.key, props);
    }
    return by;
  }, [views, blueprints, modifiers, propNames]);

  if (!version) return <p className={styles.hint}>No dataset synced yet.</p>;
  if (isPending) return <Loading label="loading ship …" />;
  if (!ship) {
    return (
      <p className={styles.hint}>
        This link has been revoked or never existed. <Link to="/">SC Bosun</Link>
      </p>
    );
  }

  const baseStats = shipStatLines(vehicle, vstats);
  const title = ship.name.trim();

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
          <span className={styles.sharedBy}>
            shared loadout{bundle?.owner ? ` by ${bundle.owner}` : ''}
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
    </div>
  );
}
