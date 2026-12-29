/**
 * The extension's own page (074): the integrations, a switch each,
 * off until the player turns one on. Turning one on makes the BROWSER
 * ask about that site; refusing leaves the switch off.
 */
import { DOCS_URL, INTEGRATIONS, type Integration } from '../integrations/index';
import { SWITCHES_KEY, type ToBackground } from '../messages';

const send = (m: ToBackground): Promise<unknown> => chrome.runtime.sendMessage(m);

async function isOn(i: Integration): Promise<boolean> {
  const stored = await chrome.storage.local.get(SWITCHES_KEY);
  const on = (stored[SWITCHES_KEY] ?? {}) as Record<string, boolean>;
  return on[i.id] === true && (await chrome.permissions.contains({ origins: i.origins }));
}

function row(i: Integration): HTMLLIElement {
  const li = document.createElement('li');
  const label = document.createElement('label');
  const box = document.createElement('input');
  box.type = 'checkbox';
  const name = document.createElement('span');
  name.textContent = i.name;
  const site = document.createElement('span');
  site.className = 'site';
  site.textContent = i.site;
  label.append(box, name, site);
  const sentence = document.createElement('p');
  sentence.className = 'sentence';
  sentence.textContent = i.sentence;
  li.append(label, sentence);

  void isOn(i).then((on) => (box.checked = on));
  box.addEventListener('change', () => {
    void (async () => {
      box.disabled = true;
      try {
        if (box.checked) {
          // asked here, from the click: the browser shows its own question
          const granted = await chrome.permissions.request({ origins: i.origins });
          box.checked = granted && (await send({ type: 'set-integration', id: i.id, on: true })) === true;
        } else {
          await send({ type: 'set-integration', id: i.id, on: false });
          box.checked = false;
        }
      } catch {
        box.checked = await isOn(i);
      } finally {
        box.disabled = false;
      }
    })();
  });
  return li;
}

document.getElementById('integrations')!.append(...INTEGRATIONS.map(row));
document.getElementById('version')!.textContent = `version ${chrome.runtime.getManifest().version}`;
(document.getElementById('docs') as HTMLAnchorElement).href = DOCS_URL;
