/**
 * Account settings rows (014): dumb key/value transport. Typing and
 * sanitizing live in lib/settingsRecord; the storage-choice state
 * machine lives in app/settings.
 */
import { supabase } from '@/lib/supabase/client';
import type { SettingsRecord } from '@/lib/settingsRecord';

export async function fetchUserSettings(userId: string): Promise<SettingsRecord> {
  const { data, error } = await supabase
    .from('user_settings')
    .select('key, value')
    .eq('user_id', userId);
  if (error) throw new Error(error.message);
  return Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
}

export async function upsertUserSettings(
  userId: string,
  entries: SettingsRecord,
): Promise<void> {
  const rows = Object.entries(entries).map(([key, value]) => ({
    user_id: userId,
    key,
    value,
    updated_at: new Date().toISOString(),
  }));
  if (rows.length === 0) return;
  const { error } = await supabase
    .from('user_settings')
    .upsert(rows, { onConflict: 'user_id,key' });
  if (error) throw new Error(error.message);
}
