import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Maintenance } from '@/lib/maintenance';
import { MaintenanceBanner } from '@/components/MaintenanceBanner/MaintenanceBanner';

const move = vi.hoisted(() => ({ now: null as Maintenance | null }));
vi.mock('@/lib/maintenance', () => ({
  get MAINTENANCE() {
    return move.now;
  },
}));

describe('MaintenanceBanner', () => {
  beforeEach(() => {
    move.now = null;
  });

  it('shows the notice while the project is being moved', () => {
    move.now = { note: 'Preparing for 1.0 — bumpy for a day or two.', downloadsPaused: true };
    render(<MaintenanceBanner />);
    expect(screen.getByRole('status')).toHaveTextContent('Preparing for 1.0 — bumpy for a day or two.');
  });

  it('is nothing when only the download is still paused', () => {
    move.now = { note: null, downloadsPaused: true };
    const { container } = render(<MaintenanceBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('is nothing at all once the move is over', () => {
    const { container } = render(<MaintenanceBanner />);
    expect(container).toBeEmptyDOMElement();
  });
});
