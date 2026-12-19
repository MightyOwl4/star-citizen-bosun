import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  profile: undefined as undefined | null | { id: string; handle: string; handle_chosen: boolean },
  mutate: vi.fn(),
  isPending: false,
  error: null as null | Error,
}));
vi.mock('@/lib/api/profile', () => ({
  useProfile: () => ({ data: state.profile }),
  useSetHandle: () => ({ mutate: state.mutate, isPending: state.isPending, error: state.error }),
}));

import { HandlePrompt } from '@/components/HandlePrompt/HandlePrompt';

beforeEach(() => {
  state.profile = { id: 'u-1', handle: 'Given Family', handle_chosen: false };
  state.mutate.mockClear();
  state.isPending = false;
  state.error = null;
});

it('says nothing while the row is on its way, and nothing once the handle is chosen', () => {
  state.profile = undefined;
  const { container, rerender } = render(<HandlePrompt />);
  expect(container).toBeEmptyDOMElement();
  state.profile = { id: 'u-1', handle: 'Nightjar', handle_chosen: true };
  rerender(<HandlePrompt />);
  expect(container).toBeEmptyDOMElement();
});

it('asks for a handle that was never chosen, and suggests a game name over a real one', () => {
  render(<HandlePrompt />);
  const dialog = screen.getByRole('dialog', { name: 'Choose your handle' });
  expect(dialog).toHaveTextContent('For now it is Given Family.');
  expect(dialog).toHaveTextContent('in-game name or a nickname rather than your real name');
  // the field does not start with the present name: keeping it is a choice, not the default
  expect(screen.getByLabelText('handle')).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
});

it('saves what was typed', () => {
  render(<HandlePrompt />);
  fireEvent.change(screen.getByLabelText('handle'), { target: { value: 'Nightjar' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(state.mutate).toHaveBeenCalledExactlyOnceWith('Nightjar');
});

it('refuses a handle the database would refuse, before sending it', () => {
  render(<HandlePrompt />);
  fireEvent.change(screen.getByLabelText('handle'), { target: { value: 'x' } });
  expect(screen.getByText('A handle is 2 to 32 characters.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  fireEvent.submit(screen.getByRole('dialog'));
  expect(state.mutate).not.toHaveBeenCalled();
});

it('keeping the present handle is the same write with the same text', () => {
  render(<HandlePrompt />);
  fireEvent.click(screen.getByRole('button', { name: 'Keep “Given Family”' }));
  expect(state.mutate).toHaveBeenCalledExactlyOnceWith('Given Family');
});

it('shows what the server said when a save fails', () => {
  state.error = new Error('A handle is 2 to 32 characters.');
  render(<HandlePrompt />);
  expect(screen.getByText('A handle is 2 to 32 characters.')).toBeInTheDocument();
});
