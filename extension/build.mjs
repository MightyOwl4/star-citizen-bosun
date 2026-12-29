// Builds the extension into dist/: plain, unminified scripts (what is
// loaded is readable), the manifest, the settings page.
//   node build.mjs          the released build: Bosun's site only
//   node build.mjs --dev    also on https://bosun.localhost (the local stack)
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export const BOSUN_SITE = 'https://sc-bosun.space/*';
export const DEV_SITE = 'https://bosun.localhost/*';
export const DEV_ORIGIN = 'https://bosun.localhost';

export const ENTRIES = {
  background: 'src/background.ts',
  'bosun.content': 'src/bosun.content.ts',
  options: 'src/options/options.ts',
  'spviewer.content': 'src/integrations/spviewer/content.ts',
  'spviewer.page': 'src/integrations/spviewer/page.ts',
};

export function manifest({ dev = false } = {}) {
  const { version } = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'));
  const bosun = dev ? [BOSUN_SITE, DEV_SITE] : [BOSUN_SITE];
  return {
    manifest_version: 3,
    name: dev ? 'Bosun extension (development)' : 'Bosun extension',
    version,
    description:
      'Optional helper for SC Bosun. Hands a ship from Bosun over to the sites you turn on, in your own browser. Sends nothing to anyone.',
    minimum_chrome_version: '111',
    permissions: ['storage', 'scripting'],
    host_permissions: bosun,
    optional_host_permissions: ['https://www.spviewer.eu/*'],
    background: { service_worker: 'background.js' },
    content_scripts: [{ matches: bosun, js: ['bosun.content.js'], run_at: 'document_start' }],
    options_ui: { page: 'options.html', open_in_tab: true },
    action: { default_title: 'Bosun extension' },
  };
}

export function bundle({ dev = false, write = true, outdir = join(here, 'dist') } = {}) {
  return build({
    absWorkingDir: here,
    entryPoints: ENTRIES,
    bundle: true,
    format: 'iife',
    target: 'chrome111',
    outdir,
    write,
    minify: false,
    legalComments: 'inline',
    define: { __DEV_ORIGIN__: JSON.stringify(dev ? DEV_ORIGIN : null) },
    logLevel: 'warning',
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dev = process.argv.includes('--dev');
  const outdir = join(here, 'dist');
  rmSync(outdir, { recursive: true, force: true });
  mkdirSync(outdir, { recursive: true });
  await bundle({ dev, outdir });
  writeFileSync(join(outdir, 'manifest.json'), `${JSON.stringify(manifest({ dev }), null, 2)}\n`);
  for (const f of ['options.html', 'options.css']) copyFileSync(join(here, 'src/options', f), join(outdir, f));
  console.log(`built ${dev ? 'development' : 'release'} extension ${manifest().version} → dist/`);
}
