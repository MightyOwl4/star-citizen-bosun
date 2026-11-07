/**
 * SCMDB Sync Sink receiver (feature 010). SCMDB pushes user activity
 * to HTTPS endpoints the user controls; this function is Bosun's ear.
 *
 * Contract (scmdb.net/docs/sync-sink-schema.md, schema 1):
 * - POST, Content-Type text/plain, body is JSON regardless.
 * - The URL is the credential: /scmdb-sink/<token>. Token → user via
 *   the integrations table; disabled integrations reject.
 * - Fire-and-forget, no retries, duplicates and reordering possible:
 *   dedupe by event_id (integration_events), and blueprint.snapshot
 *   acts as the reconciler for anything missed.
 * - Any 2xx acknowledges; body is ignored by the sender.
 *
 * Handled events (everything else is acknowledged and skipped):
 * - blueprint.owned.added   { tag, product_name }  → owned = true
 * - blueprint.owned.removed { tag, product_name }  → owned = false
 * - blueprint.snapshot      { owned: [{tag, …}] }  → full reconcile
 *
 * Tags are matched against blueprints.key of the latest complete
 * catalog version; unmatched tags are acknowledged and skipped (a
 * later snapshot after the next catalog sync resolves them).
 *
 * Deploy: supabase functions deploy scmdb-sink --no-verify-jwt
 * (the sender cannot send Authorization headers).
 */
import { createClient } from 'jsr:@supabase/supabase-js@2';

interface SinkEnvelope {
  schema: number;
  event_id: string;
  event: string;
  user?: { id?: string; handle?: string };
  ts: number;
  payload: Record<string, unknown>;
}

const ok = (body: Record<string, unknown> = { ok: true }) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

const reject = (status: number, message: string) =>
  new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reject(405, 'POST only');

  const token = new URL(req.url).pathname.split('/').filter(Boolean).pop() ?? '';
  if (!token || token === 'scmdb-sink') return reject(404, 'missing token');

  let env: SinkEnvelope;
  try {
    env = JSON.parse(await req.text());
  } catch {
    return reject(400, 'body is not JSON');
  }
  if (env.schema !== 1) return ok({ ok: true, skipped: 'unknown schema' });
  if (!env.event_id || !env.event) return reject(400, 'missing event fields');
  // the envelope is remote input written to a table (038 L10): bound
  // what gets stored, and type what gets cast — the DB keeps the same
  // bounds (00078), this just answers 400 instead of 500
  if (typeof env.event_id !== 'string' || env.event_id.length > 128) return reject(400, 'event_id too long');
  if (typeof env.event !== 'string' || env.event.length > 64) return reject(400, 'event name too long');
  const ts = typeof env.ts === 'number' && Number.isFinite(env.ts) ? Math.trunc(env.ts) : 0;

  const db = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const { data: integ, error: integError } = await db
    .from('integrations')
    .select('user_id, enabled')
    .eq('kind', 'scmdb')
    .eq('sink_token', token)
    .maybeSingle();
  if (integError) {
    console.error('[scmdb-sink] integration lookup failed', integError.message);
    return reject(500, 'lookup failed');
  }
  if (!integ || !integ.enabled) return reject(404, 'unknown or disabled sink');
  const userId = integ.user_id as string;

  // dedupe: an id we have seen is acknowledged without reprocessing
  const { error: dedupeError } = await db.from('integration_events').insert({
    event_id: env.event_id,
    user_id: userId,
    kind: 'scmdb',
    event: env.event,
    ts,
  });
  if (dedupeError) {
    if (dedupeError.code === '23505') return ok({ ok: true, duplicate: true });
    // DB error text stays in the function log, not in the reply
    console.error('[scmdb-sink] dedupe insert failed', dedupeError.message);
    return reject(500, 'event not recorded');
  }

  const resolveTags = async (tags: string[]): Promise<Map<string, string>> => {
    if (tags.length === 0) return new Map();
    const { data: version } = await db
      .from('game_versions')
      .select('id')
      .eq('status', 'complete')
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!version) return new Map();
    const out = new Map<string, string>();
    // chunked .in() — snapshots can carry hundreds of tags
    for (let i = 0; i < tags.length; i += 200) {
      const { data: bps, error } = await db
        .from('blueprints')
        .select('uuid, key')
        .eq('game_version_id', version.id)
        .in('key', tags.slice(i, i + 200));
      if (error) throw new Error(error.message);
      for (const bp of bps ?? []) out.set(bp.key as string, bp.uuid as string);
    }
    return out;
  };

  const setOwned = async (uuid: string, owned: boolean) => {
    if (owned) {
      const { error } = await db.from('blueprint_flags').upsert(
        { user_id: userId, blueprint_uuid: uuid, owned: true, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,blueprint_uuid' },
      );
      if (error) throw new Error(error.message);
    } else {
      // both-flags-off rows are deleted, favorites survive
      const { error } = await db
        .from('blueprint_flags')
        .update({ owned: false, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('blueprint_uuid', uuid);
      if (error) throw new Error(error.message);
      await db
        .from('blueprint_flags')
        .delete()
        .eq('user_id', userId)
        .eq('blueprint_uuid', uuid)
        .eq('owned', false)
        .eq('favorite', false);
    }
  };

  try {
    if (env.event === 'blueprint.owned.added' || env.event === 'blueprint.owned.removed') {
      const tag = String(env.payload?.tag ?? '');
      const uuid = (await resolveTags([tag])).get(tag);
      if (!uuid) return ok({ ok: true, skipped: 'unknown tag' });
      await setOwned(uuid, env.event === 'blueprint.owned.added');
      return ok();
    }

    if (env.event === 'blueprint.snapshot') {
      const list = Array.isArray(env.payload?.owned) ? env.payload.owned : [];
      const tags = list
        .map((e) => String((e as { tag?: unknown }).tag ?? ''))
        .filter(Boolean);
      const byTag = await resolveTags(tags);
      const ownedUuids = new Set(byTag.values());

      // reconcile: everything in the snapshot is owned, everything
      // else the user has marked owned is not (favorites survive)
      const { data: current, error } = await db
        .from('blueprint_flags')
        .select('blueprint_uuid, owned')
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
      for (const row of current ?? []) {
        const uuid = row.blueprint_uuid as string;
        if (row.owned && !ownedUuids.has(uuid)) await setOwned(uuid, false);
      }
      for (const uuid of ownedUuids) await setOwned(uuid, true);
      return ok({ ok: true, owned: ownedUuids.size, unresolved: tags.length - byTag.size });
    }
  } catch (e) {
    console.error('[scmdb-sink] processing failed', e instanceof Error ? e.message : e);
    return reject(500, 'processing failed');
  }

  return ok({ ok: true, skipped: 'unhandled event' });
});
