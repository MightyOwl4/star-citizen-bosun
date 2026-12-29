/**
 * On spviewer.eu, only while the integration is on (074). It acts
 * only in a tab the extension itself opened for a hand-over; on any
 * other visit to SPViewer it asks the background once, hears "nothing
 * waiting", and does nothing.
 *
 * With a hand-over waiting:
 *  1. it has the page script read the hull's ports;
 *  2. it writes ONE saved loadout into SPViewer's own storage in this
 *     browser (or merges into the one it wrote for this ship before),
 *     and remembers which entry is this ship's;
 *  3. it reloads the page once, so SPViewer's own list has the entry,
 *     and has the page script press Load on it;
 *  4. it says in one line what happened.
 * Nothing is written unless SPViewer's storage looks as expected.
 */
import LZString from 'lz-string';
import type { PendingSpviewer, ToBackground } from '../../messages';
import { TAG, type PageAnswer, type PageRequest } from './bridge';
import { blankPerfs, buildEntry, entryName, type LoadoutData, type NotCarried, type PageRead } from './entry';

const DB = 'SCSPVDatabase';
const STORE = 'vehiclesLoadout';
/** ship id in Bosun → the entry written for it */
const NOTES_KEY = 'spviewer.notes';

interface Note {
  entryId: number;
  name: string;
  hull: string;
}

interface SavedEntry {
  id?: number;
  vehicleClassName: string;
  vehicleName: string;
  isSpaceship: boolean;
  isVehicle: boolean;
  loadoutName: string;
  loadoutDescription: string;
  build: string;
  patch: string;
  date: number;
  loadoutPerfs: unknown;
  loadoutData: string;
}

const send = <T>(m: ToBackground): Promise<T> => chrome.runtime.sendMessage(m) as Promise<T>;

type Ask = PageRequest extends infer R ? (R extends PageRequest ? Omit<R, 'tag' | 'dir' | 'id'> : never) : never;

let asked = 0;
function askPage<A extends PageAnswer>(request: Ask, ms: number): Promise<A | null> {
  const id = `${Date.now()}-${++asked}`;
  return new Promise((resolve) => {
    const done = (a: A | null): void => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      resolve(a);
    };
    const onMessage = (event: MessageEvent): void => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const d = event.data as Partial<PageAnswer> | null;
      if (d && d.tag === TAG && d.dir === 'answer' && d.id === id) done(d as A);
    };
    const timer = setTimeout(() => done(null), ms);
    window.addEventListener('message', onMessage);
    window.postMessage({ tag: TAG, dir: 'ask', id, ...request }, window.location.origin);
  });
}

const promised = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** SPViewer's own database, or null when it is not there or not as
 * expected. Never creates or upgrades it: that is SPViewer's to do. */
function openStore(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    const request = indexedDB.open(DB);
    request.onupgradeneeded = () => {
      // it did not exist: back out, so nothing of ours is left behind
      request.transaction?.abort();
    };
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.close();
        return resolve(null);
      }
      const store = db.transaction(STORE, 'readonly').objectStore(STORE);
      const ok = store.keyPath === 'id' && store.autoIncrement && store.indexNames.contains('vehicleClassName');
      if (!ok) db.close();
      resolve(ok ? db : null);
    };
  });
}

function unpack(packed: unknown): LoadoutData | null {
  if (typeof packed !== 'string') return null;
  try {
    const data: unknown = JSON.parse(LZString.decompressFromEncodedURIComponent(packed));
    return typeof data === 'object' && data !== null && !Array.isArray(data) ? (data as LoadoutData) : null;
  } catch {
    return null;
  }
}

async function notes(): Promise<Record<string, Note>> {
  const stored = await chrome.storage.local.get(NOTES_KEY);
  return (stored[NOTES_KEY] ?? {}) as Record<string, Note>;
}

function line(text: string, details: string[] = []): void {
  document.getElementById('bosun-extension-line')?.remove();
  const bar = document.createElement('div');
  bar.id = 'bosun-extension-line';
  bar.style.cssText =
    'position:fixed;top:0;left:0;right:0;z-index:2147483000;padding:8px 44px 8px 16px;' +
    'background:#1b1f25;color:#e6e8eb;border-bottom:2px solid #e0a84a;' +
    'font:14px/1.45 system-ui,sans-serif;text-align:center;';
  const main = document.createElement('div');
  main.textContent = `Bosun extension — ${text}`;
  bar.append(main);
  for (const d of details) {
    const row = document.createElement('div');
    row.style.cssText = 'font-size:12.5px;color:#b6bdc6;';
    row.textContent = d;
    bar.append(row);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '×';
  close.title = 'close';
  close.style.cssText =
    'position:absolute;top:4px;right:10px;background:none;border:0;color:#e6e8eb;font-size:20px;cursor:pointer;';
  close.addEventListener('click', () => bar.remove());
  bar.append(close);
  document.documentElement.append(bar);
}

const NEEDS_NEWER =
  'SPViewer is not as this extension knows it, so nothing was written. The integration needs a newer Bosun extension.';

const said = (n: NotCarried): string =>
  n.reason === 'item'
    ? `Not carried over: ${n.item} on ${n.port} — SPViewer does not know this component.`
    : `Not carried over: ${n.item ?? 'the empty port'} on ${n.port} — SPViewer has no such port.`;

async function write(pending: PendingSpviewer): Promise<void> {
  const { handover } = pending;
  const answer = await askPage<Extract<PageAnswer, { op: 'read' }>>(
    { op: 'read', hullClass: handover.ship.hullClass },
    17_000,
  );
  const page: PageRead | null = answer?.read ?? null;
  const db = page ? await openStore() : null;
  if (!page || !db) {
    db?.close();
    await send({ type: 'spviewer:done' });
    return line(NEEDS_NEWER);
  }
  try {
    const all = await notes();
    const note = all[handover.ship.id];
    const read = db.transaction(STORE, 'readonly').objectStore(STORE);
    const ofHull = (await promised(
      read.index('vehicleClassName').getAll(page.vehicleClassName),
    )) as SavedEntry[];
    // this ship's own entry: still there, and still under the name it was given
    const mine = note ? ofHull.find((e) => e.id === note.entryId && e.loadoutName === note.name) : undefined;
    const existing = mine ? unpack(mine.loadoutData) : null;
    const built = buildEntry(handover, page, existing);
    const name = mine
      ? mine.loadoutName
      : entryName(
          handover.ship.name,
          ofHull.map((e) => e.loadoutName),
        );
    const entry: SavedEntry = {
      ...(mine ? { id: mine.id } : {}),
      vehicleClassName: page.vehicleClassName,
      vehicleName: mine?.vehicleName ?? handover.ship.hullName,
      isSpaceship: mine?.isSpaceship ?? true,
      isVehicle: mine?.isVehicle ?? false,
      loadoutName: name,
      loadoutDescription: mine?.loadoutDescription ?? 'Handed over from SC Bosun',
      build: 'LIVE',
      patch: page.patch || mine?.patch || '',
      date: Date.now(),
      loadoutPerfs: mine?.loadoutPerfs ?? blankPerfs(),
      loadoutData: LZString.compressToEncodedURIComponent(JSON.stringify(built.loadoutData)),
    };
    const tx = db.transaction(STORE, 'readwrite');
    const entryId = Number(await promised(tx.objectStore(STORE).put(entry)));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    await chrome.storage.local.set({
      [NOTES_KEY]: { ...all, [handover.ship.id]: { entryId, name, hull: page.vehicleClassName } satisfies Note },
    });
    await send({ type: 'spviewer:written', entryName: name, carried: built.carried, notCarried: built.notCarried });
    // once, so that SPViewer's own list of saved loadouts has the entry
    window.location.reload();
  } catch {
    await send({ type: 'spviewer:done' });
    line(NEEDS_NEWER);
  } finally {
    db.close();
  }
}

async function load(pending: PendingSpviewer): Promise<void> {
  const name = pending.entryName ?? '';
  await send({ type: 'spviewer:done' });
  // the hull must be on the page before its loadout can be loaded
  await askPage({ op: 'read', hullClass: pending.handover.ship.hullClass }, 17_000);
  const answer = await askPage<Extract<PageAnswer, { op: 'load' }>>({ op: 'load', entryName: name }, 12_000);
  const details = (pending.notCarried ?? []).map(said);
  if (answer?.loaded) line(`loaded “${name}”.`, details);
  else line(`saved as “${name}”. Open the loadout manager and load it.`, details);
}

void (async () => {
  const pending = await send<PendingSpviewer | null>({ type: 'spviewer:pending' }).catch(() => null);
  if (!pending) return;
  if (pending.stage === 'new') await write(pending);
  else await load(pending);
})();
