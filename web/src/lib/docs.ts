/**
 * The players' documentation (docs-site/, docs.sc-bosun.space): where
 * it lives, and which of its pages describes the screen at a route.
 * One page per screen there, so the mapping is by route prefix.
 */
export const DOCS_URL = 'https://docs.sc-bosun.space';

export const docsUrl = (path = ''): string => `${DOCS_URL}/${path}`;

export interface DocsPage {
  /** the screen's name, as the docs title it */
  name: string;
  /** path under DOCS_URL, with its trailing slash */
  path: string;
}

const screen = (name: string, slug: string): DocsPage => ({ name, path: `reference/web/screens/${slug}/` });
const setting = (name: string, slug: string): DocsPage => ({ name, path: `reference/web/settings/${slug}/` });

// longest prefix first within a section; the first match wins
const ROUTES: ReadonlyArray<readonly [prefix: string, page: DocsPage]> = [
  ['/storage/materials', screen('Materials', 'materials')],
  ['/storage/stash', screen('Stash', 'stash')],
  ['/storage/commodities', screen('Commodities', 'commodities')],
  ['/storage/logistics', screen('Logistics', 'logistics')],
  ['/storage/refinement', screen('Refinement log', 'refinement-log')],
  ['/storage/history', screen('History', 'history')],
  ['/storage/lenses', screen('Lenses', 'lenses')],
  ['/crafting', screen('Crafting', 'crafting')],
  ['/wishlist', screen('Wishlist', 'wishlist')],
  ['/fleet', screen('Fleet', 'fleet')],
  ['/locker', screen('Locker', 'locker')],
  ['/orgs', screen('Organisations', 'organisations')],
  ['/trade', screen('Trade', 'trade')],
  ['/logbook', screen('Logbook', 'logbook')],
  ['/capture', screen('Capture', 'capture')],
  ['/settings/integrations/scmdb', setting('the SCMDB integration', 'integrations-scmdb')],
  ['/settings/integrations/uex', setting('the UEX integration', 'integrations-uex')],
  ['/settings/preferences', setting('Preferences', 'preferences')],
  ['/settings/connections', setting('Connections', 'connections')],
  ['/settings/logbook', setting('the Logbook settings', 'logbook')],
  ['/settings/account', setting('Account', 'account')],
  ['/mcp', { name: 'asking your AI', path: 'guides/more/ask-your-ai/' }],
];

/** the docs page for the screen at `pathname`, or null (home, legal
 * pages, shared links: nothing there to look up) */
export function docsFor(pathname: string): DocsPage | null {
  const hit = ROUTES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  return hit ? hit[1] : null;
}
