/**
 * The Bosun extension, seen from the page (074). The page reads ONE
 * thing from it: the mark the extension writes on the root element —
 * that it is installed, its version, which integrations are on. And
 * it gives it one thing: a hand-over, posted to this page's own
 * window, which the extension answers.
 *
 * The shapes are the page's copy of extension/src/protocol.ts; the
 * two packages share no code.
 */
import { useSyncExternalStore } from 'react';
import { docsUrl } from '@/lib/docs';

const MARK_ATTRIBUTE = 'data-bosun-extension';

export interface ExtensionMark {
  version: string;
  integrations: Record<string, { on: boolean; protocol: number }>;
}

/** the hand-over shape this site speaks to the SPViewer integration */
export const SPVIEWER_PROTOCOL = 1;

export const EXTENSION_DOCS_URL = docsUrl('reference/extension/');

/** the zip rides on this site's own web release, under one file name
 * in every release; a development build has no release to point at */
export function extensionZipUrl(version: string, dev: boolean): string {
  if (dev || !/^\d+\.\d+\.\d+$/.test(version) || version === '0.0.0') return EXTENSION_DOCS_URL;
  return `https://github.com/MightyOwl4/star-citizen-bosun/releases/download/web-${version}/bosun-extension.zip`;
}

export function parseMark(raw: string | null): ExtensionMark | null {
  if (!raw) return null;
  try {
    const m: unknown = JSON.parse(raw);
    if (typeof m !== 'object' || m === null) return null;
    const { version, integrations } = m as Record<string, unknown>;
    if (typeof version !== 'string' || typeof integrations !== 'object' || integrations === null) return null;
    const out: ExtensionMark['integrations'] = {};
    for (const [id, v] of Object.entries(integrations as Record<string, unknown>)) {
      if (typeof v !== 'object' || v === null) continue;
      const { on, protocol } = v as Record<string, unknown>;
      if (typeof on === 'boolean' && typeof protocol === 'number') out[id] = { on, protocol };
    }
    return { version, integrations: out };
  } catch {
    return null;
  }
}

export type IntegrationState =
  /** no extension on this page */
  | 'none'
  /** installed, the integration is switched off (or unknown to it) */
  | 'off'
  /** installed and on, but it speaks an older hand-over than this site */
  | 'too-old'
  | 'on';

export function integrationState(mark: ExtensionMark | null, id: string, protocol: number): IntegrationState {
  if (!mark) return 'none';
  const i = mark.integrations[id];
  if (!i) return 'too-old'; // an extension from before this integration existed
  if (i.protocol < protocol) return 'too-old';
  return i.on ? 'on' : 'off';
}

const subscribe = (onChange: () => void): (() => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: [MARK_ATTRIBUTE] });
  return () => observer.disconnect();
};
const snapshot = (): string | null => document.documentElement.getAttribute(MARK_ATTRIBUTE);

/** the mark, followed as the player flips a switch in the extension */
export function useExtensionMark(): ExtensionMark | null {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  return parseMark(raw);
}

export type HandoverResult =
  | { answer: 'accepted' }
  | { answer: 'refused'; reason: string }
  /** nobody answered: the extension is gone, or was reloaded under this page */
  | { answer: 'none' };

/** post a hand-over to this page's own window and wait for the extension's answer */
export function sendHandover(
  integration: string,
  protocol: number,
  payload: unknown,
  timeoutMs = 2000,
): Promise<HandoverResult> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return new Promise((resolve) => {
    const done = (r: HandoverResult): void => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(timer);
      resolve(r);
    };
    const onMessage = (event: MessageEvent): void => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const d = event.data as Record<string, unknown> | null;
      if (!d || d.bosun !== 'handover-answer' || d.id !== id) return;
      if (d.answer === 'accepted') done({ answer: 'accepted' });
      else done({ answer: 'refused', reason: typeof d.reason === 'string' ? d.reason : 'unknown' });
    };
    const timer = window.setTimeout(() => done({ answer: 'none' }), timeoutMs);
    window.addEventListener('message', onMessage);
    window.postMessage({ bosun: 'handover', id, integration, protocol, payload }, window.location.origin);
  });
}
