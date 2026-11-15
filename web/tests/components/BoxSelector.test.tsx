/** 043: the by-box selector and the icon that opens it */
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { BoxPicker, BoxSelector } from '@/components/BoxSelector/BoxSelector';
import type { BoxSpec } from '@/lib/boxes';

const GOLD: BoxSpec[] = [{ capacity: 1, fill: 1, count: 2 }, { capacity: 1, fill: 0.202, count: 1 }];

function Harness({ picker = false }: { picker?: boolean }) {
  const [value, setValue] = useState<BoxSpec[]>([]);
  return picker ? (
    <BoxPicker boxes={GOLD} value={value} onChange={setValue} />
  ) : (
    <BoxSelector boxes={GOLD} value={value} onChange={setValue} />
  );
}

it('a stack gets a stepper, a partial a tick; the footer sums the choice', () => {
  render(<Harness />);
  expect(screen.getByText('nothing chosen')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'one more 1 SCU box' }));
  expect(screen.getByText('1 box · 1 SCU')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.getByText('2 boxes · 1.202 SCU')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'one more 1 SCU box' }));
  expect(screen.getByText('3 boxes · 2.202 SCU')).toBeInTheDocument();
  // the stepper stops at the stack's count
  expect(screen.getByRole('button', { name: 'one more 1 SCU box' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'none' }));
  expect(screen.getByText('nothing chosen')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'all' }));
  expect(screen.getByText('3 boxes · 2.202 SCU')).toBeInTheDocument();
});

it('the icon opens the selector and shows the chosen boxes as a strip', () => {
  render(<Harness picker />);
  const icon = screen.getByRole('button', { name: 'pick boxes' });
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(icon);
  expect(screen.getByRole('dialog', { name: 'which boxes leave' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'done' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('img', { name: '1 × 1 SCU · 0.202' })).toBeInTheDocument();
  expect(icon).toHaveAttribute('title', 'by box: 1 × 1 SCU · 0.202');
});
