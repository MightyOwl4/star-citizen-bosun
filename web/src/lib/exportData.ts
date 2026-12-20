/**
 * A player's own data as one file (066 T43; COMMITMENT.md: "you can
 * take your data with you in a file"). The database gathers the
 * caller's rows (`export_my_data`, 00121); here it becomes a download.
 * Nothing is sent anywhere: the file is made in the browser.
 */
import { supabase } from '@/lib/supabase/client';

/** `bosun-my-data-2026-12-20.json` — the day it was taken, local time. */
export function exportFileName(now: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `bosun-my-data-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`;
}

/** The export as text, readable in any editor. */
export async function fetchMyData(): Promise<string> {
  const { data, error } = await supabase.rpc('export_my_data');
  if (error) throw new Error(error.message);
  if (!data || typeof data !== 'object') throw new Error('The export came back empty.');
  return JSON.stringify(data, null, 2);
}

/** Hand `text` to the browser as a file named `name`. */
export function saveAsFile(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // the click has taken the address by now; let go of the copy in memory
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
