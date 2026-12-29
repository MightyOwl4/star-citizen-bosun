// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// The documentation site (spec 066, part 6): docs.sc-bosun.space, and
// https://docs.bosun.localhost in the local stack.
//
// Two layers, on purpose:
//   - GUIDES carry the structure — one page per job a player does.
//     They stay lean: an option is named and linked, never explained
//     in place.
//   - REFERENCE pages explain every screen, option and switch, one
//     page each, and are what the guides (and the app's help buttons)
//     link to.
//
// Nothing here calls out: the search index is built with the site and
// runs in the browser, the fonts are served from the site itself.
const group = (/** @type {string} */ label, /** @type {string} */ directory, collapsed = false) => ({
  label,
  collapsed,
  items: [{ autogenerate: { directory } }],
});

export default defineConfig({
  site: 'https://docs.sc-bosun.space',
  server: {
    host: true,
    port: 4321,
    // reached through the local stack's TLS door
    allowedHosts: ['docs.bosun.localhost'],
  },
  vite: {
    server: {
      // the dev client must dial the door (443), not the container's port
      ws: { clientPort: 443 },
      // a Linux container over a Windows bind mount gets no file events
      watch: { usePolling: true },
    },
  },
  integrations: [
    starlight({
      title: 'SC Bosun',
      description: 'How to use SC Bosun, the Star Citizen player companion.',
      logo: { src: './src/assets/bosun.svg', alt: '' },
      favicon: '/favicon.svg',
      // pictures open at full size on a click — a small script of the site's own
      head: [
        // dark unless the reader chose otherwise, like the app itself:
        // Starlight follows the system when nothing is stored, so a
        // first visit stores "dark" before its theme script reads it
        {
          tag: 'script',
          content:
            "try{if(!localStorage.getItem('starlight-theme'))localStorage.setItem('starlight-theme','dark')}catch(e){}",
        },
        { tag: 'script', attrs: { src: '/zoom.js', defer: true } },
      ],
      customCss: [
        '@fontsource/barlow/400.css',
        '@fontsource/barlow/500.css',
        '@fontsource/barlow/600.css',
        '@fontsource/michroma/400.css',
        '@fontsource/ibm-plex-mono/400.css',
        './src/styles/bosun.css',
      ],
      // the header's links get an "Open Bosun" button in front of them
      components: { SocialIcons: './src/components/SocialIcons.astro' },
      social: [
        { icon: 'discord', label: 'Discord — ask here', href: 'https://discord.gg/T8fceZxsze' },
        { icon: 'github', label: 'Source code', href: 'https://github.com/MightyOwl4/star-citizen-bosun' },
      ],
      editLink: {
        baseUrl: 'https://github.com/MightyOwl4/star-citizen-bosun/edit/main/docs-site/',
      },
      lastUpdated: false,
      sidebar: [
        {
          label: 'Start here',
          items: [
            { label: 'Welcome', slug: '' },
            { label: 'About Bosun', slug: 'about' },
          ],
        },
        {
          label: 'Guides',
          items: [
            group('Getting set up', 'guides/setup'),
            group('Materials and storage', 'guides/storage'),
            group('Crafting and planning', 'guides/crafting'),
            group('Ships and gear', 'guides/ships'),
            group('Sharing', 'guides/sharing'),
            group('Trade', 'guides/trade'),
            group('Logbook', 'guides/logbook'),
            group('More', 'guides/more'),
          ],
        },
        {
          label: 'Reference',
          items: [
            group('Words Bosun uses', 'reference/concepts', true),
            group('Web app: screens', 'reference/web/screens', true),
            group('Web app: settings', 'reference/web/settings', true),
            group('Desktop app: settings', 'reference/desktop/settings', true),
            group('Desktop app: windows', 'reference/desktop/windows', true),
            { label: 'The Bosun extension', slug: 'reference/extension' },
          ],
        },
        group('Privacy and your data', 'privacy'),
        group('Help', 'help'),
      ],
    }),
  ],
});
