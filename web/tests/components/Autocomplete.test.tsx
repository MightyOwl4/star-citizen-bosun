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
