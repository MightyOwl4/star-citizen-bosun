import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { PatchCycleRow } from '@/lib/patchCycle';

const state = vi.hoisted(() => ({ live: '4.10.3', cycle: [] as unknown[] }));
vi.mock('@/lib/api/patch', () => ({
  usePuVersions: () => ({ data: { current: { version: state.live, seen_at: '2026-11-13T00:06:00Z' }, history: [] } }),
  usePatchCycle: () => ({ data: state.cycle }),
}));

import { PatchWatch } from '@/components/PatchWatch/PatchWatch';

const five: PatchCycleRow = {
  version_key: '5', version: '5.0', channel: 'PTU', audience: 'all-waves', rc: null,
  build: '13405004', builds: 18, ptu_since: '2026-11-13T18:53:00Z', rc_since: null,
  thread_url: 'https://robertsspaceindustries.com/spectrum/community/SC/forum/190048/thread/x',
  live_thread_url: null, released_at: null, ltp: null,
};

beforeEach(() => {
  state.live = '4.10.3';
  state.cycle = [five];
});

it('shows the patch number and its stage, and opens what the watch knows', () => {
  render(<PatchWatch />);
  const pill = screen.getByRole('button', { name: /patch watch: 5\.0 is coming, in PTU for all waves/ });
  expect(pill).toHaveTextContent('5.0');
  expect(pill).toHaveTextContent('all waves');
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(pill);
  expect(screen.getByRole('dialog')).toHaveTextContent('5.0 is in PTU for all waves · 18 builds so far · no release candidate yet');
  expect(screen.getByRole('link', { name: /CIG’s notes/ })).toHaveAttribute('href', five.thread_url);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('a release candidate changes the tab and says what one has meant', () => {
  state.cycle = [{ ...five, rc: 1, rc_since: '2026-12-15T22:00:00Z' }];
  render(<PatchWatch />);
  const pill = screen.getByRole('button', { name: /release candidate 1/ });
  expect(pill).toHaveTextContent('RC 1');
  fireEvent.click(pill);
  expect(screen.getByText(/usually releases within days/)).toBeInTheDocument();
});

it('is absent when nothing is coming', () => {
  state.live = '5.0.0';
  const { container, rerender } = render(<PatchWatch />);
  expect(container).toBeEmptyDOMElement();
  state.live = '4.10.3';
  state.cycle = [];
  rerender(<PatchWatch />);
  expect(container).toBeEmptyDOMElement();
});
