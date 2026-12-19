/**
 * The address of this page, for copying and for coming back to after
 * sign-in: origin, path and query — never the fragment. A sign-in
 * answer that arrives as a fragment carries the session's tokens, and
 * `window.location.href` would hand them to the clipboard (066, audit
 * F-20).
 */
export function pageLink(loc: Pick<Location, 'origin' | 'pathname' | 'search'> = window.location): string {
  return `${loc.origin}${loc.pathname}${loc.search}`;
}

const TOKEN_FRAGMENT = /(^#|&)(access_token|refresh_token|provider_token|provider_refresh_token)=/;

/**
 * This app signs in with a code exchange and never accepts tokens from
 * the address. A crafted or old-style sign-in link still makes the
 * server answer with them in the fragment — refused, but left in the
 * address bar, in the history and under every "copy link". Take them
 * out before anything reads the address. True when it did.
 */
export function stripTokenFragment(
  loc: Pick<Location, 'hash' | 'pathname' | 'search'> = window.location,
  hist: Pick<History, 'replaceState' | 'state'> = window.history,
): boolean {
  if (!TOKEN_FRAGMENT.test(loc.hash)) return false;
  hist.replaceState(hist.state, '', `${loc.pathname}${loc.search}`);
  return true;
}
