import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { HomePage } from '@/pages/HomePage';

it('renders the app title and section links', () => {
  render(<HomePage />, { wrapper: MemoryRouter });
  // level-anchored: the why-section's h2 also says "Bosun"
  expect(
    screen.getByRole('heading', { level: 1, name: /bosun/i }),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /materials/i })).toHaveAttribute(
    'href',
    '/materials',
  );
  // anchored: the Wishlist card's blurb also says "crafting"
  expect(screen.getByRole('link', { name: /^crafting/i })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /^wishlist/i })).toHaveAttribute(
    'href',
    '/wishlist',
  );
  // the raw-data Catalog browser was removed (2026-08-16) — no card
  expect(screen.queryByRole('link', { name: /catalog/i })).not.toBeInTheDocument();
});
