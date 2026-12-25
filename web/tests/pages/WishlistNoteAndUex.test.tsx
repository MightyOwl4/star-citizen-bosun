/**
 * 071: the two small controls a wish gained — its one-line note, and
 * the UEX switch with the minimum to keep in stock.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/session', () => ({ currentUserId: () => 'user-1', isSignedIn: () => true }));

import { NoteLine, UexControls } from '@/pages/WishlistPage';

describe('NoteLine', () => {
  it('shows nothing without a note, and the note as a line to click', () => {
    const onEditing = vi.fn();
    const { container, rerender } = render(<NoteLine note={null} editing={false} onEditing={onEditing} onSave={vi.fn()} />);
    expect(container.textContent).toBe('');
    rerender(<NoteLine note="for my Guardian" editing={false} onEditing={onEditing} onSave={vi.fn()} />);
    fireEvent.click(screen.getByText('for my Guardian'));
    expect(onEditing).toHaveBeenCalledWith(true);
  });

  it('saves the trimmed text on Enter, and an emptied note as none', () => {
    const onSave = vi.fn();
    const onEditing = vi.fn();
    const { unmount } = render(<NoteLine note={null} editing onEditing={onEditing} onSave={onSave} />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    expect(input.maxLength).toBe(60);
    fireEvent.change(input, { target: { value: '  for trade on UEX ' } });
    expect(screen.getByText('19/60')).toBeTruthy();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSave).toHaveBeenCalledWith('for trade on UEX');
    expect(onEditing).toHaveBeenCalledWith(false);
    unmount();

    onSave.mockClear();
    render(<NoteLine note="old" editing onEditing={onEditing} onSave={onSave} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '   ' } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    expect(onSave).toHaveBeenCalledWith(null);
  });

  it('Escape leaves the note as it was', () => {
    const onSave = vi.fn();
    render(<NoteLine note="old" editing onEditing={vi.fn()} onSave={onSave} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'new' } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('UexControls', () => {
  const status = { craftable: 2, quality: 874, stock: 1, minStock: 3, short: 2, stashSet: null };

  it('off: only the switch; flipping it writes uex', () => {
    const onMeta = vi.fn();
    render(<UexControls on={false} minStock={null} status={undefined} onMeta={onMeta} what="item" />);
    expect(screen.queryByPlaceholderText('—')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onMeta).toHaveBeenCalledWith({ uex: true });
  });

  it('on: the minimum is a whole number, empty or zero is none', () => {
    const onMeta = vi.fn();
    render(<UexControls on minStock={null} status={status} onMeta={onMeta} what="item" />);
    const min = screen.getByPlaceholderText('—') as HTMLInputElement;
    fireEvent.change(min, { target: { value: '3x.5' } });
    expect(min.value).toBe('35');
    fireEvent.blur(min);
    expect(onMeta).toHaveBeenCalledWith({ uex_min_stock: 35 });
    onMeta.mockClear();
    fireEvent.change(min, { target: { value: '0' } });
    fireEvent.blur(min);
    // none before, none after: nothing to write
    expect(onMeta).not.toHaveBeenCalled();
    expect(min.value).toBe('');
  });

  it('shows the stock, with what stands behind the wish on hover', () => {
    render(<UexControls on minStock={3} status={status} onMeta={vi.fn()} what="item" />);
    // the line is the stock alone; the rest is one hover away
    const line = screen.getByText('1 in stock');
    expect(line.title).toMatch(/2 craftable.*q874.*under the minimum of 3, craft 2/);
  });
});
