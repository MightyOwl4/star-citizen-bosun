/** content script ⇄ page script on spviewer.eu, over the page's own window */
import type { PageRead } from './entry';

export const TAG = 'bosun-extension-spviewer';

export type PageRequest =
  | { tag: typeof TAG; dir: 'ask'; id: string; op: 'read'; hullClass: string }
  | { tag: typeof TAG; dir: 'ask'; id: string; op: 'load'; entryName: string };

export type PageAnswer =
  | { tag: typeof TAG; dir: 'answer'; id: string; op: 'read'; read: PageRead | null }
  | { tag: typeof TAG; dir: 'answer'; id: string; op: 'load'; loaded: boolean };
