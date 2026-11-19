/**
 * UEX relay (045): the only holder of Bosun's UEX app token and the
 * only reader of players' UEX secret keys. The browser never sees
 * either; it sends its own Supabase JWT (verify_jwt ON) and a small
 * JSON command.
 *
 *   { action: 'ping' }               → is the relay wired: the app
 *     token reaches UEX (a /user call WITHOUT a key answers
 *     missing_secret_key_or_username only past a valid token), the
 *     at-rest key is set, dry run or not. Nothing is stored.
 *   { action: 'check', secret_key }  → GET /user with the key; on ok
 *     the key is stored ENCRYPTED (AES-256-GCM under UEX_KEY_SECRET)
 *     in uex_accounts with the UEX handle; on a UEX status nothing
 *     is stored and the status is answered.
 *   { action: 'push', feed_id, force? } → the caller's feed row + key;
 *     POST marketplace_listings_stock with the row's wanted_stock
 *     (whole stock, 0 = sold out; retries are safe). ok → pushed_*
 *     written; a UEX status → error written; UEX down → 503, row
 *     untouched (the next holdings change re-pokes).
 *
 * Env: UEX_API_TOKEN (the app token), UEX_KEY_SECRET (32 random
 * bytes, base64 — the at-rest key; the harbor watch inherits the
 * same value when it takes the push over), UEX_PRODUCTION ('1' on
 * the prod project only; absent → every push omits is_production,
 * which UEX treats as a dry run — nothing changes on their side).
 *
 * Deploy: supabase functions deploy uex  (JWT verification on, the
 * default) — or the Management API functions/deploy call.
 */
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const UEX_BASE = 'https://api.uexcorp.uk/2.0';
const PUSH_CAP_PER_DAY = 500;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...CORS },
  });

// ---- the at-rest key -----------------------------------------------------

const b64url = {
  enc: (bytes: Uint8Array): string =>
    btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (s: string): Uint8Array =>
    Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)),
};

async function atRestKey(): Promise<CryptoKey> {
  const raw = Uint8Array.from(atob(Deno.env.get('UEX_KEY_SECRET') ?? ''), (c) => c.charCodeAt(0));
  if (raw.length !== 32) throw new Error('UEX_KEY_SECRET must be 32 bytes, base64');
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function seal(plain: string): Promise<string> {
  const key = await atRestKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain));
  return `v1.${b64url.enc(iv)}.${b64url.enc(new Uint8Array(ct))}`;
}

async function open(sealed: string): Promise<string> {
  const [v, iv, ct] = sealed.split('.');
  if (v !== 'v1' || !iv || !ct) throw new Error('unknown key envelope');
  const key = await atRestKey();
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64url.dec(iv) }, key, b64url.dec(ct));
  return new TextDecoder().decode(plain);
}

// ---- UEX -----------------------------------------------------------------

interface UexAnswer {
  status: string;
  data?: unknown;
}

/** UEX answers JSON with a `status` on every outcome; a non-JSON or
 * network failure is `null` — "UEX is down", never a user error */
async function uex(path: string, secretKey: string, init: RequestInit = {}): Promise<UexAnswer | null> {
  try {
    const res = await fetch(`${UEX_BASE}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${Deno.env.get('UEX_API_TOKEN') ?? ''}`,
        ...(secretKey ? { 'secret-key': secretKey } : {}),
        'content-type': 'application/json',
        'user-agent': 'bosun',
        ...(init.headers ?? {}),
      },
    });
    const body = (await res.json()) as UexAnswer;
    return typeof body?.status === 'string' ? body : null;
  } catch (e) {
    console.error('[uex] call failed', path, (e as Error).message);
    return null;
  }
}

const dryRun = () => Deno.env.get('UEX_PRODUCTION') !== '1';

// ---- actions -------------------------------------------------------------

async function ping() {
  const ans = await uex('/user/', '');
  const tokenOk = ans !== null && ans.status === 'missing_secret_key_or_username';
  let keySet = false;
  try {
    await atRestKey();
    keySet = true;
  } catch {
    keySet = false;
  }
  return json(200, {
    ok: tokenOk && keySet,
    status: ans === null ? 'uex_unreachable' : tokenOk ? 'ok' : ans.status,
    token_ok: tokenOk,
    key_set: keySet,
    dry_run: dryRun(),
  });
}

async function check(db: SupabaseClient, userId: string, secretKey: unknown) {
  if (typeof secretKey !== 'string' || secretKey.trim().length !== 40) {
    return json(400, { ok: false, status: 'invalid_secret_key' });
  }
  const key = secretKey.trim();
  const ans = await uex('/user/', key);
  if (ans === null) return json(503, { ok: false, status: 'uex_unreachable' });
  if (ans.status !== 'ok') return json(200, { ok: false, status: ans.status });
  const u = (ans.data ?? {}) as { id?: number; username?: string; date_rsi_verified?: number | null };
  const row = {
    user_id: userId,
    secret_key_enc: await seal(key),
    uex_user_id: typeof u.id === 'number' ? u.id : null,
    uex_username: typeof u.username === 'string' ? u.username.slice(0, 80) : null,
    status: 'ok',
    checked_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from('uex_accounts').upsert(row, { onConflict: 'user_id' });
  if (error) {
    console.error('[uex] account upsert failed', error.message);
    return json(500, { ok: false, status: 'store_failed' });
  }
  return json(200, {
    ok: true,
    status: 'ok',
    username: row.uex_username,
    rsi_verified: !!u.date_rsi_verified,
    dry_run: dryRun(),
  });
}

interface FeedRow {
  id: number;
  user_id: string;
  listing_id: number;
  wanted_stock: number | null;
  pushed_stock: number | null;
  error: string | null;
}

async function push(db: SupabaseClient, userId: string, feedId: unknown, force: boolean) {
  if (typeof feedId !== 'number' || !Number.isInteger(feedId)) return json(400, { ok: false, status: 'missing_id' });
  const { data: feed, error: feedErr } = await db
    .from('uex_feeds')
    .select('id, user_id, listing_id, wanted_stock, pushed_stock, error')
    .eq('id', feedId)
    .eq('user_id', userId)
    .maybeSingle<FeedRow>();
  if (feedErr) {
    console.error('[uex] feed read failed', feedErr.message);
    return json(500, { ok: false, status: 'read_failed' });
  }
  if (!feed) return json(404, { ok: false, status: 'feed_not_found' });
  if (feed.wanted_stock === null) return json(400, { ok: false, status: 'nothing_wanted' });
  // idempotent: what UEX already has needs no call — unless the owner
  // asks for a push anyway (045 v3 "Update stock"; safe, UEX writes
  // nothing for an unchanged number)
  if (!force && feed.wanted_stock === feed.pushed_stock && feed.error === null) {
    return json(200, { ok: true, status: 'ok', unchanged: true, dry_run: dryRun(), feed });
  }

  const { data: acct, error: acctErr } = await db
    .from('uex_accounts')
    .select('secret_key_enc, status, pushes_day, pushes_today')
    .eq('user_id', userId)
    .maybeSingle<{ secret_key_enc: string; status: string; pushes_day: string | null; pushes_today: number }>();
  if (acctErr) {
    console.error('[uex] account read failed', acctErr.message);
    return json(500, { ok: false, status: 'read_failed' });
  }
  if (!acct) return json(400, { ok: false, status: 'missing_secret_key' });

  // the per-player day cap: a brake against a runaway client, not a budget
  const today = new Date().toISOString().slice(0, 10);
  const pushesToday = acct.pushes_day === today ? acct.pushes_today : 0;
  if (pushesToday >= PUSH_CAP_PER_DAY) return json(429, { ok: false, status: 'push_cap_reached' });
  await db
    .from('uex_accounts')
    .update({ pushes_day: today, pushes_today: pushesToday + 1, updated_at: new Date().toISOString() })
    .eq('user_id', userId);

  const key = await open(acct.secret_key_enc);
  const body: Record<string, number> = { id: feed.listing_id, in_stock: feed.wanted_stock };
  if (!dryRun()) body.is_production = 1;
  const ans = await uex('/marketplace_listings_stock/', key, { method: 'POST', body: JSON.stringify(body) });
  if (ans === null) return json(503, { ok: false, status: 'uex_unreachable', dry_run: dryRun() });

  const now = new Date().toISOString();
  const patch =
    ans.status === 'ok'
      ? { pushed_stock: feed.wanted_stock, pushed_at: now, error: null }
      : { pushed_at: now, error: ans.status.slice(0, 80) };
  const { data: updated, error: updErr } = await db
    .from('uex_feeds')
    .update(patch)
    .eq('id', feed.id)
    .select('id, user_id, listing_id, wanted_stock, pushed_stock, pushed_at, error')
    .single();
  if (updErr) {
    console.error('[uex] feed write failed', updErr.message);
    return json(500, { ok: false, status: 'store_failed' });
  }
  // a key UEX refuses pauses every feed until a working one is pasted
  if (ans.status === 'invalid_secret_key' || ans.status.startsWith('user_')) {
    await db.from('uex_accounts').update({ status: ans.status, updated_at: now }).eq('user_id', userId);
  }
  return json(200, { ok: ans.status === 'ok', status: ans.status, dry_run: dryRun(), feed: updated });
}

// ---- entry ---------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { ok: false, status: 'post_only' });

  // the caller: the Supabase JWT the gateway already verified. The
  // token goes to getUser() by hand — without it the client looks for
  // a stored session it does not have and answers "session missing"
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return json(401, { ok: false, status: 'not_signed_in' });
  const asUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
  const { data: who, error: whoErr } = await asUser.auth.getUser(token);
  if (whoErr || !who?.user) return json(401, { ok: false, status: 'not_signed_in' });
  const userId = who.user.id;

  let cmd: { action?: unknown; secret_key?: unknown; feed_id?: unknown; force?: unknown };
  try {
    cmd = await req.json();
  } catch {
    return json(400, { ok: false, status: 'body_not_json' });
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    switch (cmd.action) {
      case 'ping':
        return await ping();
      case 'check':
        return await check(db, userId, cmd.secret_key);
      case 'push':
        return await push(db, userId, cmd.feed_id, cmd.force === true);
      default:
        return json(400, { ok: false, status: 'unknown_action' });
    }
  } catch (e) {
    console.error('[uex] unhandled', (e as Error).message);
    return json(500, { ok: false, status: 'relay_failed' });
  }
});
