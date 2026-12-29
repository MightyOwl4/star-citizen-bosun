/**
 * In SPViewer's page, in the page's own world (074). It does three
 * things, when the content script asks and never by itself:
 *  - reads how SPViewer numbers the open ship's ports and what sits
 *    on each, from the page's own components;
 *  - opens the loadout manager;
 *  - presses Load on the one entry it is given by name.
 * It writes nothing, sends nothing, and touches no other control.
 *
 * SPViewer is a Vue application. Every port on the page is a
 * component whose properties carry the category ("cooler",
 * "weapongun"), that category's ports by key with the item on each,
 * and the items SPViewer knows for it. Read on 2026-12-29.
 */
import { TAG, type PageAnswer, type PageRequest } from './bridge';
import type { PageRead } from './entry';

interface VNode {
  component?: { props?: Record<string, unknown>; subTree?: VNode } | null;
  children?: unknown;
  suspense?: { activeBranch?: VNode } | null;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function rootNode(): { vnode: VNode; app: Record<string, unknown> } | null {
  const el = document.querySelector('#app') as (Element & { _vnode?: VNode; __vue_app__?: unknown }) | null;
  if (!el || !el._vnode || !isObject(el.__vue_app__)) return null;
  return { vnode: el._vnode, app: el.__vue_app__ };
}

/** one pass over the page's components; null when it is not the page we know */
function readOnce(): { read: PageRead; ports: number } | null {
  const root = rootNode();
  if (!root) return null;
  const categories: PageRead['categories'] = {};
  const items: PageRead['items'] = {};
  let vehicleClassName = '';
  let ports = 0;
  let budget = 200_000;

  const walk = (node: unknown, depth: number): void => {
    if (!isObject(node) || depth > 600 || budget-- <= 0) return;
    const vn = node as VNode;
    const props = vn.component?.props;
    if (props && isObject(props.port) && typeof props.port.PortName === 'string' && 'index' in props) {
      const category = typeof props.itemType === 'string' ? props.itemType : '';
      if (category) {
        ports += 1;
        if (typeof props.vehicleClassName === 'string') vehicleClassName ||= props.vehicleClassName;
        if (!categories[category] && isObject(props.selectedItem)) {
          const byKey: Record<string, string | null> = {};
          for (const [key, value] of Object.entries(props.selectedItem)) {
            if (key.endsWith('-hovered')) continue;
            byKey[key] = isObject(value) && typeof value.className === 'string' ? value.className : null;
          }
          categories[category] = byKey;
        }
        if (!items[category] && Array.isArray(props.itemList)) {
          items[category] = props.itemList
            .map((i: unknown) => (isObject(i) && typeof i.className === 'string' ? i.className : null))
            .filter((c): c is string => c !== null);
        }
      }
    }
    if (vn.component?.subTree) walk(vn.component.subTree, depth + 1);
    if (Array.isArray(vn.children)) for (const child of vn.children) walk(child, depth + 1);
    if (vn.suspense?.activeBranch) walk(vn.suspense.activeBranch, depth + 1);
  };
  walk(root.vnode, 0);
  if (ports === 0 || !vehicleClassName) return null;

  const config = isObject(root.app.config) ? root.app.config : {};
  const globals = isObject(config.globalProperties) ? config.globalProperties : {};
  const patch = typeof globals.gameversion === 'string' ? globals.gameversion : '';
  return { read: { vehicleClassName, patch, categories, items }, ports };
}

/** waits until the hull asked for is on the page and its ports have
 * stopped arriving (the same count twice running); 15 s at most */
async function read(hullClass: string): Promise<PageRead | null> {
  const until = Date.now() + 15_000;
  let last = -1;
  while (Date.now() < until) {
    const now = readOnce();
    if (now && now.read.vehicleClassName.toLowerCase() === hullClass.toLowerCase()) {
      if (now.ports === last) return now.read;
      last = now.ports;
    } else last = -1;
    await sleep(600);
  }
  return null;
}

async function find<T>(look: () => T | null, ms: number): Promise<T | null> {
  const until = Date.now() + ms;
  for (;;) {
    const hit = look();
    if (hit || Date.now() >= until) return hit;
    await sleep(200);
  }
}

const text = (el: Element): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

/** the two presses the player would make: the "Loadout (n)" button,
 * then the row that carries the entry's name. 5 s for each; when one
 * is not found nothing more is pressed. */
async function load(entryName: string): Promise<boolean> {
  const manager = await find(
    () =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        /^loadout \([1-9]\d*\)/i.test(text(b)),
      ) ?? null,
    5_000,
  );
  if (!manager) return false;
  manager.click();
  const row = await find(() => {
    for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('button.loadoutpanel-hover'))) {
      const name = b.querySelector('span');
      if (name && text(name) === entryName) return b;
    }
    return null;
  }, 5_000);
  if (!row) return false;
  row.click();
  return true;
}

const isRequest = (d: unknown): d is PageRequest =>
  isObject(d) && d.tag === TAG && d.dir === 'ask' && typeof d.id === 'string';

window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== window.location.origin || !isRequest(event.data)) return;
  const ask = event.data;
  const answer = (a: PageAnswer): void => window.postMessage(a, window.location.origin);
  if (ask.op === 'read') {
    void read(ask.hullClass).then(
      (r) => answer({ tag: TAG, dir: 'answer', id: ask.id, op: 'read', read: r }),
      () => answer({ tag: TAG, dir: 'answer', id: ask.id, op: 'read', read: null }),
    );
  } else if (ask.op === 'load') {
    void load(ask.entryName).then(
      (ok) => answer({ tag: TAG, dir: 'answer', id: ask.id, op: 'load', loaded: ok }),
      () => answer({ tag: TAG, dir: 'answer', id: ask.id, op: 'load', loaded: false }),
    );
  }
});
