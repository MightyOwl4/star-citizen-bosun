/**
 * What is promised about the built extension (074, Commitment §3.1):
 * it sends nothing to anyone, and the released build is on for
 * Bosun's own site and for nothing else until the player says so.
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error — the build script is plain JavaScript
import { bundle, manifest, ENTRIES } from '../build.mjs';

describe('the built scripts', () => {
  it('make no network request', async () => {
    const result = await bundle({ write: false });
    expect(result.outputFiles).toHaveLength(Object.keys(ENTRIES).length);
    for (const file of result.outputFiles as { path: string; text: string }[]) {
      for (const banned of [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /sendBeacon/, /EventSource/, /\bimport\s*\(/]) {
        expect(banned.test(file.text), `${file.path} has ${banned}`).toBe(false);
      }
    }
  });

  it('carry the development site only in a development build', async () => {
    const release = (await bundle({ write: false })).outputFiles as { text: string }[];
    expect(release.some((f) => f.text.includes('bosun.localhost'))).toBe(false);
    const dev = (await bundle({ write: false, dev: true })).outputFiles as { text: string }[];
    expect(dev.some((f) => f.text.includes('bosun.localhost'))).toBe(true);
  });
});

describe('the manifest', () => {
  it('asks for Bosun’s site and nothing more up front', () => {
    const m = manifest();
    expect(m.manifest_version).toBe(3);
    expect(m.permissions).toEqual(['storage', 'scripting']);
    expect(m.host_permissions).toEqual(['https://sc-bosun.space/*']);
    expect(m.content_scripts).toEqual([
      { matches: ['https://sc-bosun.space/*'], js: ['bosun.content.js'], run_at: 'document_start' },
    ]);
    expect(m.optional_host_permissions).toEqual(['https://www.spviewer.eu/*']);
    expect(m).not.toHaveProperty('externally_connectable');
    expect(JSON.stringify(m)).not.toContain('localhost');
  });

  it('adds the local stack in a development build', () => {
    expect(manifest({ dev: true }).host_permissions).toEqual([
      'https://sc-bosun.space/*',
      'https://bosun.localhost/*',
    ]);
  });
});
