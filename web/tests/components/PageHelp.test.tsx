import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { PageHelp, RouteHelp } from '@/components/PageHelp/PageHelp';

const at = (path: string, ui: React.ReactNode) => render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);

describe('RouteHelp — the help button of a screen without its own', () => {
  it('opens a dialog that links the screen\'s docs page', async () => {
    at('/storage/stash', <RouteHelp />);
    await userEvent.click(screen.getByRole('button', { name: 'help: Help — Stash' }));
    expect(screen.getByText(/Read the docs for Stash at/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'docs.sc-bosun.space' })).toHaveAttribute(
      'href',
      'https://docs.sc-bosun.space/reference/web/screens/stash/',
    );
  });
  it('stands down where the page has a help button of its own, and where there is no docs page', () => {
    at('/crafting', <><PageHelp title="Reading a recipe row"><p>own text</p></PageHelp><RouteHelp /></>);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'help: Reading a recipe row' })).toBeInTheDocument();
  });
  it('shows nothing on a page with no docs page', () => {
    at('/privacy', <RouteHelp />);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('a page\'s own help gets the docs link under its text', async () => {
    at('/crafting', <PageHelp title="Reading a recipe row"><p>own text</p></PageHelp>);
    await userEvent.click(screen.getByRole('button', { name: 'help: Reading a recipe row' }));
    expect(screen.getByText('own text')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'docs.sc-bosun.space' })).toHaveAttribute(
      'href',
      'https://docs.sc-bosun.space/reference/web/screens/crafting/',
    );
  });
});
