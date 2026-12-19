import { expect, it, vi } from 'vitest';
import { pageLink, stripTokenFragment } from '@/lib/pageLink';

it('a copied link is origin, path and query — never the fragment', () => {
  expect(pageLink({ origin: 'https://sc-bosun.space', pathname: '/l/abc', search: '?item=x&q=700' })).toBe(
    'https://sc-bosun.space/l/abc?item=x&q=700',
  );
});

it('takes sign-in tokens out of the address, keeping the page and its query', () => {
  const replaceState = vi.fn();
  const state = { idx: 3 };
  const did = stripTokenFragment(
    { hash: '#access_token=aaa&expires_in=3600&refresh_token=bbb&token_type=bearer', pathname: '/l/abc', search: '?item=x' },
    { replaceState, state },
  );
  expect(did).toBe(true);
  expect(replaceState).toHaveBeenCalledExactlyOnceWith(state, '', '/l/abc?item=x');
  for (const hash of ['#refresh_token=bbb', '#type=recovery&provider_token=ccc']) {
    replaceState.mockClear();
    expect(stripTokenFragment({ hash, pathname: '/', search: '' }, { replaceState, state })).toBe(true);
    expect(replaceState).toHaveBeenCalledExactlyOnceWith(state, '', '/');
  }
});

it('leaves every other fragment alone', () => {
  const replaceState = vi.fn();
  for (const hash of ['', '#section', '#error=access_denied&error_description=nope', '#my_access_token=x']) {
    expect(stripTokenFragment({ hash, pathname: '/', search: '' }, { replaceState, state: null })).toBe(false);
  }
  expect(replaceState).not.toHaveBeenCalled();
});
