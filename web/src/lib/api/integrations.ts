/**
 * Integrations (feature 010): per-user external-tool connections,
 * SCMDB Sync Sink first. A row appears on first enable and is kept on
 * disable — row existence doubles as the "ever used" signal.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';

export type IntegrationKind = 'scmdb';

export interface IntegrationRow {
  user_id: string;
  kind: IntegrationKind;
  enabled: boolean;
  sink_token: string;
}

/** The user's personal sink URL — the token inside is the credential. */
export function sinkUrl(token: string): string {
  return `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/scmdb-sink/${token}`;
}

/** a fresh credential for the sink link: 64 hex characters */
export function newSinkToken(): string {
  return `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll('-', '');
}

/** Row for the given integration, or null if never used. */
export function useIntegration(kind: IntegrationKind, enabled = true) {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.integrations(userId),
    enabled,
    queryFn: async (): Promise<IntegrationRow | null> => {
      const { data, error } = await supabase
        .from('integrations')
        .select('user_id, kind, enabled, sink_token')
        .eq('user_id', userId)
        .eq('kind', kind)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

/**
 * SCMDB only ever governs OWNED marks (their sink never exports
 * favorites): rows that are owned-only are deleted, rows that are
 * also favorite keep the star and lose the owned bit.
 */
async function wipeOwnedMarks(userId: string): Promise<void> {
  const del = await supabase
    .from('blueprint_flags')
    .delete()
    .eq('user_id', userId)
    .eq('favorite', false);
  if (del.error) throw new Error(del.error.message);
  const upd = await supabase
    .from('blueprint_flags')
    .update({ owned: false, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('owned', true);
  if (upd.error) throw new Error(upd.error.message);
}

/**
 * Enable the SCMDB integration: local OWNED marks are discarded
 * (SCMDB becomes their source of truth; favorites stay untouched) and
 * the sink row is created — the existing token survives a re-enable
 * so a configured sink keeps working.
 */
export function useEnableScmdb() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await wipeOwnedMarks(userId);
      const { data: existing } = await supabase
        .from('integrations')
        .select('sink_token')
        .eq('user_id', userId)
        .eq('kind', 'scmdb')
        .maybeSingle();
      const token = existing?.sink_token ?? newSinkToken();
      const { error } = await supabase.from('integrations').upsert({
        user_id: userId,
        kind: 'scmdb',
        enabled: true,
        sink_token: token,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.integrations(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.blueprintFlags(userId) });
    },
  });
}

/**
 * A new link (066, audit F-21): the token is the credential, it
 * survives disable and enable, and until now nothing could replace one
 * that had been pasted somewhere it should not be. The old link stops
 * working with this write; SCMDB needs the new one.
 */
export function useRenewScmdbLink() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('integrations')
        .update({ sink_token: newSinkToken(), updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('kind', 'scmdb');
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.integrations(userId) });
    },
  });
}

/** Disable the integration; optionally wipe the mirrored owned marks
 * (favorites are never SCMDB's and always survive). */
export function useDisableScmdb() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { wipe: boolean }) => {
      const { error } = await supabase
        .from('integrations')
        .update({ enabled: false, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('kind', 'scmdb');
      if (error) throw new Error(error.message);
      if (input.wipe) await wipeOwnedMarks(userId);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.integrations(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.blueprintFlags(userId) });
    },
  });
}
