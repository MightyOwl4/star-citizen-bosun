import { describe, expect, it } from 'vitest';
import { parseImageDims } from '../src/images.ts';

const bytes = (...parts: Array<number[] | string>): Uint8Array => {
  const flat: number[] = [];
  for (const p of parts) {
    if (typeof p === 'string') for (const c of p) flat.push(c.charCodeAt(0));
    else flat.push(...p);
  }
  return new Uint8Array(flat);
};

describe('parseImageDims', () => {
  it('reads PNG IHDR', () => {
    const b = bytes(
      [0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a],
      [0, 0, 0, 13], 'IHDR',
      [0, 0, 0x02, 0x8c], // 652
      [0, 0, 0x05, 0x14], // 1300
    );
    expect(parseImageDims(b)).toEqual({ width: 652, height: 1300, mime: 'image/png' });
  });

  it('reads JPEG SOF0, skipping prior segments', () => {
    const b = bytes(
      [0xff, 0xd8],
      [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00], // APP0, 4-byte segment
      [0xff, 0xc0, 0x00, 0x0b, 0x08],
      [0x01, 0xa4], // height 420
      [0x03, 0x56], // width 854
      [0x03, 0x00, 0x00, 0x00],
    );
    expect(parseImageDims(b)).toEqual({ width: 854, height: 420, mime: 'image/jpeg' });
  });

  it('reads lossless WebP (VP8L)', () => {
    const w = 600 - 1;
    const h = 337 - 1;
    const bits = w | (h << 14);
    const b = bytes(
      'RIFF', [0, 0, 0, 0], 'WEBP', 'VP8L', [0, 0, 0, 0],
      [0x2f],
      [bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff, (bits >> 24) & 0xff],
      [0, 0, 0, 0, 0],
    );
    expect(parseImageDims(b)).toEqual({ width: 600, height: 337, mime: 'image/webp' });
  });

  it('reads extended WebP (VP8X)', () => {
    const b = bytes(
      'RIFF', [0, 0, 0, 0], 'WEBP', 'VP8X', [0, 0, 0, 0],
      [0, 0, 0, 0], // flags + reserved
      [0x57, 0x02, 0x00], // 600-1
      [0x50, 0x01, 0x00], // 337-1
    );
    expect(parseImageDims(b)).toEqual({ width: 600, height: 337, mime: 'image/webp' });
  });

  it('rejects garbage', () => {
    expect(parseImageDims(bytes('not an image at all, sorry'))).toBeNull();
    expect(parseImageDims(new Uint8Array(0))).toBeNull();
  });
});
