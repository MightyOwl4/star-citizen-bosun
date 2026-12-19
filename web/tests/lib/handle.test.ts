import { describe, expect, it } from 'vitest';
import { handleProblem, tidyHandle } from '@/lib/handle';

describe('handle — the rule the database enforces, said before the round trip', () => {
  it('tidies white space the way the trigger does', () => {
    expect(tidyHandle('  Ace \n  Pilot ')).toBe('Ace Pilot');
  });

  it('2 to 32 characters after tidying, counted as characters', () => {
    expect(handleProblem('x')).toMatch(/2 to 32/);
    expect(handleProblem('   y   ')).toMatch(/2 to 32/);
    expect(handleProblem('z'.repeat(33))).toMatch(/2 to 32/);
    expect(handleProblem('ab')).toBeNull();
    expect(handleProblem('z'.repeat(32))).toBeNull();
    // 32 astral characters are 64 UTF-16 units and still one handle
    expect(handleProblem('𝒜'.repeat(32))).toBeNull();
  });

  it('one line of plain text', () => {
    expect(handleProblem('two\u0007bells')).toMatch(/plain text/);
    expect(handleProblem('Mighty Owl 4')).toBeNull();
  });
});
