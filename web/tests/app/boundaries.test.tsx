import { render, screen } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Background, RouteBoundary } from '@/app/boundaries';

function Boom({ when = true }: { when?: boolean }): null {
  if (when) throw new Error('a row nobody could have written');
  return null;
}

let go: (to: string) => void = () => {};
function Nav() {
  go = useNavigate();
  return <nav>header</nav>;
}

// React logs a caught render error; it is the point of the test
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it('a background worker that throws stops alone: nothing shown, the page stays', () => {
  render(
    <>
      <Background>
        <Boom />
      </Background>
      <p>the page</p>
    </>,
  );
  expect(screen.getByText('the page')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('a page that throws shows the panel in its place, keeps the header, and navigating away recovers', () => {
  let broken = true;
  function Page() {
    return broken ? <Boom /> : <p>the next page</p>;
  }
  render(
    <MemoryRouter initialEntries={['/orgs/1/gear']}>
      <Nav />
      <RouteBoundary>
        <Page />
      </RouteBoundary>
    </MemoryRouter>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Something broke');
  expect(screen.getByText('header')).toBeInTheDocument();
  broken = false;
  act(() => go('/orgs/1/members'));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByText('the next page')).toBeInTheDocument();
});
