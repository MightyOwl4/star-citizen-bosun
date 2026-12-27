// "my …" tools (spec 055): the signed-in player's own ledger, with
// names joined from the Catalog. Registered only when the request
// carries a connection token. Read-only by construction — see ledger.ts.
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { BuildRef, Catalog } from './catalog.ts';
import { matchScore } from './domain.ts';
import {
  LedgerError,
  type FleetSection,
  type HistorySection,
  type Ledger,
  type LockerSection,
  type MaterialsSection,
  type BlueprintsSection, type PresetsSection,
  type WishlistSection,
} from './ledger.ts';
import { buildStamp } from './tools.ts';
import { guarded, MAX_TEXT, MAX_TIMESTAMP } from './guard.ts';

const round3 = (x: number) => Math.round(x * 1000) / 1000;

async function names(catalog: Catalog, build: BuildRef) {
  const [materials, items, locations, vehicles, blueprints] = await Promise.all([
    catalog.materials(build),
    catalog.items(build),
    catalog.locations(build),
    catalog.vehicles(build),
    catalog.blueprints(build),
  ]);
  const material = new Map(materials.map((m) => [m.uuid, m.name]));
  const item = new Map(items.map((i) => [i.uuid, i.name]));
  const location = new Map(locations.map((l) => [l.uuid, l.name]));
  const vehicle = new Map(vehicles.map((v) => [v.uuid, v.name]));
  const blueprintItem = new Map(blueprints.map((b) => [b.uuid, b.output_item_uuid]));
  const unknown = (uuid: string | null | undefined) => (uuid ? `unknown (${uuid.slice(0, 8)})` : null);
  return {
    material: (u: string | null | undefined) => (u && material.get(u)) || unknown(u),
    item: (u: string | null | undefined) => (u && item.get(u)) || unknown(u),
    subject: (m: string | null, i: string | null) =>
      m ? (material.get(m) ?? unknown(m)) : (i && item.get(i)) || unknown(i),
    location: (u: string | null | undefined) => (u && location.get(u)) || unknown(u),
    vehicle: (u: string | null | undefined) => (u && vehicle.get(u)) || unknown(u),
    blueprint: (u: string) => {
      const out = blueprintItem.get(u);
      return (out && item.get(out)) || unknown(u);
    },
  };
}

/** Where the unlocking missions of a blueprint are listed. */
const SCMDB_URL = 'https://scmdb.net';

const LEDGER_NOTES = [
  "This is the player's own record in Bosun, as they last updated it — it can lag the game.",
  'Quality is the exact 0–1000 value; null means the player recorded none.',
];

export const ledgerImpls = {
  async my_materials(
    catalog: Catalog,
    ledger: Ledger,
    args: { subject?: string; location?: string; min_quality?: number; detail?: boolean } = {},
  ) {
    const build = await catalog.resolveBuild();
    const [data, n] = await Promise.all([ledger.read<MaterialsSection>('materials'), names(catalog, build)]);
    const boxesBy = new Map<number, string[]>();
    for (const b of data.boxes) {
      const label = `${b.count}× ${b.capacity_scu} SCU box${b.fill_scu < b.capacity_scu ? ` (filled ${b.fill_scu})` : ''}`;
      boxesBy.set(b.holding_id, [...(boxesBy.get(b.holding_id) ?? []), label]);
    }
    const rows = data.holdings
      .map((h) => ({
        name: n.subject(h.material_uuid, h.item_uuid) ?? 'unknown',
        kind: h.material_uuid ? ('material' as const) : ('item' as const),
        location: n.location(h.location_uuid) ?? 'unknown',
        quality: h.quality,
        quantity: h.quantity,
        unit: h.unit,
        ...(boxesBy.has(h.id) ? { boxes: boxesBy.get(h.id) } : {}),
        updated_at: h.updated_at.slice(0, 10),
      }))
      .filter(
        (r) =>
          (!args.subject || matchScore(r.name, args.subject) > 0) &&
          (!args.location || matchScore(r.location, args.location) > 0) &&
          (args.min_quality === undefined || (r.quality ?? -1) >= args.min_quality),
      );
    const filtered = Boolean(args.subject || args.location || args.min_quality !== undefined);
    const head = {
      catalog_build: buildStamp(build),
      holdings: rows.length,
      ...(data.truncated ? { truncated: 'the ledger is larger than one read returns — filter by subject or location' } : {}),
    };
    const notes = [
      ...LEDGER_NOTES,
      'Quantities are what is held. Wishlist reservations and lens locks are NOT subtracted here — do not call a quantity "free" or "spare" without checking my_wishlist.',
    ];
    const DETAIL_CAP = 200;
    if (filtered || args.detail) {
      rows.sort((a, b) => a.name.localeCompare(b.name) || (b.quality ?? -1) - (a.quality ?? -1));
      return {
        ...head,
        rows: rows.slice(0, DETAIL_CAP),
        ...(rows.length > DETAIL_CAP ? { rows_cut: `showing ${DETAIL_CAP} of ${rows.length} — narrow the filter` } : {}),
        notes,
      };
    }
    // the whole ledger: one line per subject, never the raw rows
    const by = new Map<string, { name: string; kind: string; unit: string; total: number; qmin: number | null; qmax: number | null; places: Set<string> }>();
    for (const r of rows) {
      const key = `${r.kind}|${r.name}`;
      let s = by.get(key);
      if (!s) by.set(key, (s = { name: r.name, kind: r.kind, unit: r.unit, total: 0, qmin: null, qmax: null, places: new Set() }));
      s.total += Number(r.quantity);
      if (r.quality !== null) {
        s.qmin = s.qmin === null ? r.quality : Math.min(s.qmin, r.quality);
        s.qmax = s.qmax === null ? r.quality : Math.max(s.qmax, r.quality);
      }
      s.places.add(r.location);
    }
    const summary = [...by.values()]
      .sort((a, b) => a.kind.localeCompare(b.kind) * -1 || a.name.localeCompare(b.name))
      .map((s) => ({
        name: s.name,
        kind: s.kind,
        total: round3(s.total),
        unit: s.unit,
        quality: s.qmin === null ? null : s.qmin === s.qmax ? `${s.qmin}` : `${s.qmin}–${s.qmax}`,
        places: s.places.size,
      }));
    return {
      ...head,
      subjects: summary.length,
      summary,
      hint: 'One line per material or item. Pass subject / location / min_quality for the rows behind a line (exact qualities, places, boxes).',
      notes,
    };
  },

  async my_wishlist(catalog: Catalog, ledger: Ledger, args: { include_archived?: boolean } = {}) {
    const build = await catalog.resolveBuild();
    const [w, p, n] = await Promise.all([
      ledger.read<WishlistSection>('wishlist'),
      ledger.read<PresetsSection>('presets'),
      names(catalog, build),
    ]);
    const preset = new Map(p.presets.map((x) => [x.id, x]));
    const valuesBy = new Map<number, PresetsSection['values']>();
    for (const v of p.values) valuesBy.set(v.preset_id, [...(valuesBy.get(v.preset_id) ?? []), v]);
    const offsets = new Map<number, number>();
    for (const o of w.offsets) offsets.set(o.entry_id, (offsets.get(o.entry_id) ?? 0) + 1);
    const TIER = ['high', 'normal', 'low'];
    const entries = w.entries
      .filter((e) => args.include_archived || !e.archived_at)
      .map((e) => ({
        item: n.blueprint(e.blueprint_uuid),
        blueprint_uuid: e.blueprint_uuid,
        wanted: e.count,
        crafted: e.crafted_count,
        remaining: Math.max(0, e.count - e.crafted_count),
        priority: TIER[e.tier] ?? e.tier,
        position: e.position,
        ...(e.preset_id && preset.has(e.preset_id)
          ? {
              preset: preset.get(e.preset_id)?.name,
              slot_qualities: (valuesBy.get(e.preset_id) ?? []).map((v) =>
                v.quality_max !== null && v.quality_max !== v.quality ? `${v.quality}–${v.quality_max}` : v.quality,
              ),
            }
          : {}),
        ...(offsets.has(e.id) ? { material_priority_overrides: offsets.get(e.id) } : {}),
        ...(e.set_group ? { part_of_a_set: true } : {}),
        ...(e.archived_at ? { archived: e.archived_at.slice(0, 10) } : {}),
      }));
    return {
      catalog_build: buildStamp(build),
      entries,
      notes: [
        'Order is priority, then position: earlier entries claim stock first.',
        'slot_qualities are the per-slot input qualities the player wants, in slot order (get_blueprint names the slots).',
        'For what an entry needs: crafting_cost / get_blueprint. Bosun\'s own shortfall arithmetic is not exposed here yet — compare against my_materials by hand and say it is an estimate.',
      ],
    };
  },

  async my_fleet(catalog: Catalog, ledger: Ledger) {
    const build = await catalog.resolveBuild();
    const [f, n] = await Promise.all([ledger.read<FleetSection>('fleet'), names(catalog, build)]);
    const by = new Map<string, FleetSection['loadout']>();
    for (const l of f.loadout) by.set(l.ship_id, [...(by.get(l.ship_id) ?? []), l]);
    return {
      catalog_build: buildStamp(build),
      ships: f.ships.map((s) => ({
        model: n.vehicle(s.vehicle_uuid),
        ...(s.name ? { name: s.name } : {}),
        ...(s.group_label ? { group: s.group_label } : {}),
        changed_from_stock: (by.get(s.id) ?? []).map((l) => ({
          slot: l.slot_key,
          item: n.item(l.item_uuid),
          quality: l.quality,
          from_stash: l.holding_id !== null,
        })),
      })),
      notes: [
        'changed_from_stock lists only ports the player changed in Bosun; every other port carries the stock component (ship_ports).',
        'slot is the port position in the hull\'s port list; ship_ports + fitting_candidates give the options for a port.',
        ...LEDGER_NOTES,
      ],
    };
  },

  async my_locker(catalog: Catalog, ledger: Ledger) {
    const build = await catalog.resolveBuild();
    const [l, n] = await Promise.all([ledger.read<LockerSection>('locker'), names(catalog, build)]);
    return {
      catalog_build: buildStamp(build),
      kits: l.kits.map((k) => ({
        name: k.name,
        location: n.location(k.location_uuid),
        slots: l.slots
          .filter((s) => s.kit_id === k.id && s.item_uuid)
          .map((s) => ({ slot: s.slot_key, item: n.item(s.item_uuid), quality: s.quality })),
      })),
      sets: l.sets.map((s) => ({
        name: s.name,
        pieces: l.set_pieces.filter((p) => p.set_id === s.id).map((p) => ({ item: n.item(p.item_uuid), quality: p.quality })),
      })),
      notes: ['A kit or a set is a LIST, never a claim: it reserves no stock.', ...LEDGER_NOTES],
    };
  },

  async my_presets(catalog: Catalog, ledger: Ledger, args: { item?: string } = {}) {
    const build = await catalog.resolveBuild();
    const [p, n] = await Promise.all([ledger.read<PresetsSection>('presets'), names(catalog, build)]);
    const presets = p.presets
      .map((x) => ({
        item: n.item(x.item_uuid) ?? 'unknown',
        name: x.name,
        default: x.is_default,
        ...(x.mode ? { mode: x.mode } : {}),
        slot_qualities: p.values
          .filter((v) => v.preset_id === x.id)
          .sort((a, b) => a.ordinal - b.ordinal)
          .map((v) => (v.quality_max !== null && v.quality_max !== v.quality ? `${v.quality}–${v.quality_max}` : v.quality)),
      }))
      .filter((x) => !args.item || matchScore(x.item, args.item) > 0);
    return {
      catalog_build: buildStamp(build),
      presets,
      notes: ['slot_qualities are in slot order (get_blueprint names the slots); feed them to craft_outcome for the result.'],
    };
  },

  /** Have / not have, per blueprint. "Have" = unlocked for everyone by
   * default, or marked owned by the player. Nothing else about the
   * player is read. */
  async my_blueprints(catalog: Catalog, ledger: Ledger, args: { items?: string[] } = {}) {
    const build = await catalog.resolveBuild();
    const [b, blueprints, items] = await Promise.all([
      ledger.read<BlueprintsSection>('blueprints'),
      catalog.blueprints(build),
      catalog.items(build),
    ]);
    const owned = new Set(b.owned);
    const itemName = new Map(items.map((i) => [i.uuid, i.name]));
    const row = (bp: (typeof blueprints)[number]) => {
      const marked = owned.has(bp.uuid);
      const have = marked || bp.is_available_by_default;
      return {
        item: itemName.get(bp.output_item_uuid) ?? `unknown (${bp.uuid.slice(0, 8)})`,
        have,
        ...(have
          ? { because: bp.is_available_by_default ? 'unlocked for everyone by default' : 'marked as owned in Bosun' }
          : {
              how_to_get: (() => {
                // 073: the state from the game's reward pools; a snapshot
                // written before it has only the mission count
                const state =
                  bp.source_state ?? ((bp.unlocking_missions_count ?? 0) > 0 ? 'now' : 'none');
                if (state === 'now') {
                  return bp.unlocking_missions_count && bp.unlocking_missions_count > 0
                    ? `${bp.unlocking_missions_count} mission(s) award this blueprint — which ones: ${SCMDB_URL}`
                    : `given by something in the game today — which mission or trade: ${SCMDB_URL}`;
                }
                if (state === 'earlier') {
                  return 'given earlier (a past event or reward): no current mission awards it, so it cannot be earned today';
                }
                return 'no known source: nothing in the game gives this blueprint, so it is not something to earn';
              })(),
            }),
      };
    };
    const notes = [
      '"have" means: unlocked for everyone by default, or marked as owned by the player in Bosun (Crafting library; the marks can mirror their scmdb.net selection). Bosun cannot see the game account.',
      ...(owned.size === 0
        ? ['The player has marked NO blueprint as owned, so have: false proves nothing here — ask them which blueprints they own before ruling a craft out.']
        : ['A blueprint with have: false cannot be crafted by this player today: do not propose it as something to craft now — name it as a blueprint to earn, with how_to_get. When how_to_get says it cannot be earned today or has no known source, it is NOT something to earn either: say that, and that buying the crafted item is the way.']),
    ];
    if (args.items && args.items.length > 0) {
      const checked = args.items.map((q) => {
        const matches = blueprints
          .map((bp) => ({ bp, score: matchScore(itemName.get(bp.output_item_uuid) ?? '', q) }))
          .filter((m) => m.score > 0)
          .sort((x, y) => y.score - x.score)
          .slice(0, 8)
          .map((m) => row(m.bp));
        return matches.length > 0 ? { query: q, blueprints: matches } : { query: q, blueprints: [], note: 'no craftable item of that name in this build' };
      });
      return { catalog_build: buildStamp(build), marked_owned: owned.size, checked, notes };
    }
    const mine = blueprints.filter((bp) => owned.has(bp.uuid)).map((bp) => itemName.get(bp.output_item_uuid) ?? `unknown (${bp.uuid.slice(0, 8)})`).sort();
    return {
      catalog_build: buildStamp(build),
      marked_owned: owned.size,
      owned: mine,
      ...(mine.length < owned.size ? { not_in_this_build: owned.size - mine.length } : {}),
      unlocked_by_default: blueprints.filter((bp) => bp.is_available_by_default).length,
      notes: [...notes, 'Pass items: [names] to check specific blueprints, including how to get the ones not held.'],
    };
  },

  async my_history(catalog: Catalog, ledger: Ledger, args: { limit?: number; before?: string } = {}) {
    const build = await catalog.resolveBuild();
    const [h, n] = await Promise.all([
      ledger.read<HistorySection>('history', { ...(args.limit ? { limit: args.limit } : {}), ...(args.before ? { before: args.before } : {}) }),
      names(catalog, build),
    ]);
    const line = (l: { material_uuid: string | null; item_uuid: string | null; quality: number | null; quantity: number; unit: string }) => ({
      name: n.subject(l.material_uuid, l.item_uuid),
      quality: l.quality,
      quantity: l.quantity,
      unit: l.unit,
    });
    return {
      catalog_build: buildStamp(build),
      crafts: h.crafts.map((c) => ({ item: n.item(c.item_uuid), quality: c.quality, at: c.crafted_at, location: n.location(c.location_uuid) })),
      refinery_orders: h.refinery_orders.map((o) => ({
        order: o.order_number,
        status: o.status,
        location: n.location(o.location_uuid),
        captured_at: o.captured_at,
        eta: o.eta,
        yields: h.refinery_yields
          .filter((y) => y.order_id === o.id)
          .map((y) => ({ material: n.material(y.material_uuid), quality: y.quality, scu: y.yield_cscu / 100 })),
      })),
      trades: h.trades.map((t) => ({
        direction: t.direction,
        via: t.facility,
        at: t.traded_at,
        location: n.location(t.location_uuid),
        lines: h.trade_lines
          .filter((l) => l.trade_id === t.id)
          .map((l) => ({ ...line(l), unit_price: l.unit_price, amount: l.amount })),
      })),
      transits: h.transits.map((t) => ({
        means: t.means,
        status: t.status,
        from: n.location(t.origin_uuid),
        to: n.location(t.destination_uuid),
        started_at: t.started_at,
        ended_at: t.ended_at,
        cargo: h.transit_cargo.filter((c) => c.transit_id === t.id).map(line),
      })),
      page: `newest first, up to ${h.limit} of each kind; pass before=<oldest timestamp shown> for older`,
      notes: ['Other players are never named here.', 'Prices are aUEC.'],
    };
  },
};

/** Run a ledger tool; a dead connection answers in words, not a stack
 * (and not as an error: the client should read the sentence). Any other
 * failure gets the fixed sentence of guard.ts. */
function answer(tool: string, fn: () => Promise<unknown>) {
  return guarded(tool, () =>
    fn().catch((e: unknown) => {
      if (e instanceof LedgerError) return { error: e.message };
      throw e;
    }),
  );
}

export function registerLedgerTools(server: McpServer, catalog: Catalog, ledger: Ledger): void {
  server.tool(
    'my_materials',
    "The signed-in player's own Materials and Stash in Bosun. With no arguments: one summary line per material or item (total, quality range, number of places). With subject / location / min_quality: the rows behind it — exact quality, place, quantity, boxes.",
    {
      subject: z.string().max(MAX_TEXT).optional().describe('Material or item name fragment, e.g. "iron"'),
      location: z.string().max(MAX_TEXT).optional().describe('Location name fragment'),
      min_quality: z.number().int().min(0).max(1000).optional(),
      detail: z.boolean().optional().describe('Rows instead of the summary, unfiltered (capped)'),
    },
    (args) => answer('my_materials', () => ledgerImpls.my_materials(catalog, ledger, args)),
  );
  server.tool(
    'my_wishlist',
    "The player's crafting wishlist in priority order: item, how many wanted and already crafted, the preset's per-slot qualities.",
    { include_archived: z.boolean().optional() },
    (args) => answer('my_wishlist', () => ledgerImpls.my_wishlist(catalog, ledger, args)),
  );
  server.tool(
    'my_fleet',
    "The player's ships, with the components they changed from stock on each.",
    {},
    () => answer('my_fleet', () => ledgerImpls.my_fleet(catalog, ledger)),
  );
  server.tool(
    'my_locker',
    "The player's gear kits (worn loadout and named kits, per location) and Stash sets.",
    {},
    () => answer('my_locker', () => ledgerImpls.my_locker(catalog, ledger)),
  );
  server.tool(
    'my_presets',
    "The player's saved craft presets: the per-slot input qualities they chose for an item.",
    { item: z.string().max(MAX_TEXT).optional().describe('Item name fragment') },
    (args) => answer('my_presets', () => ledgerImpls.my_presets(catalog, ledger, args)),
  );
  server.tool(
    'my_blueprints',
    'Which blueprints the player HAS (unlocked by default, or marked owned in Bosun) — check before proposing any craft. With items: have / not have per named item, and for the ones not held how many missions award the blueprint and where to look them up. Without: the list of blueprints marked owned.',
    { items: z.array(z.string().max(MAX_TEXT)).max(30).optional().describe('Item names (or fragments) whose blueprints to check, e.g. ["Genoa", "Durango"]') },
    (args) => answer('my_blueprints', () => ledgerImpls.my_blueprints(catalog, ledger, args)),
  );
  server.tool(
    'my_history',
    "The player's recent crafts, refinery orders, trades and transits, newest first.",
    {
      limit: z.number().int().min(1).max(200).optional().describe('Per kind; default 50'),
      before: z.string().max(MAX_TIMESTAMP).optional().describe('ISO timestamp — only entries older than this'),
    },
    (args) => answer('my_history', () => ledgerImpls.my_history(catalog, ledger, args)),
  );
}
