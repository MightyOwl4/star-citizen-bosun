import { describe, expect, it } from 'vitest';
import { parseHandover } from '../src/protocol';

const ship = { id: 'a1', name: 'M80', hullClass: 'ORIG_m80', hullName: 'M80' };
const port = { path: ['hardpoint_cooler'], itemClass: 'COOL_JSPN_S02_FrostStarEX_SCItem', stock: false };

describe('parseHandover', () => {
  it('takes a well-formed hand-over and keeps only what it knows', () => {
    const out = parseHandover({
      ship: { ...ship, handle: 'someone' },
      ports: [{ ...port, craft: { Shell: 700, Coolant: 850 }, extra: 1 }],
    });
    expect(out).toEqual({ ship, ports: [{ ...port, craft: { Shell: 700, Coolant: 850 } }] });
  });

  it('takes an empty port', () => {
    expect(parseHandover({ ship, ports: [{ path: ['a'], itemClass: null, stock: false }] })?.ports[0].itemClass).toBeNull();
  });

  it.each([
    ['no ship', { ports: [] }],
    ['a class name with markup', { ship: { ...ship, hullClass: 'x"><script>' }, ports: [] }],
    ['an empty path', { ship, ports: [{ ...port, path: [] }] }],
    ['a path seven deep', { ship, ports: [{ ...port, path: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }] }],
    ['an item class with a slash', { ship, ports: [{ ...port, itemClass: 'a/b' }] }],
    ['no stock flag', { ship, ports: [{ path: ['a'], itemClass: 'b' }] }],
    ['a quality above 1000', { ship, ports: [{ ...port, craft: { Shell: 1001 } }] }],
    ['a quality that is not whole', { ship, ports: [{ ...port, craft: { Shell: 700.5 } }] }],
    ['a craft level on an empty port', { ship, ports: [{ path: ['a'], itemClass: null, stock: false, craft: { Shell: 1 } }] }],
    ['too many ports', { ship, ports: Array.from({ length: 401 }, () => port) }],
  ])('refuses %s', (_what, raw) => {
    expect(parseHandover(raw)).toBeNull();
  });
});
