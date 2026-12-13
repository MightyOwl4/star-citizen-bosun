import { expect, it } from 'vitest';
import { ageWords, exactBalance, formatBalance, placeName } from '@/lib/logbook';

it('a balance reads at a glance: one decimal at most, trailing zero dropped', () => {
  expect(formatBalance(11_300_000)).toBe('11.3M');
  expect(formatBalance(900_000)).toBe('900k');
  expect(formatBalance(50_400)).toBe('50.4k');
  expect(formatBalance(742)).toBe('742');
  expect(formatBalance(10_062_299)).toBe('10.1M');
  expect(formatBalance(10_000_000)).toBe('10M');
  expect(formatBalance(1_000)).toBe('1k');
  expect(formatBalance(999)).toBe('999');
  expect(formatBalance(0)).toBe('0');
});

it('never shows a thousand thousands', () => {
  expect(formatBalance(999_949)).toBe('999.9k');
  expect(formatBalance(999_950)).toBe('1M');
  expect(formatBalance(999_999)).toBe('1M');
  expect(formatBalance(2_500_000_000)).toBe('2.5B');
});

it('the exact figure is for the tooltip', () => {
  expect(exactBalance(10_062_299)).toBe('10,062,299 aUEC');
});

it('ages are short', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  expect(ageWords('2026-12-13T11:59:40Z', now)).toBe('now');
  expect(ageWords('2026-12-13T11:46:00Z', now)).toBe('14 min');
  expect(ageWords('2026-12-13T09:00:00Z', now)).toBe('3 h');
  expect(ageWords('2026-12-10T12:00:00Z', now)).toBe('3 d');
  expect(ageWords('2026-12-13T12:05:00Z', now)).toBe('now'); // a clock ahead of ours
  expect(ageWords(null, now)).toBe('');
});

it('a place is named from the table, else as the game wrote it', () => {
  const names = { RR_P6_LEO: 'Ruin Station' };
  expect(placeName('RR_P6_LEO', names)).toBe('Ruin Station');
  expect(placeName('RR_ARC_L1', names)).toBe('RR ARC L1');
  expect(placeName('Stanton1_HurdynMining_HDMSStanhope', names)).toBe('HurdynMining HDMSStanhope');
  expect(placeName('#3170699229', names)).toBe('Unknown place');
  expect(placeName(null, names)).toBe('');
});
