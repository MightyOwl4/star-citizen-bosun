import { describe, expect, it } from 'vitest';
import { docsFor, docsUrl } from '@/lib/docs';

describe('docsFor', () => {
  it('finds the screen page by route prefix, tabs and ids included', () => {
    expect(docsFor('/storage/materials')?.path).toBe('reference/web/screens/materials/');
    expect(docsFor('/fleet/abc-123')?.name).toBe('Fleet');
    expect(docsFor('/logbook/wealth')?.name).toBe('Logbook');
    expect(docsFor('/settings/integrations/uex')?.path).toBe('reference/web/settings/integrations-uex/');
  });
  it('a prefix is a whole segment; pages with nothing to look up have none', () => {
    expect(docsFor('/tradewinds')).toBeNull();
    expect(docsFor('/')).toBeNull();
    expect(docsFor('/privacy')).toBeNull();
    expect(docsFor('/l/some-share')).toBeNull();
  });
  it('builds the address', () => {
    expect(docsUrl('reference/web/screens/stash/')).toBe('https://docs.sc-bosun.space/reference/web/screens/stash/');
  });
});
