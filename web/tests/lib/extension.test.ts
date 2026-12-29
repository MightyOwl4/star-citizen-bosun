import { afterEach, describe, expect, it } from 'vitest';
import { extensionZipUrl, integrationState, parseMark, sendHandover } from '@/lib/extension';

const mark = (on: boolean, protocol = 1) =>
  parseMark(JSON.stringify({ version: '1.0.0', integrations: { spviewer: { on, protocol } } }));

describe('the mark', () => {
  it('reads what the extension wrote, and nothing malformed', () => {
    expect(mark(true)).toEqual({ version: '1.0.0', integrations: { spviewer: { on: true, protocol: 1 } } });
    expect(parseMark(null)).toBeNull();
    expect(parseMark('not json')).toBeNull();
    expect(parseMark('{"version":1}')).toBeNull();
    expect(parseMark('{"version":"1","integrations":{"x":{"on":"yes"}}}')).toEqual({ version: '1', integrations: {} });
  });

  it('says which of the four states the integration is in', () => {
    expect(integrationState(null, 'spviewer', 1)).toBe('none');
    expect(integrationState(mark(false), 'spviewer', 1)).toBe('off');
    expect(integrationState(mark(true), 'spviewer', 1)).toBe('on');
    expect(integrationState(mark(true, 1), 'spviewer', 2)).toBe('too-old');
    // an extension from before the integration existed
    expect(integrationState(mark(true), 'erkul', 1)).toBe('too-old');
    // a newer extension still speaks to an older site
    expect(integrationState(mark(true, 3), 'spviewer', 1)).toBe('on');
  });
});

describe('extensionZipUrl', () => {
  it('is the file on this site’s own release', () => {
    expect(extensionZipUrl('1.3.0', false)).toBe(
      'https://github.com/MightyOwl4/star-citizen-bosun/releases/download/web-1.3.0/bosun-extension.zip',
    );
  });
  it('is the docs page where there is no release to point at', () => {
    expect(extensionZipUrl('1.3.0', true)).toBe('https://docs.sc-bosun.space/reference/extension/');
    expect(extensionZipUrl('0.0.0', false)).toBe('https://docs.sc-bosun.space/reference/extension/');
  });
});

describe('sendHandover', () => {
  let listener: ((e: MessageEvent) => void) | null = null;
  afterEach(() => {
    if (listener) window.removeEventListener('message', listener);
    listener = null;
  });
  // stands in for the extension's content script
  const extension = (reply: (m: Record<string, unknown>) => Record<string, unknown> | null) => {
    listener = (e: MessageEvent) => {
      const m = e.data as Record<string, unknown>;
      if (m?.bosun !== 'handover') return;
      const out = reply(m);
      if (out) window.dispatchEvent(new MessageEvent('message', { data: out, source: window, origin: window.location.origin }));
    };
    window.addEventListener('message', listener);
  };

  it('resolves with the extension’s answer to its own message', async () => {
    extension((m) => ({ bosun: 'handover-answer', id: m.id, answer: 'accepted' }));
    await expect(sendHandover('spviewer', 1, { any: 1 }, 500)).resolves.toEqual({ answer: 'accepted' });
  });

  it('passes a refusal on with its reason', async () => {
    extension((m) => ({ bosun: 'handover-answer', id: m.id, answer: 'refused', reason: 'off' }));
    await expect(sendHandover('spviewer', 1, {}, 500)).resolves.toEqual({ answer: 'refused', reason: 'off' });
  });

  it('gives up when nobody answers, and ignores an answer to another message', async () => {
    extension(() => ({ bosun: 'handover-answer', id: 'someone-else', answer: 'accepted' }));
    await expect(sendHandover('spviewer', 1, {}, 150)).resolves.toEqual({ answer: 'none' });
  });
});
