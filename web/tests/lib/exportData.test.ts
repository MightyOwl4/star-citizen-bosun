import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/client', () => ({ supabase: { rpc } }));

import { exportFileName, fetchMyData, saveAsFile } from '@/lib/exportData';

describe('a player’s own data as a file', () => {
  beforeEach(() => rpc.mockReset());

  it('is named for the day it was taken', () => {
    expect(exportFileName(new Date(2026, 11, 20, 23, 59))).toBe('bosun-my-data-2026-12-20.json');
    expect(exportFileName(new Date(2027, 0, 5))).toBe('bosun-my-data-2027-01-05.json');
  });

  it('asks the database for the caller’s rows and returns them as readable text', async () => {
    rpc.mockResolvedValue({ data: { format: 'bosun-export', tables: { holdings: [] } }, error: null });
    const text = await fetchMyData();
    expect(rpc).toHaveBeenCalledWith('export_my_data');
    expect(JSON.parse(text)).toEqual({ format: 'bosun-export', tables: { holdings: [] } });
    expect(text).toContain('\n  "format"'); // indented, for a human
  });

  it('says so when the database refuses or answers with nothing', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'not signed in' } });
    await expect(fetchMyData()).rejects.toThrow('not signed in');
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(fetchMyData()).rejects.toThrow(/came back empty/);
  });

  it('hands the text to the browser as a download and leaves nothing behind', () => {
    const made = vi.fn(() => 'blob:x');
    const let_go = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: made, revokeObjectURL: let_go }));
    const clicked: string[] = [];
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push(`${this.download} ← ${this.getAttribute('href')}`);
      });
    saveAsFile('{}', 'bosun-my-data-2026-12-20.json');
    expect(clicked).toEqual(['bosun-my-data-2026-12-20.json ← blob:x']);
    expect(document.querySelector('a[download]')).toBeNull();
    click.mockRestore();
  });
});
