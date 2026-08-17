import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { TabStrip } from '@/components/TabStrip/TabStrip';

const TABS = [
  { to: '/storage/materials', label: 'Materials' },
  { to: '/storage/logistics', label: 'Logistics', badge: 3 },
  { to: '/storage/refinement', label: 'Refinement log', badge: 0 },
];

it('renders tabs as links with reserve-width labels', () => {
  render(<TabStrip tabs={TABS} />, { wrapper: MemoryRouter });
  const materials = screen.getByRole('link', { name: /materials/i });
  expect(materials).toHaveAttribute('href', '/storage/materials');
  // the data-label attribute feeds the ::after bold-width trick —
  // without it, labels shift when the active weight kicks in
  expect(materials).toHaveAttribute('data-label', 'Materials');
});

it('shows a badge only when the count is positive', () => {
  render(<TabStrip tabs={TABS} />, { wrapper: MemoryRouter });
  expect(screen.getByText('3')).toBeInTheDocument();
  expect(screen.queryByText('0')).not.toBeInTheDocument();
});

it('renders the action slot at the strip end', () => {
  render(
    <TabStrip tabs={TABS} action={<button>+ Add</button>} />,
    { wrapper: MemoryRouter },
  );
  expect(screen.getByRole('button', { name: '+ Add' })).toBeInTheDocument();
});
