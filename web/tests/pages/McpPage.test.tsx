import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { McpPage } from '@/pages/McpPage';

const URL = 'https://bosun-catalog-mcp.sc-bosun.workers.dev/mcp';

it('shows the endpoint and the connection instructions', () => {
  render(<McpPage />, { wrapper: MemoryRouter });
  expect(screen.getByRole('heading', { level: 1, name: /catalog mcp/i })).toBeInTheDocument();
  // the endpoint appears both standalone and inside the Claude Code command
  // matched as a whole word of the text, never as a substring of a
  // longer address
  const urls = screen.getAllByText(
    (_, el) => el?.tagName === 'CODE' && (el.textContent ?? '').split(/\s+/).some((word) => word === URL),
  );
  expect(urls.length).toBeGreaterThanOrEqual(2);
  expect(screen.getByText(/add custom connector/i)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /thanks/i })).toHaveAttribute('href', '/thanks');
  // no account, read-only — the page must say so
  expect(screen.getByText(/no account/i)).toBeInTheDocument();
});
