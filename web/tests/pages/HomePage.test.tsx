import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { HomePage } from '@/pages/HomePage';

it('renders the app title and section links', () => {
  render(<HomePage />, { wrapper: MemoryRouter });
  expect(screen.getByRole('heading', { name: /bosun/i })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /materials/i })).toHaveAttribute(
    'href',
    '/materials',
  );
  expect(screen.getByRole('link', { name: /crafting/i })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /catalog/i })).toHaveAttribute(
    'href',
    '/catalog',
  );
});
