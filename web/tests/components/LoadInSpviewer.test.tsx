import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoadInSpviewer } from '@/components/LoadInSpviewer/LoadInSpviewer';
import type { HandoverOutput } from '@/lib/handover';

const HANDOVER: HandoverOutput = {
  handover: {
    ship: { id: 's1', name: 'M80', hullClass: 'ORIG_m80', hullName: 'M80' },
    ports: [{ path: ['hardpoint_cooler'], itemClass: 'COOL_A', stock: false }],
  },
  heldBack: [],
};

const setMark = (integrations: Record<string, { on: boolean; protocol: number }> | null): void => {
  if (integrations === null) document.documentElement.removeAttribute('data-bosun-extension');
  else document.documentElement.setAttribute('data-bosun-extension', JSON.stringify({ version: '1.0.0', integrations }));
};

/** stands in for the extension's content script; answers every hand-over */
function extension(answer: Record<string, unknown>): { seen: unknown[]; stop: () => void } {
  const seen: unknown[] = [];
  const listener = (e: MessageEvent) => {
    const m = e.data as Record<string, unknown>;
    if (m?.bosun !== 'handover') return;
    seen.push(m);
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { bosun: 'handover-answer', id: m.id, ...answer },
        source: window,
        origin: window.location.origin,
      }),
    );
  };
  window.addEventListener('message', listener);
  return { seen, stop: () => window.removeEventListener('message', listener) };
}

const press = (): void => {
  fireEvent.click(screen.getByRole('button', { name: 'Load in SPViewer' }));
};

afterEach(() => setMark(null));

describe('Load in SPViewer', () => {
  it('without the extension: says what is needed and links the download and the docs', () => {
    const build = vi.fn(() => HANDOVER);
    render(<LoadInSpviewer build={build} />);
    press();
    expect(screen.getByRole('dialog')).toHaveTextContent('This needs the Bosun extension');
    expect(screen.getByRole('link', { name: 'How to install it' })).toHaveAttribute(
      'href',
      'https://docs.sc-bosun.space/reference/extension/',
    );
    expect(screen.getByRole('link', { name: 'Download the extension' })).toBeInTheDocument();
    expect(build).not.toHaveBeenCalled();
  });

  it('with the integration off: says how to turn it on', () => {
    setMark({ spviewer: { on: false, protocol: 1 } });
    render(<LoadInSpviewer build={() => HANDOVER} />);
    press();
    expect(screen.getByRole('dialog')).toHaveTextContent('integration is off');
  });

  it('with an extension that does not know the integration: asks for the newer one', () => {
    setMark({});
    render(<LoadInSpviewer build={() => HANDOVER} />);
    press();
    expect(screen.getByRole('dialog')).toHaveTextContent('older than this site needs');
  });

  it('with the integration on: hands the loadout over and shows no popup', async () => {
    setMark({ spviewer: { on: true, protocol: 1 } });
    const ext = extension({ answer: 'accepted' });
    render(<LoadInSpviewer build={() => HANDOVER} />);
    press();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    ext.stop();
    expect(ext.seen).toHaveLength(1);
    expect(ext.seen[0]).toMatchObject({ integration: 'spviewer', protocol: 1, payload: HANDOVER.handover });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Opening SPViewer…' })).toBeInTheDocument();
  });

  it('names what is held back before anything is sent, and sends on Continue', async () => {
    setMark({ spviewer: { on: true, protocol: 1 } });
    const ext = extension({ answer: 'accepted' });
    render(
      <LoadInSpviewer
        build={() => ({ ...HANDOVER, heldBack: [{ port: 'hardpoint_cooler', part: 'Frost-Star', reason: 'fit' }] })}
      />,
    );
    press();
    expect(screen.getByRole('dialog')).toHaveTextContent('Frost-Star on hardpoint_cooler does not fit this port');
    expect(ext.seen).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    ext.stop();
    expect(ext.seen).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so when the extension refuses', async () => {
    setMark({ spviewer: { on: true, protocol: 1 } });
    const ext = extension({ answer: 'refused', reason: 'off' });
    render(<LoadInSpviewer build={() => HANDOVER} />);
    press();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    ext.stop();
    expect(screen.getByRole('dialog')).toHaveTextContent('integration is off in the Bosun extension');
  });

  it('says so when the hull has no class name', () => {
    setMark({ spviewer: { on: true, protocol: 1 } });
    render(<LoadInSpviewer build={() => ({ handover: null, heldBack: [] })} />);
    press();
    expect(screen.getByRole('dialog')).toHaveTextContent('no class name for this hull');
  });
});
