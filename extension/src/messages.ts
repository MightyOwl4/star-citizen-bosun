/** what the extension's own parts say to each other */
import type { NotCarried } from './integrations/spviewer/entry';
import type { Handover, Refusal } from './protocol';

/** the switches, as kept in chrome.storage.local: id → on */
export const SWITCHES_KEY = 'integrations';

export type ToBackground =
  | { type: 'set-integration'; id: string; on: boolean }
  | { type: 'handover'; integration: string; protocol: number; payload: unknown }
  | { type: 'spviewer:pending' }
  | { type: 'spviewer:written'; entryName: string; carried: number; notCarried: NotCarried[] }
  | { type: 'spviewer:done' };

export type HandoverReply = { answer: 'accepted' } | { answer: 'refused'; reason: Refusal };

/** a hand-over waiting for its SPViewer tab */
export interface PendingSpviewer {
  integration: 'spviewer';
  /** new = nothing written yet; written = the entry is saved, the page was reloaded to show it */
  stage: 'new' | 'written';
  handover: Handover;
  entryName?: string;
  carried?: number;
  notCarried?: NotCarried[];
}
