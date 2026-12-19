/**
 * One player's data, copied from one database into another — in
 * practice the owner's own account, production → dev, so the dev site
 * shows a real dataset without ever pointing a local build at
 * production (066, audit F-16: that is what the localhost entry on
 * production's sign-in list was for).
 *
 * Nothing here names a table's columns. The layout is read from the
 * target's catalogue, so a new table or column travels the day its
 * migration lands:
 *   - a table with a `user_id` column holds the player's rows;
 *   - a table without one that points at such a table (boxes at a
 *     holding, rules at a lens) holds their children;
 *   - a generated key gets a new value on the target and everything
 *     that pointed at the old one is repointed; uuid keys and natural
 *     keys travel as they are.
 * A foreign key the plan cannot place stops the run before anything is
 * read — better loud than a quiet half copy.
 *
 * What never travels (NEVER below): credentials and anything that
 * acts on the outside world or on other people — connection tokens,
 * the UEX key and its stock feeds, the SCMDB link, public share links,
 * organisations.
 *
 * The source is read in one read-only snapshot. On the target the
 * player's rows are removed and replaced in ONE transaction, with
 * triggers off (the copy is a restore, not a series of edits: no audit
 * rows, no caps), then every foreign key of the copied rows is
 * checked. A rehearsal does all of it and rolls back.
 */
import type pg from 'pg';

/** tables that are never copied and never cleared on the target */
const NEVER: RegExp[] = [
  /^_migrations$/,
  /^users$/, // the target account is the one that signed in there
  /^orgs$/,
  /^org_/, // other people's stock and promises
  /^mcp_/, // connection tokens
  /^uex_/, // the encrypted UEX key, and feeds that push stock to UEX
  /^integrations$/, // the SCMDB link is a credential
  /^integration_events$/,
  /^lens_shares$/, // public links: slugs are keys, and live ones re-publish
  /^fleet_share$/,
];

/**
 * References the catalogue does not know: a bigint that points at one
 * of several tables, named by a kind column beside it.
 */
const SOFT: Record<string, { column: string; kind: string; tables: Record<string, string> }> = {
  holding_changes: {
    column: 'ref_id',
    kind: 'ref_kind',
    tables: { trade: 'trades', transit: 'transits', craft: 'craft_log' },
  },
};

const CHUNK = 500;

export interface TransferOptions {
  /** the player's id on the source */
  sourceUser: string;
  /** the same player's id on the target */
  targetUser: string;
  /** false: do everything, then roll back */
  apply: boolean;
}

export interface TableReport {
  table: string;
  /** rows of the player's that were on the target before */
  removed: number;
  copied: number;
  /** rows left behind: they point at something that does not travel */
  skipped: number;
}

export interface TransferReport {
  applied: boolean;
  tables: TableReport[];
  never: string[];
}

interface Fk {
  table: string;
  ref: string;
  cols: string[];
  refcols: string[];
}

interface Table {
  name: string;
  /** insertable columns, in order */
  cols: string[];
  pk: string[];
  /** the sequence behind a single generated key column, when there is one */
  seq: string | null;
  fks: Fk[];
  root: boolean;
  /** a child's link to the table that owns it */
  owner: { col: string; ref: string; refcol: string } | null;
}

type Row = Record<string, unknown>;

const id = (name: string) => `"${name.replaceAll('"', '""')}"`;
const never = (name: string) => NEVER.some((re) => re.test(name));

// A number that JavaScript cannot hold exactly stays the text it was:
// read back verbatim, written back verbatim.
const J = JSON as unknown as {
  rawJSON(text: string): unknown;
  parse(text: string, reviver: (key: string, value: unknown, context?: { source?: string }) => unknown): unknown;
};
const parseRow = (text: string): Row =>
  J.parse(text, (_key, value, context) =>
    typeof value === 'number' && context?.source !== undefined && String(value) !== context.source
      ? J.rawJSON(context.source)
      : value,
  ) as Row;
const keyOf = (value: unknown): string =>
  typeof value === 'object' && value !== null && 'rawJSON' in value
    ? String((value as { rawJSON: string }).rawJSON)
    : String(value);

async function readLayout(db: pg.ClientBase): Promise<Map<string, Table>> {
  const cols = await db.query<{ t: string; col: string; gen: boolean; seq: string | null }>(`
    select c.relname::text as t, a.attname::text as col, a.attgenerated <> '' as gen,
           pg_get_serial_sequence(format('public.%I', c.relname), a.attname::text) as seq
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
     order by c.relname, a.attnum`);
  const pks = await db.query<{ t: string; cols: string[] }>(`
    select c.relname::text as t,
           (select array_agg(a.attname::text order by k.ord)
              from unnest(co.conkey) with ordinality k(n, ord)
              join pg_attribute a on a.attrelid = co.conrelid and a.attnum = k.n) as cols
      from pg_constraint co
      join pg_class c on c.oid = co.conrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and co.contype = 'p'`);
  const fks = await db.query<Fk>(`
    select c.relname::text as "table", rf.relname::text as ref,
           (select array_agg(a.attname::text order by k.ord)
              from unnest(co.conkey) with ordinality k(n, ord)
              join pg_attribute a on a.attrelid = co.conrelid and a.attnum = k.n) as cols,
           (select array_agg(a.attname::text order by k.ord)
              from unnest(co.confkey) with ordinality k(n, ord)
              join pg_attribute a on a.attrelid = co.confrelid and a.attnum = k.n) as refcols
      from pg_constraint co
      join pg_class c on c.oid = co.conrelid
      join pg_class rf on rf.oid = co.confrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and co.contype = 'f'
     order by c.relname, co.conname`);

  type Seen = { cols: string[]; seqs: Map<string, string>; hasUser: boolean };
  const all = new Map<string, Seen>();
  for (const r of cols.rows) {
    const t: Seen = all.get(r.t) ?? { cols: [], seqs: new Map(), hasUser: false };
    if (!r.gen) t.cols.push(r.col);
    if (r.seq) t.seqs.set(r.col, r.seq);
    if (r.col === 'user_id') t.hasUser = true;
    all.set(r.t, t);
  }
  const pkOf = new Map(pks.rows.map((r) => [r.t, r.cols]));

  const plan = new Map<string, Table>();
  const add = (name: string, root: boolean, owner: Table['owner']) => {
    const t = all.get(name)!;
    const pk: string[] = pkOf.get(name) ?? [];
    plan.set(name, {
      name,
      cols: t.cols,
      pk,
      seq: pk.length === 1 ? (t.seqs.get(pk[0]) ?? null) : null,
      fks: fks.rows.filter((f) => f.table === name),
      root,
      owner,
    });
  };
  for (const [name, t] of all) if (t.hasUser && !never(name)) add(name, true, null);
  // children, and their children: a table with no user column that
  // points at a table already in the plan — by a key column first
  for (let grew = true; grew; ) {
    grew = false;
    for (const [name, t] of all) {
      if (plan.has(name) || never(name) || t.hasUser) continue;
      const pk: string[] = pkOf.get(name) ?? [];
      const links = fks.rows
        .filter((f) => f.table === name && f.cols.length === 1 && plan.has(f.ref))
        .sort((a, b) => Number(pk.includes(b.cols[0])) - Number(pk.includes(a.cols[0])));
      if (links.length === 0) continue;
      add(name, false, { col: links[0].cols[0], ref: links[0].ref, refcol: links[0].refcols[0] });
      grew = true;
    }
  }
  // every reference of a planned table must be one the copy can place
  for (const t of plan.values()) {
    for (const f of t.fks) {
      if (f.ref === 'users' || plan.has(f.ref) || never(f.ref)) continue;
      throw new Error(
        `[transfer] ${t.name}.${f.cols.join('+')} points at ${f.ref}, which this copy does not know how to carry — teach transferUserData before running it`,
      );
    }
    const soft = SOFT[t.name];
    if (soft) {
      for (const ref of Object.values(soft.tables)) {
        if (!plan.has(ref)) throw new Error(`[transfer] ${t.name}.${soft.column} names ${ref}, which is not in the plan`);
      }
    }
  }
  return plan;
}

/** parents before children */
function ordered(plan: Map<string, Table>): Table[] {
  const after = new Map<string, Set<string>>();
  for (const t of plan.values()) {
    const deps = new Set<string>();
    for (const f of t.fks) if (plan.has(f.ref) && f.ref !== t.name) deps.add(f.ref);
    for (const ref of Object.values(SOFT[t.name]?.tables ?? {})) deps.add(ref);
    after.set(t.name, deps);
  }
  const out: Table[] = [];
  const done = new Set<string>();
  while (out.length < plan.size) {
    const ready = [...plan.values()]
      .filter((t) => !done.has(t.name) && [...after.get(t.name)!].every((d) => done.has(d)))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (ready.length === 0) throw new Error('[transfer] the tables point at each other in a circle');
    for (const t of ready) {
      out.push(t);
      done.add(t.name);
    }
  }
  return out;
}

/** "this row is the player's", for the table under `alias`; the player is $1 */
function mine(plan: Map<string, Table>, t: Table, alias: string, depth = 0): string {
  if (t.root) return `${alias}.user_id = $1`;
  const parent = plan.get(t.owner!.ref)!;
  const p = `p${depth}`;
  return `${alias}.${id(t.owner!.col)} in (select ${p}.${id(t.owner!.refcol)} from public.${id(parent.name)} ${p} where ${mine(plan, parent, p, depth + 1)})`;
}

const signature = (plan: Map<string, Table>) =>
  JSON.stringify([...plan.values()].map((t) => [t.name, t.cols, t.pk, t.seq !== null]).sort());

export async function transferUserData(
  source: pg.Pool,
  target: pg.Pool,
  opts: TransferOptions,
): Promise<TransferReport> {
  const src = await source.connect();
  const dst = await target.connect();
  try {
    await src.query('begin transaction isolation level repeatable read read only');
    await dst.query('begin');

    const plan = await readLayout(dst);
    if (signature(await readLayout(src)) !== signature(plan)) {
      throw new Error('[transfer] the two databases do not have the same tables and columns — apply the migrations to both first');
    }
    for (const [db, user, label] of [[src, opts.sourceUser, 'source'], [dst, opts.targetUser, 'target']] as const) {
      const found = await db.query('select 1 from public.users where id = $1', [user]);
      if (found.rowCount !== 1) throw new Error(`[transfer] no such player on the ${label}`);
    }
    const tables = ordered(plan);
    const report = new Map<string, TableReport>(
      tables.map((t) => [t.name, { table: t.name, removed: 0, copied: 0, skipped: 0 }]),
    );

    // 1. the player's rows on the target go, children first, with the
    //    target's own rules in force (a row something else depends on
    //    stops the run here, and nothing has changed)
    for (const t of [...tables].reverse()) {
      const gone = await dst.query(`delete from public.${id(t.name)} x where ${mine(plan, t, 'x')}`, [opts.targetUser]);
      report.get(t.name)!.removed = gone.rowCount ?? 0;
    }
    // 2. from here on it is a restore: no audit rows, no caps, no
    //    row-by-row checks — the keys are checked together at the end
    await dst.query('set local session_replication_role = replica');
    // …and what the triggers wrote while step 1 ran goes too
    for (const t of tables) {
      if (t.root) await dst.query(`delete from public.${id(t.name)} where user_id = $1`, [opts.targetUser]);
    }

    // 3. copy, parents first
    const newKeys = new Map<string, Map<string, unknown>>();
    for (const t of tables) {
      const order = t.pk.length > 0 ? ` order by ${t.pk.map((c) => `x.${id(c)}`).join(', ')}` : '';
      const read = await src.query<{ row: string }>(
        `select to_jsonb(x)::text as row from public.${id(t.name)} x where ${mine(plan, t, 'x')}${order}`,
        [opts.sourceUser],
      );
      const rows: Row[] = [];
      const soft = SOFT[t.name];
      eachRow: for (const { row } of read.rows) {
        const r = parseRow(row);
        if (t.root) r.user_id = opts.targetUser;
        for (const f of t.fks) {
          for (let i = 0; i < f.cols.length; i++) {
            const col = f.cols[i];
            if (r[col] === null || r[col] === undefined || (t.root && col === 'user_id')) continue;
            if (f.ref === 'users') {
              // somebody else's id in a row of the player's: it has no
              // counterpart on the target
              if (r[col] !== opts.sourceUser) {
                report.get(t.name)!.skipped++;
                continue eachRow;
              }
              r[col] = opts.targetUser;
            } else if (never(f.ref)) {
              report.get(t.name)!.skipped++;
              continue eachRow;
            } else {
              const parent = plan.get(f.ref)!;
              if (parent.seq === null || parent.pk[0] !== f.refcols[i]) continue; // travels as it is
              const mapped = newKeys.get(f.ref)!.get(keyOf(r[col]));
              if (mapped === undefined) {
                report.get(t.name)!.skipped++;
                continue eachRow;
              }
              r[col] = mapped;
            }
          }
        }
        if (soft && r[soft.column] !== null && r[soft.column] !== undefined) {
          const ref = soft.tables[String(r[soft.kind])];
          const mapped = ref === undefined ? undefined : newKeys.get(ref)?.get(keyOf(r[soft.column]));
          // the history line stays; a reference with nothing behind it
          // is dropped rather than left pointing at a stranger's row
          r[soft.column] = mapped ?? null;
          if (mapped === undefined) r[soft.kind] = null;
        }
        rows.push(r);
      }

      if (t.seq !== null && rows.length > 0) {
        const fresh = await dst.query<{ v: string }>(
          `select nextval($1::regclass)::text as v from generate_series(1, $2::int)`,
          [t.seq, rows.length],
        );
        const map = new Map<string, unknown>();
        rows.forEach((r, i) => {
          const key = J.rawJSON(fresh.rows[i].v);
          map.set(keyOf(r[t.pk[0]]), key);
          r[t.pk[0]] = key;
        });
        newKeys.set(t.name, map);
      } else if (t.seq !== null) {
        newKeys.set(t.name, new Map());
      }

      const list = t.cols.map(id).join(', ');
      for (let at = 0; at < rows.length; at += CHUNK) {
        await dst.query(
          `insert into public.${id(t.name)} (${list}) overriding system value
           select ${list} from jsonb_populate_recordset(null::public.${id(t.name)}, $1::jsonb)`,
          [JSON.stringify(rows.slice(at, at + CHUNK))],
        );
      }
      report.get(t.name)!.copied = rows.length;
    }

    // 4. the checks the restore skipped: every reference of the copied
    //    rows has a row behind it
    for (const t of tables) {
      for (const f of t.fks) {
        const some = f.cols.map((c) => `x.${id(c)} is not null`).join(' and ');
        const match = f.cols.map((c, i) => `r.${id(f.refcols[i])} = x.${id(c)}`).join(' and ');
        const loose = await dst.query<{ n: string }>(
          `select count(*)::text as n from public.${id(t.name)} x
            where ${mine(plan, t, 'x')} and ${some}
              and not exists (select 1 from public.${id(f.ref)} r where ${match})`,
          [opts.targetUser],
        );
        if (loose.rows[0].n !== '0') {
          throw new Error(`[transfer] ${loose.rows[0].n} copied rows of ${t.name} point at a missing ${f.ref} — nothing was kept`);
        }
      }
    }

    await dst.query(opts.apply ? 'commit' : 'rollback');
    await src.query('rollback');
    return {
      applied: opts.apply,
      tables: [...report.values()].sort((a, b) => a.table.localeCompare(b.table)),
      never: await neverPresent(target),
    };
  } catch (e) {
    await dst.query('rollback').catch(() => {});
    await src.query('rollback').catch(() => {});
    throw e;
  } finally {
    src.release();
    dst.release();
  }
}

async function neverPresent(db: pg.Pool): Promise<string[]> {
  const r = await db.query<{ t: string }>(
    `select c.relname::text as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' order by 1`,
  );
  return r.rows.map((x) => x.t).filter((t) => never(t) && t !== '_migrations' && t !== 'users');
}
