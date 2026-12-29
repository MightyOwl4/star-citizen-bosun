/**
 * The service worker (074): keeps the switches, opens an
 * integration's tab and holds the hand-over for it.
 *
 * It makes no network request. `chrome.tabs.create` opens a tab the
 * player asked for; everything else is the browser's own storage.
 */
import { BOSUN_ORIGINS, INTEGRATIONS, integrationById, type Integration } from './integrations/index';
import { SWITCHES_KEY, type HandoverReply, type PendingSpviewer, type ToBackground } from './messages';
import { parseHandover } from './protocol';

declare const __DEV_ORIGIN__: string | null;

const bosunOrigins = (): string[] => [...BOSUN_ORIGINS, ...(__DEV_ORIGIN__ ? [__DEV_ORIGIN__] : [])];

async function switches(): Promise<Record<string, boolean>> {
  const stored = await chrome.storage.local.get(SWITCHES_KEY);
  const value: unknown = stored[SWITCHES_KEY];
  return typeof value === 'object' && value !== null ? (value as Record<string, boolean>) : {};
}

const hasSite = (i: Integration): Promise<boolean> => chrome.permissions.contains({ origins: i.origins });

async function registered(): Promise<Set<string>> {
  return new Set((await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id));
}

async function register(i: Integration): Promise<void> {
  const have = await registered();
  const missing = i.scripts.filter((s) => !have.has(s.id));
  if (missing.length === 0) return;
  await chrome.scripting.registerContentScripts(
    missing.map((s) => ({
      id: s.id,
      matches: i.origins,
      js: [s.file],
      world: s.world,
      runAt: 'document_idle' as const,
    })),
  );
}

async function unregister(i: Integration): Promise<void> {
  const have = await registered();
  const ids = i.scripts.map((s) => s.id).filter((id) => have.has(id));
  if (ids.length > 0) await chrome.scripting.unregisterContentScripts({ ids });
}

/** the stored switches follow what the browser actually grants: a
 * switch is on only while its site is granted, and its scripts are
 * registered only while it is on */
async function settle(): Promise<void> {
  const now = await switches();
  const next: Record<string, boolean> = {};
  for (const i of INTEGRATIONS) {
    const on = now[i.id] === true && (await hasSite(i));
    next[i.id] = on;
    await (on ? register(i) : unregister(i));
  }
  if (JSON.stringify(next) !== JSON.stringify(now)) await chrome.storage.local.set({ [SWITCHES_KEY]: next });
}

async function setIntegration(id: string, on: boolean): Promise<boolean> {
  const i = integrationById(id);
  if (!i) return false;
  const now = await switches();
  // the settings page asked the browser already (it must be asked
  // from a click); here it is only checked
  const granted = on && (await hasSite(i));
  await chrome.storage.local.set({ [SWITCHES_KEY]: { ...now, [id]: granted } });
  if (granted) await register(i);
  else {
    await unregister(i);
    await chrome.permissions.remove({ origins: i.origins }).catch(() => false);
  }
  return granted;
}

const pendingKey = (tabId: number): string => `pending:${tabId}`;

async function takeHandover(m: Extract<ToBackground, { type: 'handover' }>): Promise<HandoverReply> {
  const i = integrationById(m.integration);
  if (!i) return { answer: 'refused', reason: 'unknown' };
  if ((await switches())[i.id] !== true || !(await hasSite(i))) return { answer: 'refused', reason: 'off' };
  if (m.protocol !== i.protocol) return { answer: 'refused', reason: 'too-old' };
  const handover = parseHandover(m.payload);
  if (!handover) return { answer: 'refused', reason: 'malformed' };
  // SPViewer opens a hull by its class name, lower case
  const url = `https://www.spviewer.eu/performance?ship=${encodeURIComponent(handover.ship.hullClass.toLowerCase())}`;
  const tab = await chrome.tabs.create({ url });
  if (tab.id === undefined) return { answer: 'refused', reason: 'unknown' };
  const pending: PendingSpviewer = { integration: 'spviewer', stage: 'new', handover };
  await chrome.storage.session.set({ [pendingKey(tab.id)]: pending });
  return { answer: 'accepted' };
}

// the settings page opens in a tab of its own, so it is told by its
// address: one of the extension's own pages. A content script's
// sender carries the address of the site it runs on, never this.
const fromOptions = (sender: chrome.runtime.MessageSender): boolean =>
  sender.id === chrome.runtime.id && sender.url !== undefined && sender.url.startsWith(chrome.runtime.getURL(''));
const fromOrigin = (sender: chrome.runtime.MessageSender, origins: readonly string[]): boolean => {
  if (sender.tab?.id === undefined || !sender.url) return false;
  try {
    return origins.includes(new URL(sender.url).origin);
  } catch {
    return false;
  }
};
const SPVIEWER_ORIGIN = ['https://www.spviewer.eu'];

async function answer(m: ToBackground, sender: chrome.runtime.MessageSender): Promise<unknown> {
  switch (m.type) {
    case 'set-integration':
      return fromOptions(sender) ? setIntegration(m.id, m.on) : false;
    case 'handover':
      return fromOrigin(sender, bosunOrigins()) ? takeHandover(m) : { answer: 'refused', reason: 'unknown' };
    case 'spviewer:pending': {
      if (!fromOrigin(sender, SPVIEWER_ORIGIN)) return null;
      const key = pendingKey(sender.tab!.id!);
      return (await chrome.storage.session.get(key))[key] ?? null;
    }
    case 'spviewer:written': {
      if (!fromOrigin(sender, SPVIEWER_ORIGIN)) return null;
      const key = pendingKey(sender.tab!.id!);
      const was = (await chrome.storage.session.get(key))[key] as PendingSpviewer | undefined;
      if (!was) return null;
      const next: PendingSpviewer = {
        ...was,
        stage: 'written',
        entryName: m.entryName,
        carried: m.carried,
        notCarried: m.notCarried,
      };
      await chrome.storage.session.set({ [key]: next });
      return true;
    }
    case 'spviewer:done':
      if (!fromOrigin(sender, SPVIEWER_ORIGIN)) return null;
      await chrome.storage.session.remove(pendingKey(sender.tab!.id!));
      return true;
  }
}

chrome.runtime.onMessage.addListener((m: ToBackground, sender, sendResponse) => {
  answer(m, sender).then(sendResponse, () => sendResponse(null));
  return true; // the answer comes later
});

chrome.runtime.onInstalled.addListener(() => void settle());
chrome.runtime.onStartup.addListener(() => void settle());
chrome.permissions.onRemoved.addListener(() => void settle());
chrome.tabs.onRemoved.addListener((tabId) => void chrome.storage.session.remove(pendingKey(tabId)));
// the toolbar icon opens the settings page
chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());
