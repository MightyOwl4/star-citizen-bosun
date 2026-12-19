/**
 * The admin API: a thin, LOCAL-ONLY door straight onto the database —
 * the runbook (docs/moderation-runbook.md) as endpoints. No auth by
 * design: it binds inside a local docker container and talks with the
 * owner's own connection strings; never deploy it anywhere.
 *
 * Both environments live in admin/.env (DATABASE_URL_PROD /
 * DATABASE_URL_DEV, ADMIN_DEFAULT_ENV picks the boot target) and the
 * UI flips between them at runtime — one pool per environment, opened
 * lazily.
 */
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import pg from 'pg';

type Env = 'prod' | 'dev';
const ENVS: Env[] = ['prod', 'dev'];

const urls: Record<Env, string | undefined> = {
  prod: process.env.DATABASE_URL_PROD,
  dev: process.env.DATABASE_URL_DEV,
};
const available = ENVS.filter((e) => urls[e]);
if (available.length === 0) {
  console.error('set DATABASE_URL_PROD and/or DATABASE_URL_DEV in admin/.env — see README');
  process.exit(1);
}

const defaultEnv = process.env.ADMIN_DEFAULT_ENV as Env | undefined;
let current: Env =
  defaultEnv && available.includes(defaultEnv) ? defaultEnv : (available.find((e) => e === 'dev') ?? available[0]);

interface Db {
  pool: pg.Pool;
  // the hosted project has auth.users (last sign-in lives there); the
  // local dev stack does not — probed once per pool, joined conditionally
  hasAuth: boolean;
}
const pools = new Map<Env, Db>();

async function db(): Promise<Db> {
  const have = pools.get(current);
  if (have) return have;
  const url = urls[current]!;
  // hosted supabase needs TLS but presents a CA node doesn't ship;
  // local stacks speak plaintext
  const local = /localhost|127\.0\.0\.1|host\.docker\.internal/.test(url);
  const pool = new pg.Pool({
    connectionString: url,
    max: 3,
    ssl: local ? undefined : { rejectUnauthorized: false },
  });
  const hasAuth = (
    await pool.query<{ has: boolean }>("select to_regclass('auth.users') is not null as has")
  ).rows[0].has;
  const made = { pool, hasAuth };
  pools.set(current, made);
  return made;
}

const app = express();
app.use(express.json());

// Every route here ends in a database query with the owner's
// credentials. The console is one person on one machine, so the limit
// is far above any real use; it is there so that a page or a script
// gone wrong on this machine cannot hammer production through it.
app.use(
  rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'too many requests to the admin api — wait a minute' },
  }),
);

// ---- the two guards a no-auth local API still needs (038 H2/M6) ----
// A browser resolves *.localhost to loopback, so while the stack is up
// any website the admin visits could drive this API with a form POST.
// Mutating routes therefore require a header only a script sets (a
// form cannot) and a same-origin fetch. The UI's api() adds both.
app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const site = req.get('sec-fetch-site');
  if (req.get('x-bosun-admin') !== '1' || (site && site !== 'same-origin')) {
    res.status(403).json({ error: 'admin mutations take the x-bosun-admin header from a same-origin fetch' });
    return;
  }
  next();
});

// Slugs and ids are user-minted strings from the production DB; the
// UI encodes them, the API refuses anything outside the charsets the
// DB enforces (00078) — a slug like "../users/<id>" never reaches SQL.
const SLUG = /^[A-Za-z0-9_-]{8,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
app.param('slug', (_req, res, next, value: string) => {
  if (!SLUG.test(value)) {
    res.status(400).json({ error: 'malformed slug' });
    return;
  }
  next();
});
app.param('id', (_req, res, next, value: string) => {
  if (!UUID.test(value)) {
    res.status(400).json({ error: 'malformed user id' });
    return;
  }
  next();
});

app.get('/api/meta', async (_req, res) => {
  const { pool, hasAuth } = await db();
  const host = new URL(urls[current]!).hostname;
  const name = (await pool.query<{ db: string }>('select current_database() as db')).rows[0].db;
  res.json({ env: current, host, db: name, hasAuth, available });
});

app.post('/api/env', (req, res) => {
  const env = ((req.body ?? {}) as { env?: string }).env;
  if (env !== 'prod' && env !== 'dev' || !available.includes(env)) {
    res.status(400).json({ error: `env must be one of: ${available.join(', ')}` });
    return;
  }
  current = env;
  res.json({ env: current });
});

app.get('/api/overview', async (_req, res) => {
  const { pool } = await db();
  const totals = (
    await pool.query(`
      select
        (select count(*) from users)::int                                      as users,
        (select count(*) from holdings)::int                                   as holdings,
        (select count(*) from lenses)::int                                     as lenses,
        (select count(*) from lens_shares)::int                                as lens_shares,
        (select count(*) from lens_shares where live)::int                     as lens_shares_live,
        (select count(*) from lens_shares where one_off)::int                  as lens_shares_one_off,
        (select count(*) from lens_shares where consumed_at is not null)::int  as lens_shares_burned,
        (select count(*) from fleet_share where revoked_at is null)::int       as ship_shares,
        (select count(*) from fleet_share where revoked_at is not null)::int   as ship_shares_revoked
    `)
  ).rows[0];
  const signups = (
    await pool.query(`
      select created_at::date as day, count(*)::int as n
      from users where created_at > now() - interval '30 days'
      group by 1 order by 1 desc
    `)
  ).rows;
  // holding_changes is the append-only ledger — the honest activity pulse
  const activity = (
    await pool.query(`
      select changed_at::date as day,
             count(*)::int as changes,
             count(distinct user_id)::int as users
      from holding_changes where changed_at > now() - interval '14 days'
      group by 1 order by 1 desc
    `)
  ).rows;
  res.json({ totals, signups, activity });
});

app.get('/api/users', async (req, res) => {
  const { pool, hasAuth } = await db();
  const q = String(req.query.q ?? '').trim();
  const rows = (
    await pool.query(
      `
      select u.id, u.handle, u.created_at,
             ${hasAuth ? 'au.last_sign_in_at' : 'null'}  as last_sign_in_at,
             coalesce(h.n, 0)::int                       as holdings,
             h.last_activity,
             coalesce(ls.n, 0)::int                      as lens_shares,
             coalesce(fs.n, 0)::int                      as ship_shares
      from users u
      left join (select user_id, count(*) n, max(updated_at) last_activity
                 from holdings group by 1) h on h.user_id = u.id
      left join (select user_id, count(*) n from lens_shares group by 1) ls on ls.user_id = u.id
      left join (select user_id, count(*) n from fleet_share
                 where revoked_at is null group by 1) fs on fs.user_id = u.id
      ${hasAuth ? 'left join auth.users au on au.id = u.id' : ''}
      where $1 = '' or u.handle ilike '%' || $1 || '%' or u.id::text = lower($1)
      order by u.created_at desc
      limit 200
      `,
      [q],
    )
  ).rows;
  res.json(rows);
});

app.get('/api/users/:id', async (req, res) => {
  const { pool, hasAuth } = await db();
  const id = req.params.id;
  const user = (
    await pool.query(
      `
      select u.id, u.handle, u.created_at,
             ${hasAuth ? 'au.last_sign_in_at' : 'null'} as last_sign_in_at
      from users u
      ${hasAuth ? 'left join auth.users au on au.id = u.id' : ''}
      where u.id = $1
      `,
      [id],
    )
  ).rows[0];
  if (!user) {
    res.status(404).json({ error: 'no such user' });
    return;
  }
  const counts = (
    await pool.query(
      `
      select
        (select count(*) from holdings where user_id = $1)::int          as holdings,
        (select count(*) from lenses where user_id = $1)::int            as lenses,
        (select count(*) from wishlist_entries where user_id = $1)::int  as wishlist,
        (select count(*) from trades where user_id = $1)::int            as trades,
        (select count(*) from refinery_orders where user_id = $1)::int   as refinery_orders,
        (select count(*) from transits where user_id = $1)::int          as transits,
        (select count(*) from fleet where user_id = $1)::int             as ships,
        (select count(*) from locker_kits where user_id = $1)::int       as locker_kits,
        (select count(*) from craft_log where user_id = $1)::int         as crafts,
        (select max(updated_at) from holdings where user_id = $1)        as last_activity,
        (select count(*) from holding_changes
         where user_id = $1 and changed_at > now() - interval '14 days')::int as changes_14d
      `,
      [id],
    )
  ).rows[0];
  const lensShares = (
    await pool.query(
      `
      select s.id, s.slug, s.name, s.description, s.live, s.one_off,
             s.consumed_at, s.discord_name, s.recorded_build,
             s.snapshot_at, s.created_at, l.name as lens_name
      from lens_shares s
      left join lenses l on l.id = s.lens_id
      where s.user_id = $1
      order by s.created_at desc
      `,
      [id],
    )
  ).rows;
  const shipShares = (
    await pool.query(
      `
      select fs.slug, fs.created_at, fs.snapshot_at, fs.revoked_at,
             f.name as ship_name
      from fleet_share fs
      left join fleet f on f.id = fs.ship_id
      where fs.user_id = $1
      order by fs.created_at desc
      `,
      [id],
    )
  ).rows;
  res.json({ user, counts, lensShares, shipShares });
});

// ---- runbook actions ----

app.delete('/api/lens-shares/:slug', async (req, res) => {
  const { pool } = await db();
  const r = await pool.query('delete from lens_shares where slug = $1', [req.params.slug]);
  res.json({ deleted: r.rowCount });
});

app.post('/api/ship-shares/:slug/revoke', async (req, res) => {
  const { pool } = await db();
  const r = await pool.query(
    'update fleet_share set payload = null, revoked_at = now() where slug = $1',
    [req.params.slug],
  );
  res.json({ revoked: r.rowCount });
});

app.delete('/api/users/:id/shares', async (req, res) => {
  const { pool } = await db();
  const id = req.params.id;
  const lens = await pool.query('delete from lens_shares where user_id = $1', [id]);
  const ship = await pool.query(
    'update fleet_share set payload = null, revoked_at = now() where user_id = $1 and revoked_at is null',
    [id],
  );
  res.json({ lensDeleted: lens.rowCount, shipRevoked: ship.rowCount });
});

// account removal — the delete_account() cascade, run by the admin.
// The handle must be typed back; a uuid alone is one paste away from
// the wrong row.
app.delete('/api/users/:id', async (req, res) => {
  const { pool, hasAuth } = await db();
  const id = req.params.id;
  const confirm = String(req.query.confirm ?? '');
  const u = (await pool.query<{ handle: string }>('select handle from users where id = $1', [id]))
    .rows[0];
  if (!u) {
    res.status(404).json({ error: 'no such user' });
    return;
  }
  if (confirm !== u.handle) {
    res.status(412).json({ error: 'confirm must match the handle exactly' });
    return;
  }
  // the order of delete_account() (00117): wishes before the cascade
  // reaches their presets (the 00060 guard), the stock trail after it
  // (the cascade writes one 'deleted' row per holding)
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('delete from public.wishlist_entries where user_id = $1', [id]);
    await client.query('delete from public.users where id = $1', [id]);
    await client.query('delete from public.holding_changes where user_id = $1', [id]);
    if (hasAuth) await client.query('delete from auth.users where id = $1', [id]);
    await client.query('commit');
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
  res.json({ deleted: true, authDeleted: hasAuth });
});

// express 5 forwards rejected promises here
app.use(
  (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  },
);

app.listen(8700, () => {
  console.log(`admin api on :8700 — ${current} (available: ${available.join(', ')})`);
});
