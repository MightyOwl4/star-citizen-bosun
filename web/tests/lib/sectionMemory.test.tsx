import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { forgetSections, rememberSection, sectionHome, SectionRedirect } from '@/lib/sectionMemory';

beforeEach(() => forgetSections());

it('remembers the last tab (with its query) per section, never the section root itself', () => {
  expect(sectionHome('/storage', '/storage/materials')).toBe('/storage/materials');
  rememberSection('/storage/history', '?ch=lost');
  rememberSection('/trade/log', '');
  rememberSection('/storage', '');
  rememberSection('/fleet/abc', '');
  expect(sectionHome('/storage', '/storage/materials')).toBe('/storage/history?ch=lost');
  expect(sectionHome('/trade', '/trade/market')).toBe('/trade/log');
  expect(sectionHome('/wishlist', '/wishlist/plan')).toBe('/wishlist/plan');
});

it('the section root redirects to the remembered tab', () => {
  rememberSection('/storage/stash', '');
  render(
    <MemoryRouter initialEntries={['/storage']}>
      <Routes>
        <Route path="/storage" element={<SectionRedirect section="/storage" fallback="/storage/materials" />} />
        <Route path="/storage/stash" element={<p>stash</p>} />
        <Route path="/storage/materials" element={<p>materials</p>} />
      </Routes>
    </MemoryRouter>,
  );
  expect(screen.getByText('stash')).toBeInTheDocument();
});
