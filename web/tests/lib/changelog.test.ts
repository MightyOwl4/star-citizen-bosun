import { describe, expect, it } from 'vitest';
import { CHANGELOG } from '@/changelog';

describe('changelog data', () => {
  it('is well-formed: unique semver versions, ISO dates, newest first', () => {
    const versions = CHANGELOG.map((e) => e.version);
    expect(new Set(versions).size).toBe(versions.length);
    for (const e of CHANGELOG) {
      expect(e.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e.sections.length).toBeGreaterThan(0);
      for (const s of e.sections) expect(s.items.length).toBeGreaterThan(0);
    }
    const dates = CHANGELOG.map((e) => e.date);
    expect([...dates].sort().reverse()).toEqual(dates);
  });
});
