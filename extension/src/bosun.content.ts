/**
 * On Bosun's own site, always (074). Two jobs:
 *  - the mark: one attribute on the page's root element saying the
 *    extension is here, its version and which integrations are on.
 *    That is all Bosun's page ever reads from the extension;
 *  - a hand-over the page posts to its own window is passed to the
 *    background, and the answer is posted back.
 * It reads nothing else from the page and keeps nothing.
 */
import { INTEGRATIONS } from './integrations/index';
import { SWITCHES_KEY, type HandoverReply, type ToBackground } from './messages';
import { MARK_ATTRIBUTE, type HandoverAnswer, type HandoverMessage, type Mark } from './protocol';

async function writeMark(): Promise<void> {
  const stored = await chrome.storage.local.get(SWITCHES_KEY);
  const on = (stored[SWITCHES_KEY] ?? {}) as Record<string, boolean>;
  const mark: Mark = {
    version: chrome.runtime.getManifest().version,
    integrations: Object.fromEntries(
      INTEGRATIONS.map((i) => [i.id, { on: on[i.id] === true, protocol: i.protocol }]),
    ),
  };
  document.documentElement.setAttribute(MARK_ATTRIBUTE, JSON.stringify(mark));
}

void writeMark();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && SWITCHES_KEY in changes) void writeMark();
});

const isHandover = (d: unknown): d is HandoverMessage => {
  if (typeof d !== 'object' || d === null) return false;
  const m = d as Record<string, unknown>;
  return (
    m.bosun === 'handover' &&
    typeof m.id === 'string' &&
    m.id.length <= 100 &&
    typeof m.integration === 'string' &&
    typeof m.protocol === 'number'
  );
};

window.addEventListener('message', (event) => {
  // the page's own window and origin only: a frame or another site cannot hand anything over
  if (event.source !== window || event.origin !== window.location.origin) return;
  if (!isHandover(event.data)) return;
  const { id, integration, protocol, payload } = event.data;
  const message: ToBackground = { type: 'handover', integration, protocol, payload };
  const reply = (r: HandoverReply | null): void => {
    const out: HandoverAnswer =
      r && r.answer === 'accepted'
        ? { bosun: 'handover-answer', id, answer: 'accepted' }
        : { bosun: 'handover-answer', id, answer: 'refused', reason: r && r.answer === 'refused' ? r.reason : 'unknown' };
    window.postMessage(out, window.location.origin);
  };
  chrome.runtime.sendMessage(message).then(reply, () => reply(null));
});
