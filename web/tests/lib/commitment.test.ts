/**
 * Guards for COMMITMENT.md, sections 2 and 3: nothing is for sale and
 * nobody is tracked. The web app ships no analytics, advertising or
 * payment code.
 *
 * The list of what the app is built from is closed: a package added to
 * `dependencies` fails here until it has been looked at and written
 * down — that is the review, on purpose.
 */
import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import indexHtml from '../../index.html?raw';

// every code file the app is built from, as text (style files hold no code)
const SOURCES = import.meta.glob<string>('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Everything the browser is sent, and what each is for. */
const SHIPPED: Record<string, string> = {
  '@fontsource/barlow': 'the body font, served from the site itself',
  '@fontsource/ibm-plex-mono': 'the figures font, served from the site itself',
  '@fontsource/michroma': 'the display font, served from the site itself',
  '@sentry/react': 'error reports only — no session ping, no replay (lib/sentry, audit F-19)',
  '@supabase/supabase-js': "the player's own account and data",
  '@tanstack/react-query': 'request caching, in the browser',
  react: 'the interface',
  'react-dom': 'the interface',
  'react-router': 'pages and addresses',
};

/** Names that mean tracking, advertising or taking money. */
const NEVER = [
  /google-?analytics/i,
  /googletagmanager/i,
  /\bgtag\s*\(/i,
  /doubleclick/i,
  /adsbygoogle|googlesyndication/i,
  /facebook\.net|fbq\s*\(/i,
  /\b(mixpanel|amplitude|posthog|plausible|matomo|hotjar|fullstory|umami|segment\.com|clarity\.ms)\b/i,
  /@vercel\/(analytics|speed-insights)/i,
  // "stripe" alone is a coloured band in a tier mark; the service is named by its addresses
  /stripe\.com|js\.stripe|@stripe\//i,
  /\b(paypal|patreon|ko-fi|buymeacoffee)\b/i,
];

describe('the commitment: nothing for sale, nobody tracked', () => {
  it('the patterns catch what they are for, and not a coloured stripe', () => {
    const caught = (text: string) => NEVER.some((p) => p.test(text));
    for (const bad of [
      "gtag('config', 'G-1')",
      'https://www.googletagmanager.com/gtm.js',
      "import { Analytics } from '@vercel/analytics/react'",
      'posthog.init(key)',
      'https://js.stripe.com/v3',
      'https://ko-fi.com/someone',
    ]) {
      expect(caught(bad), bad).toBe(true);
    }
    expect(caught('a stripe of colour down the left edge')).toBe(false);
  });

  it('what the app is built from is the reviewed list, exactly', () => {
    expect(Object.keys(pkg.dependencies).sort()).toEqual(Object.keys(SHIPPED).sort());
  });

  it('the page loads no script and no style from another site', () => {
    const outside = [...indexHtml.matchAll(/<(script|link|img|iframe)\b[^>]*\b(src|href)=["'](https?:)?\/\/[^"']+/gi)];
    expect(outside.map((m) => m[0])).toEqual([]);
  });

  it('no source file names a tracker, an advertiser or a payment service', () => {
    const files = { ...SOURCES, '/index.html': indexHtml };
    expect(Object.keys(files).length).toBeGreaterThan(100);
    const hits: string[] = [];
    for (const [file, text] of Object.entries(files)) {
      for (const pattern of NEVER) {
        if (pattern.test(text)) hits.push(`${file}: ${pattern}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
