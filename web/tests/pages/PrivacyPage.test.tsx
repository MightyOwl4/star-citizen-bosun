/**
 * The Privacy page and the Terms repeat the commitment and never
 * contradict it (CLAUDE.md; audit F-12 to F-14): the sentences that
 * were wrong are gone, and what was missing is named.
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PrivacyPage } from '@/pages/PrivacyPage';
import { TermsPage } from '@/pages/TermsPage';

const text = () => document.body.textContent ?? '';

describe('PrivacyPage', () => {
  it('says what deleting does, as the commitment says it', () => {
    render(<PrivacyPage />);
    expect(text()).not.toMatch(/immediately and permanently/i);
    expect(text()).toMatch(/gone from the\s+service at once/i);
    expect(text()).toMatch(/Backups are kept for 45 days/i);
    expect(text()).toMatch(/deletions in that log are carried out again/i);
  });

  it('names every way a player’s data is shown to others, and the file they can take', () => {
    render(<PrivacyPage />);
    for (const word of ['A lens', 'A share link', 'An organisation', 'UEX', 'SCMDB', 'An AI chat']) {
      expect(screen.getAllByText(new RegExp(word)).length, word).toBeGreaterThan(0);
    }
    expect(text()).toMatch(/Download my data/);
  });

  it('names who else is involved, and where', () => {
    render(<PrivacyPage />);
    for (const who of ['Supabase', 'Vercel', 'Amazon Web Services', 'Cloudflare', 'Sentry', 'Picture hosts']) {
      expect(screen.getByText(who), who).toBeInTheDocument();
    }
    expect(text()).toMatch(/EU \(Stockholm\)/);
    expect(text()).toMatch(/Sentry \(United States\)/);
  });

  it('says what the operator can see, and what is kept about sellers and other players', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { name: 'What the operator can see' })).toBeInTheDocument();
    expect(text()).toMatch(/seller’s UEX username\s+included/);
    const links = screen.getAllByRole('link', { name: /commitment/i });
    expect(links.every((a) => a.getAttribute('href')?.endsWith('/COMMITMENT.md'))).toBe(true);
  });
});

describe('TermsPage', () => {
  it('promises the file and the notice the commitment promises', () => {
    render(<TermsPage />);
    expect(text()).not.toMatch(/immediately and permanently/i);
    expect(text()).toMatch(/from the backups after 45 days/);
    expect(text()).toMatch(/at least 30 days ahead/);
  });
});
