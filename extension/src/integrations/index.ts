/**
 * The integrations: one thing the extension does on one other website
 * each. Every one has its own switch, off until the player turns it
 * on, and its site is asked of the browser only then (074).
 *
 * A new integration is a folder beside this file and an entry here.
 */
export interface IntegrationScript {
  id: string;
  file: string;
  /** MAIN = the page's own world (it can see what the page built) */
  world: 'ISOLATED' | 'MAIN';
}

export interface Integration {
  id: string;
  name: string;
  /** shown on the settings page */
  site: string;
  /** what the browser is asked for */
  origins: string[];
  /** one sentence: what it does on its site, all of it */
  sentence: string;
  /** moves only when the hand-over changes shape */
  protocol: number;
  scripts: IntegrationScript[];
}

export const SPVIEWER: Integration = {
  id: 'spviewer',
  name: 'Load in SPViewer',
  site: 'www.spviewer.eu',
  origins: ['https://www.spviewer.eu/*'],
  sentence:
    'Opens a ship from Bosun in SPViewer with its components and craft levels. On spviewer.eu it reads ' +
    'the open ship’s list of ports, reads and writes your saved loadouts in this browser, and presses ' +
    'Load on the one it saved. It sends nothing to anyone.',
  protocol: 1,
  scripts: [
    { id: 'spviewer-content', file: 'spviewer.content.js', world: 'ISOLATED' },
    { id: 'spviewer-page', file: 'spviewer.page.js', world: 'MAIN' },
  ],
};

export const INTEGRATIONS: readonly Integration[] = [SPVIEWER];

export const integrationById = (id: string): Integration | undefined =>
  INTEGRATIONS.find((i) => i.id === id);

/** Bosun's own site: the one place the extension is always on */
export const BOSUN_ORIGINS: readonly string[] = ['https://sc-bosun.space'];
/** added by a development build only */
export const BOSUN_DEV_ORIGIN = 'https://bosun.localhost';

export const DOCS_URL = 'https://docs.sc-bosun.space/reference/extension/';
