/**
 * Connections (feature 055): named READ grants an AI client presents
 * to the Bosun MCP server. Not a session — the token reaches one
 * read-only database function. It is returned once, on creation;
 * only its hash is stored, so it can be replaced but never shown again.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';

export const MCP_URL = 'https://bosun-catalog-mcp.sc-bosun.workers.dev/mcp';
export const CONNECTION_CAP = 10;

export interface Connection {
  id: number;
  name: string;
  created_at: string;
  last_used_at: string | null;
}

export function useConnections() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.connections(userId),
    queryFn: async (): Promise<Connection[]> => {
      // capped at ten per account: one page
      const { data, error } = await supabase
        .from('mcp_grants')
        .select('id, name, created_at, last_used_at')
        .order('created_at')
        .order('id');
      if (error) throw new Error(error.message);
      return data as Connection[];
    },
  });
}

/** Resolves to the token — the only time it exists outside the client. */
export function useCreateConnection() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string): Promise<string> => {
      const { data, error } = await supabase.rpc('mcp_grant_create', { p_name: name });
      if (error) throw new Error(error.message);
      const row = (data as Array<{ id: number; token: string }>)[0];
      if (!row?.token) throw new Error('No token came back — try again.');
      return row.token;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.connections(userId) }),
  });
}

export function useRevokeConnection() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number): Promise<void> => {
      const { error } = await supabase.from('mcp_grants').delete().eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.connections(userId) }),
  });
}
