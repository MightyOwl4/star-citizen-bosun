import { fireEvent, render, screen } from '@testing-library/react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';

function setup(onPick = vi.fn()) {
  render(
    <div>
      <button>outside</button>
      <Autocomplete
        placeholder="Search…"
        query="a"
        onQuery={() => {}}
        hits={['Agricium', 'Aluminum']}
        keyOf={(h) => h}
        renderHit={(h) => h}
        onPick={onPick}
      />
    </div>,
  );
  return onPick;
}

it('opens on focus and dismisses on outside click', () => {
  setup();
  fireEvent.focus(screen.getByPlaceholderText('Search…'));
  expect(screen.getByText('Agricium')).toBeInTheDocument();
  fireEvent.mouseDown(screen.getByText('outside'));
  expect(screen.queryByText('Agricium')).not.toBeInTheDocument();
});

it('dismisses on Escape and on pick', () => {
  const onPick = setup();
  const input = screen.getByPlaceholderText('Search…');
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(screen.queryByText('Agricium')).not.toBeInTheDocument();

  fireEvent.focus(input);
  fireEvent.click(screen.getByText('Aluminum'));
  expect(onPick).toHaveBeenCalledWith('Aluminum');
  expect(screen.queryByText('Agricium')).not.toBeInTheDocument();
});

it('keyboard: arrows move the highlight, Enter picks', () => {
  const onPick = setup();
  const input = screen.getByPlaceholderText('Search…');
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onPick).toHaveBeenCalledWith('Aluminum');
  expect(screen.queryByText('Agricium')).not.toBeInTheDocument();
});

it('keyboard: Enter with no highlight picks the top hit', () => {
  const onPick = setup();
  const input = screen.getByPlaceholderText('Search…');
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onPick).toHaveBeenCalledWith('Agricium');
});

it('keyboard: ArrowUp from the top wraps to the last hit', () => {
  const onPick = setup();
  const input = screen.getByPlaceholderText('Search…');
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: 'ArrowUp' });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onPick).toHaveBeenCalledWith('Aluminum');
});

it('dividerAfter marks the row visually without touching keyboard nav (019)', () => {
  const onPick = vi.fn();
  render(
    <Autocomplete
      placeholder="Search…"
      query=""
      onQuery={() => {}}
      hits={['Recent One', 'Recent Two', 'Other']}
      keyOf={(h) => h}
      renderHit={(h) => h}
      onPick={onPick}
      dividerAfter={1}
    />,
  );
  const input = screen.getByPlaceholderText('Search…');
  fireEvent.focus(input);
  // the divider class sits on the 2nd row's <li>
  const items = screen.getAllByRole('listitem');
  expect(items[1].className).toContain('dividerAfter');
  expect(items[0].className).not.toContain('dividerAfter');
  // Arrow walks straight through: 3 downs land on the 3rd hit
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onPick).toHaveBeenCalledWith('Other');
});
