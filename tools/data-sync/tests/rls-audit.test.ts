/**
 * RLS / grants audit (feature 006, FR-065) — the sandbox's systemic
 * guard. The one realistic escape vector after lockdown is a FUTURE
 * mistake: a table shipped without RLS, a stray write grant, an
 * unreviewed SECURITY DEFINER. This suite fails loud on any drift;
 * every whitelist addition below must be a conscious security review.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, makePool } from '../src/db.ts';

const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const TEST_DB = 'bosun_rls_audit';
let pool: ReturnType<typeof makePool>;

beforeAll(async () => {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) throw new Error('DATABASE_URL is not set');
  const admin = makePool(adminUrl);
  await admin.query(`drop database if exists ${TEST_DB} with (force)`);
  await admin.query(`create database ${TEST_DB}`);
  await admin.end();
  pool = makePool(adminUrl.replace(/\/[^/]+$/, `/${TEST_DB}`));
  await applyMigrations(pool, MIGRATIONS);
});

afterAll(async () => {
  await pool.end();
});

// ---- reviewed whitelists (changes = security review) -----------------

// No exemptions: even the migration-runner bookkeeping table runs RLS
// (zero policies — clients see nothing, the owner-connected runner
// bypasses; Supabase linter 0013 agrees).
const RLS_EXEMPT = new Set<string>([]);

// user-data tables the authenticated role may write (own rows via RLS)
const AUTH_WRITE = new Set([
  'holdings',
  'holding_compositions',
  'holding_slot_qualities', // per-slot gem qualities, own-rows via parent holding (00035)
  'holding_boxes', // cargo box rows under a holding, own-rows via parent holding (00080)
  'craft_log', // one row per craft, own rows; delete only via undo_craft() (00054)
  'craft_presets',
  'craft_preset_values',
  'refinery_orders',
  'refinery_order_yields',
  'transits',
  'transit_cargo',
  'transit_cargo_boxes', // boxes a cargo row carries, own rows via transit -> cargo (00083)
  'trades',
  'trade_lines',
  'trade_line_boxes', // boxes a trade line handed over, own rows via trade -> line (00083)
  'pending_dismissals', // 058: which logbook-proposed trades the player dismissed, own rows (00107)
  'blueprint_flags',
  'integrations',
  'uex_accounts', // DELETE = forget the key; the relay writes it (service role) (00086)
  'uex_feeds', // lens line → UEX listing ties, own rows; wanted_* column-scoped (00086)
  'stash_sets', // named lists of Stash lines, own rows; name column-scoped (00099)
  'uex_watches', // 072: saved filters over UEX's feed, own rows; count, pace and expiry held by a trigger (00128)
  'stash_set_pieces', // a set's lines, own rows via the composite FK to the set (00099)
  'fleet',
  'fleet_loadout', // per-port equipment, own rows via the parent ship (00045)
  'fleet_share', // public ship links, own rows; anon reads via shared_ship() only (00048)
  'lenses', // named outbound stock filters, own rows (00062)
  'lens_rules', // include/exclude/reserve rows, own rows via the parent lens (00062)
  'lens_shares', // named public lens links, own rows; anon reads via shared_lens() only (00065)
  'orgs', // DELETE = owner destroy; create via create_org(), rename/lead column-scoped (00068)
  'org_members', // DELETE = leave/kick; joins via join_org(), position column-scoped (00068)
  'org_invites', // owner-minted codes, owner-only RLS both directions (00068)
  'org_contributions', // advisory pool rows, own rows; members read via is_org_member (00069)
  'org_wishlist', // owner-curated crafting goals, member-readable (00071)
  'org_pledges', // own rows while pledged only; transitions via SECDEF doors (00071)
  'locker_kits', // the worn loadout + named gear kits, own rows (00058)
  'locker_slots', // per-slot gear, own rows via the parent kit (00058)
  'user_settings',
  'wishlist_entries',
  'wishlist_material_offsets',
  'mcp_grants', // DELETE only = revoke a connection; born via mcp_grant_create (00101)
]);

// reviewed SECURITY DEFINER functions in public
const SECDEF = new Set([
  'log_holding_change', // holdings audit trigger (00006)
  'empty_ports_of_holding', // a deleted holding empties its ports (00056)
  'handle_new_auth_user', // profile-on-signup trigger (00016)
  'delete_account', // self-service deletion rpc (00018)
  'shared_ship', // public read of one shared ship by slug (00048)
  'shared_lens', // public read of one shared lens snapshot by slug (00062)
  'is_org_member', // org RLS probe — pattern C, avoids self-recursion (00068)
  'is_org_owner', // org RLS probe, owner flavor (00068)
  'org_contributor_count', // the draft-org test (< 2 = draft) (00068)
  'org_lens_count', // the org-lens 5-cap probe — a lenses policy may not count lenses itself (00074)
  'org_lens_kind_count', // the same probe per lens kind — five org lenses per shelf (00098)
  'lenses_cap_per_kind', // BEFORE INSERT cap: five personal lenses per kind (00098)
  'create_org', // org + first owner, atomic, joined-cap checked (00068)
  'join_org', // invite redemption, all member caps checked (00068)
  'set_member_role', // promote/demote with the last-owner guard (00068)
  'org_member_departed', // departure trigger: empty org dies, ownerless org promotes (00068)
  'org_contributions_wipe_on_detach', // detach trigger: the pool is clean instantly (00069)
  'attach_lens', // contributor switch on, caps checked (00069)
  'detach_lens', // contributor switch off, self or owner force-detach (00069)
  'invite_preview', // the /i/<code> page's door — authenticated only, never anon (00070)
  'hand_over_pledge', // pledger marks goods transferred to the lead (00071)
  'confirm_pledge', // the lead's authoritative "delivered" (00071)
  'org_pledges_cancel_on_detach', // detach cancels pending pledges, history stays (00071)
  'org_pledges_cancel_on_leave', // leave/kick does the same (00071)
  'assert_share_cooldown', // share links unlock 48h post-registration — trigger reads auth.users (00077)
  'assert_row_cap', // generic BEFORE INSERT row-cap trigger — counts bypass RLS, never recurse (00078)
  'org_live_invite_count', // the 10-live-invites cap, out of org_invites' own policy (00078)
  'org_open_pledge_count', // the 50-open-pledges cap, out of org_pledges' own policy (00078)
  'org_pledges_cap', // the same cap as a row trigger: a policy count misses its own statement's rows (00117)
  'org_invites_cap', // ten live invites per org, as a row trigger for the same reason (00117)
  'mcp_grant_create', // mints a read grant, returns the token once (00101)
  'mcp_read', // THE door of a read grant: selects only, scoped to the grant's owner (00101)
  'logbook_append', // the only way into the logbook: checks every event, state moves forward only (00104)
  'logbook_clear', // the caller's own history, state and place sightings, nothing else (00104, 00105)
  'logbook_place_seen', // one confirmed capture at a place while the log named a code (00105)
  'logbook_prune', // 90-day prune — no API role, bosun_sync by the role file (00104)
  'deletion_log_note', // writes one row of the deletion log, forgets rows past 60 days — no API role (00120)
  'deletion_log_account', // trigger: an account that goes is written down (00120)
  'tier_claim', // 072: works an account's tier out and raises the flag — no API role, called by the two below (00128)
  'claim_tier', // 072: the caller's own tier, by auth.uid() alone (00128)
  'uex_watches_rules', // 072 trigger: watch count and pace by tier, expiry clamped (00128)
  'uex_watch_collect', // 072: writes hits for given watches — no API role (00128)
  'uex_watches_start', // 072 trigger: a new watch's place in the feed and its look-back (00128)
  'run_uex_watches', // 072: the matcher's pass — no API role, bosun_sync by the role file (00128)
  'deletion_log_share', // trigger: a share link taken down is written down (00120)
  'deletion_log_replay', // after a restore: carries the exported log out again — the owner only (00120)
  'export_my_data', // the caller's own rows as one document, by account number, without keys (00121)
]);

// column-scoped INSERT/UPDATE grants to authenticated: the app edits
// exactly these columns; everything else on the row is the SECDEF
// doors' business (00068 position/lead, 00078 pledge + lens narrowing)
const COLUMN_GRANTS = new Set([
  'users.handle:UPDATE',
  'orgs.name:UPDATE',
  'orgs.default_lead_user_id:UPDATE',
  'orgs.description:UPDATE',
  'orgs.discord_url:UPDATE',
  'orgs.rsi_url:UPDATE',
  'org_members.position:UPDATE',
  'org_pledges.quality:UPDATE',
  'org_pledges.quantity:UPDATE',
  'lenses.name:UPDATE',
  'lenses.position:UPDATE',
  'lens_shares.name:UPDATE', // what the share dialog and the reconcilers edit; lens_id and user_id never move (00117)
  'lens_shares.description:UPDATE',
  'lens_shares.live:UPDATE',
  'lens_shares.one_off:UPDATE',
  'lens_shares.discord_id:UPDATE',
  'lens_shares.discord_name:UPDATE',
  'lens_shares.with_boxes:UPDATE',
  'lens_shares.payload:UPDATE',
  'lens_shares.snapshot_at:UPDATE',
  'lens_shares.game_version_id:UPDATE',
  'lens_shares.recorded_build:UPDATE',
  'stash_sets.name:UPDATE', // rename; ownership and id never move (00099)
  'stash_sets.updated_at:UPDATE',
  'uex_feeds.measure:UPDATE', // the client's half of a feed; pushed_*/error are the relay's (00086)
  'uex_feeds.wanted_stock:UPDATE',
  'uex_feeds.wanted_at:UPDATE',
  'uex_feeds.listing_title:UPDATE',
  'uex_feeds.listing_unit:UPDATE',
  'uex_feeds.listing_quality:UPDATE',
  'uex_feeds.listing_expires:UPDATE',
  'uex_feeds.listing_location:UPDATE', // v2: the matcher's reading of the listing's place (00087)
  'uex_feeds.location_note:UPDATE',
  'uex_feeds.min_stock:UPDATE', // v4: the owner's per-listing floor; the listing's own price for the value floor (00088)
  'uex_feeds.listing_price:UPDATE',
  'uex_watch_hits.seen_at:UPDATE', // 072: a hit is marked seen by its owner, and nothing else about it changes (00128)
]);

// tables whose UPDATE grant is column-scoped — they must NOT carry a
// table-wide UPDATE (that is the hole 00078 closed)
const COLUMN_ONLY_UPDATE = new Set(['users', 'orgs', 'org_members', 'org_pledges', 'lenses', 'lens_shares', 'uex_feeds', 'stash_sets', 'uex_watch_hits']);

describe('RLS audit', () => {
  it('every public table enforces row level security', async () => {
    const r = await pool.query(`
      select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
      order by c.relname
    `);
    const offenders = r.rows.map((x) => x.relname).filter((t) => !RLS_EXEMPT.has(t));
    expect(offenders).toEqual([]);
  });

  it('anon holds zero write grants', async () => {
    const r = await pool.query(`
      select table_name, privilege_type
      from information_schema.role_table_grants
      where table_schema = 'public'
        and grantee = 'anon'
        and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
    `);
    expect(r.rows).toEqual([]);
  });

  it('authenticated write grants match the whitelist exactly', async () => {
    const r = await pool.query(`
      select distinct table_name
      from information_schema.role_table_grants
      where table_schema = 'public'
        and grantee = 'authenticated'
        and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
      order by table_name
    `);
    expect(new Set(r.rows.map((x) => x.table_name))).toEqual(AUTH_WRITE);
  });

  it('column-scoped UPDATE grants match the whitelist exactly', async () => {
    // column_privileges also lists every column of a table-wide grant
    // (lenses and org_pledges keep a table-wide INSERT by design), so
    // only UPDATE on the column-only tables is compared
    const r = await pool.query(`
      select table_name, column_name, privilege_type
      from information_schema.column_privileges
      where table_schema = 'public'
        and grantee = 'authenticated'
        and privilege_type = 'UPDATE'
        and table_name in (${[...COLUMN_ONLY_UPDATE].map((t) => `'${t}'`).join(',')})
      order by table_name, column_name
    `);
    const got = new Set(r.rows.map((x) => `${x.table_name}.${x.column_name}:${x.privilege_type}`));
    expect(got).toEqual(COLUMN_GRANTS);
    // and none of them holds the table-wide privilege
    for (const t of COLUMN_ONLY_UPDATE) {
      const whole = await pool.query(
        `select has_table_privilege('authenticated', $1, 'UPDATE') as ok`,
        [t],
      );
      expect(whole.rows[0].ok, `${t} must not carry a table-wide UPDATE`).toBe(false);
    }
  });

  it('users: authenticated reads id, handle and whether it was chosen (no directory metadata)', async () => {
    const r = await pool.query(`
      select column_name
      from information_schema.column_privileges
      where table_schema = 'public' and table_name = 'users'
        and grantee = 'authenticated' and privilege_type = 'SELECT'
      order by column_name
    `);
    expect(r.rows.map((x) => x.column_name)).toEqual(['handle', 'handle_chosen', 'id']);
    const whole = await pool.query(
      `select has_table_privilege('authenticated', 'users', 'SELECT') as ok`,
    );
    expect(whole.rows[0].ok).toBe(false);
  });

  it('uex_accounts: authenticated never reads the encrypted key, never writes the row', async () => {
    const r = await pool.query(`
      select column_name
      from information_schema.column_privileges
      where table_schema = 'public' and table_name = 'uex_accounts'
        and grantee = 'authenticated' and privilege_type = 'SELECT'
      order by column_name
    `);
    expect(r.rows.map((x) => x.column_name)).not.toContain('secret_key_enc');
    for (const priv of ['SELECT', 'INSERT', 'UPDATE']) {
      const whole = await pool.query(
        `select has_table_privilege('authenticated', 'uex_accounts', $1) as ok`,
        [priv],
      );
      expect(whole.rows[0].ok, `uex_accounts table-wide ${priv}`).toBe(false);
    }
  });

  it('no public function is executable by anon, trigger functions by nobody', async () => {
    const r = await pool.query(`
      select p.proname, p.prorettype = 'trigger'::regtype as is_trigger,
        has_function_privilege('anon', p.oid, 'execute') as anon_exec,
        has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
      order by p.proname
    `);
    const ANON_EXEC = new Set(['shared_ship', 'shared_lens', 'mcp_read']);
    for (const f of r.rows) {
      expect(f.anon_exec, `anon EXECUTE on ${f.proname}`).toBe(ANON_EXEC.has(f.proname));
      if (f.is_trigger) {
        expect(f.auth_exec, `authenticated EXECUTE on trigger fn ${f.proname}`).toBe(false);
      }
    }
  });

  it('no unreviewed SECURITY DEFINER functions in public', async () => {
    const r = await pool.query(`
      select p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef
      order by p.proname
    `);
    expect(new Set(r.rows.map((x) => x.proname))).toEqual(SECDEF);
  });

  it('SECURITY DEFINER functions: pinned search_path, minimal EXECUTE', async () => {
    const r = await pool.query(`
      select p.proname,
        coalesce(p.proconfig::text, '') like '%search_path%' as pinned,
        has_function_privilege('anon', p.oid, 'execute') as anon_exec,
        has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef
      order by p.proname
    `);
    // shared_ship (00048) and shared_lens (00062) are the intentional
    // anon RPCs: the only public reads of a share — RPC-only keeps
    // slugs unenumerable
    const ANON_EXEC = new Set(['shared_ship', 'shared_lens', 'mcp_read']);
    // the intentional authenticated RPCs: account deletion, the share
    // reads, and the 022 org doors (membership probes + lifecycle)
    const AUTH_EXEC = new Set([
      'delete_account',
      'shared_ship',
      'shared_lens',
      'is_org_member', // org RLS probes double as client checks (00068)
      'is_org_owner',
      'org_contributor_count',
      'org_lens_count', // the insert policy calls it as the inserting user (00074)
      'org_lens_kind_count', // the per-kind insert policy, the same way (00098)
      'create_org', // org + first owner, atomic (00068)
      'join_org', // invite redemption, caps checked (00068)
      'set_member_role', // promote/demote, last-owner guard (00068)
      'attach_lens', // contributor switch on, caps checked (00069)
      'detach_lens', // contributor switch off, self or owner (00069)
      'invite_preview', // the invitation page's door — logged-in only (00070)
      'hand_over_pledge', // pledger-only transition (00071)
      'confirm_pledge', // lead-only transition (00071)
      'org_live_invite_count', // the insert policies call the cap probes as the inserting user (00078)
      'org_open_pledge_count',
      'mcp_grant_create', // Settings → Connections (00101); mcp_read is anon-only by design
      'logbook_append', // the desktop app's push, as the signed-in player (00104)
      'logbook_clear', // Settings → Logbook → Delete (00104); logbook_prune is for no API role
      'logbook_place_seen', // the desktop app, after a confirmed capture (00105)
      'export_my_data', // Settings → Account → Download my data (00121)
      'claim_tier', // Trade → UEX monitor: the caller's tier (00128); the matcher and tier_claim are for no API role
    ]);
    for (const f of r.rows) {
      expect(f.pinned, `${f.proname} must pin search_path`).toBe(true);
      expect(f.anon_exec, `anon EXECUTE on ${f.proname}`).toBe(ANON_EXEC.has(f.proname));
      expect(f.auth_exec, `authenticated EXECUTE on ${f.proname}`).toBe(AUTH_EXEC.has(f.proname));
    }
  });

  it('no views in public (views bypass RLS as their owner by default)', async () => {
    const r = await pool.query(`
      select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('v', 'm')
    `);
    expect(r.rows).toEqual([]);
  });

  it('end to end: anon INSERT is rejected, another user is invisible', async () => {
    const someone = '11111111-1111-4111-8111-111111111111';
    await pool.query(`insert into users (id, handle) values ($1, 'ghost')`, [someone]);
    await pool.query(
      `insert into holdings (user_id, material_uuid, item_uuid, location_uuid,
                             quality, quantity, unit, recorded_build)
       values ($1, '44444444-4444-4444-8444-444444444444', null,
               '22222222-2222-4222-8222-222222222222', 500, 1, 'scu', 'test')`,
      [someone],
    );
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('set local role anon');
      await expect(
        client.query(`insert into holdings (user_id, material_uuid, item_uuid,
          location_uuid, quality, quantity, unit, recorded_build)
          values ('${someone}', '44444444-4444-4444-8444-444444444444', null,
          '22222222-2222-4222-8222-222222222222', 100, 1, 'scu', 'x')`),
      ).rejects.toThrow(/permission denied/);
      await client.query('rollback');

      // authenticated-but-different-user sees nothing of ghost's rows
      await client.query('begin');
      await client.query('set local role authenticated');
      await client.query(
        `select set_config('request.jwt.claim.sub',
          '33333333-3333-4333-8333-333333333333', true)`,
      );
      const r = await client.query('select * from holdings');
      expect(r.rows).toEqual([]);
      await client.query('rollback');
    } finally {
      client.release();
    }
  });

  // COMMITMENT.md, "Your data", point 7: no account has more rights
  // than another — there is no administrator account. What an account
  // may do follows from what it owns and which organisations it is
  // in, never from a mark on the account itself.
  it('an account carries nothing that could give it more rights than another', async () => {
    const cols = await pool.query(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'users' order by ordinal_position`,
    );
    // a new column on the account is a conscious review, like the whitelists above
    expect(cols.rows.map((r) => r.column_name)).toEqual(['id', 'handle', 'created_at', 'handle_chosen']);
    const marked = await pool.query(
      `select table_name || '.' || column_name as name from information_schema.columns
        where table_schema = 'public'
          and (column_name ~* '(admin|moderator|staff|superuser|privilege)'
            or table_name ~* '(admin|moderator|staff|superuser)')
       union all
       select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname ~* '(admin|moderator|staff|superuser)'`,
    );
    expect(marked.rows.map((r) => r.name)).toEqual([]);
  });
});
