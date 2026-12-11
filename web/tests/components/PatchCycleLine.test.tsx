import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { PatchCycleRow } from '@/lib/patchCycle';

const state = vi.hoisted(() => ({ live: '4.10.3', cycle: [] as unknown[] }));
vi.mock('@/lib/api/patch', () => ({
  usePuVersions: () => ({ data: { current: { version: state.live, seen_at: '2026-11-13T00:06:00Z' }, history: [] } }),
  usePatchCycle: () => ({ data: state.cycle }),
}));

import { PatchCycleLine } from '@/components/PatchCycleLine/PatchCycleLine';

const five: PatchCycleRow = {
  version_key: '5', version: '5.0', channel: 'PTU', audience: 'all-waves', rc: null,
  build: '13392454', builds: 17, ptu_since: '2026-11-13T18:53:00Z', rc_since: null,
  thread_url: 'https://robertsspaceindustries.com/spectrum/community/SC/forum/190048/thread/x',
  live_thread_url: null, released_at: null, ltp: null,
};

beforeEach(() => {
  state.live = '4.10.3';
  state.cycle = [five];
});

it('says what is coming and links to CIG’s notes', () => {
  render(<PatchCycleLine />);
  expect(screen.getByText(/5\.0 is in PTU for all waves · 17 builds so far · no release candidate yet/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /CIG’s notes/ })).toHaveAttribute('href', five.thread_url);
});

it('the every-page strip stays silent until a release candidate is out', () => {
  const { container, rerender } = render(<PatchCycleLine only="rc" />);
  expect(container).toBeEmptyDOMElement();
  state.cycle = [{ ...five, rc: 1, rc_since: '2026-12-15T22:00:00Z' }];
  rerender(<PatchCycleLine only="rc" />);
  expect(screen.getByText(/release candidate 1 since/)).toBeInTheDocument();
  expect(screen.getByText(/usually releases within days/)).toBeInTheDocument();
});

it('is gone the moment the patch is live, and never links off CIG’s site', () => {
  state.live = '5.0.0';
  const { container, rerender } = render(<PatchCycleLine />);
  expect(container).toBeEmptyDOMElement();
  state.live = '4.10.3';
  state.cycle = [{ ...five, thread_url: 'https://example.com/x' }];
  rerender(<PatchCycleLine />);
  expect(screen.getByText(/5\.0 is in PTU/)).toBeInTheDocument();
  expect(screen.queryByRole('link')).toBeNull();
});
