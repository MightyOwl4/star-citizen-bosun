import { describe, expect, it } from 'vitest';
import { updateAvailable } from '@/lib/appUpdate';

describe('updateAvailable — the long-lived-tab staleness check', () => {
  it('prompts when the deployed commit moved on', () => {
    expect(updateAvailable('abc1234', { version: '0.4.3', commit: 'def5678' })).toBe(true);
  });

  it('stays quiet when commits match', () => {
    expect(updateAvailable('abc1234', { version: '0.4.3', commit: 'abc1234' })).toBe(false);
  });

  it('local builds (no baked commit) never prompt', () => {
    expect(updateAvailable('', { commit: 'def5678' })).toBe(false);
  });

  it('malformed or empty fetches never prompt', () => {
    expect(updateAvailable('abc1234', null)).toBe(false);
    expect(updateAvailable('abc1234', 'not json we expected')).toBe(false);
    expect(updateAvailable('abc1234', {})).toBe(false);
    expect(updateAvailable('abc1234', { commit: '' })).toBe(false);
    expect(updateAvailable('abc1234', { commit: 42 })).toBe(false);
  });
});
