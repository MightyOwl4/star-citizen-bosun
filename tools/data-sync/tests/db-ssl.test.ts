import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { sslOptionsFor } from '../src/db.ts';

const POOLER = 'postgres://u:p@aws-0-eu-north-1.pooler.supabase.com:5432/postgres';
const DIRECT = 'postgres://u:p@db.abcdefghijklmnop.supabase.co:5432/postgres';
const LOCAL = 'postgres://postgres:postgres@db:5432/postgres';
const PEM = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n';
const NOWHERE = join(tmpdir(), 'bosun-no-such-ca.crt');

describe('sslOptionsFor', () => {
  it('leaves local/compose connections in plaintext', () => {
    expect(sslOptionsFor(LOCAL, {}, NOWHERE)).toBeUndefined();
  });
  it('verifies against DATABASE_CA (PEM text) first', () => {
    expect(sslOptionsFor(POOLER, { DATABASE_CA: PEM, PGSSLROOTCERT: '/nope' }, NOWHERE))
      .toEqual({ ca: PEM, rejectUnauthorized: true });
  });
  it('then PGSSLROOTCERT (a path), for both hosted host shapes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bosun-ca-'));
    const path = join(dir, 'ca.crt');
    await writeFile(path, PEM);
    expect(sslOptionsFor(POOLER, { PGSSLROOTCERT: path }, NOWHERE)).toEqual({ ca: PEM, rejectUnauthorized: true });
    expect(sslOptionsFor(DIRECT, { PGSSLROOTCERT: path }, NOWHERE)).toEqual({ ca: PEM, rejectUnauthorized: true });
  });
  it('falls back to the bundled supabase-ca.crt, which is a real CA certificate', () => {
    const opts = sslOptionsFor(POOLER, {});
    expect(opts).toMatchObject({ rejectUnauthorized: true });
    expect((opts as { ca: string }).ca).toMatch(/^-----BEGIN CERTIFICATE-----/);
  });
  it('without any CA stays unverified and says so once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(sslOptionsFor(POOLER, {}, NOWHERE)).toEqual({ rejectUnauthorized: false });
      expect(sslOptionsFor(POOLER, {}, NOWHERE)).toEqual({ rejectUnauthorized: false });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]![0]).toMatch(/UNVERIFIED/);
    } finally {
      warn.mockRestore();
    }
  });
});
