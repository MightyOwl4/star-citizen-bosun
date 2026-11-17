import { describe, expect, it, vi } from 'vitest';
import {
  MAX_IMAGE_BYTES,
  carryForwardImages,
  emptyKnownImages,
  fetchDims,
  imageUrlAllowed,
  parseImageDims,
  readCapped,
} from '../src/images.ts';
import type { Snapshot } from '../src/normalize.ts';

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

const PNG_652x1300 = bytes(
  [0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a],
  [0, 0, 0, 13], 'IHDR',
  [0, 0, 0x02, 0x8c],
  [0, 0, 0x05, 0x14],
);

/** A body that starts with `head` and then streams zeros forever, counting what was pulled. */
function endlessBody(head: Uint8Array, chunk = 4096) {
  const pulled = { bytes: 0, cancelled: false };
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(head);
      pulled.bytes += head.length;
    },
    pull(controller) {
      controller.enqueue(new Uint8Array(chunk));
      pulled.bytes += chunk;
    },
    cancel() {
      pulled.cancelled = true;
    },
  });
  return { stream, pulled };
}

describe('imageUrlAllowed', () => {
  it('accepts the wiki media hosts over https only', () => {
    expect(imageUrlAllowed('https://media.starcitizen.tools/f/f0/Ace_interceptor_helmet.png')).toBe(true);
    expect(imageUrlAllowed('https://starcitizen.tools/thumb/2/2f/Cargo_-_Metal.png')).toBe(true);
    expect(imageUrlAllowed('http://media.starcitizen.tools/f/f0/x.png')).toBe(false);
  });
  it('rejects everything else, including lookalikes and garbage', () => {
    expect(imageUrlAllowed('https://evil.example/starcitizen.tools/x.png')).toBe(false);
    expect(imageUrlAllowed('https://media.starcitizen.tools.evil.example/x.png')).toBe(false);
    expect(imageUrlAllowed('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(imageUrlAllowed('not a url')).toBe(false);
  });
});

describe('readCapped', () => {
  it('stops at the cap and cancels the rest of an endless stream', async () => {
    const { stream, pulled } = endlessBody(PNG_652x1300, 1000);
    const out = await readCapped(stream, 2500);
    expect(out.length).toBe(2500);
    expect(parseImageDims(out)).toEqual({ width: 652, height: 1300, mime: 'image/png' });
    // the cap plus the stream's read-ahead (one chunk in flight, one queued) — never the whole body
    expect(pulled.bytes).toBeLessThanOrEqual(2500 + 2 * 1000);
    expect(pulled.cancelled).toBe(true);
  });
  it('returns a short body whole', async () => {
    const out = await readCapped(new Blob([PNG_652x1300.slice()]).stream(), 2 ** 20);
    expect(out).toEqual(PNG_652x1300);
  });
  it('tolerates a missing body', async () => {
    expect((await readCapped(null, 10)).length).toBe(0);
  });
});

describe('fetchDims', () => {
  it('never calls fetch for a host off the allow-list', async () => {
    const fetchImpl = vi.fn();
    expect(await fetchDims('https://evil.example/x.png', fetchImpl)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('asks for a byte range without following redirects, and reads at most the cap', async () => {
    const { stream, pulled } = endlessBody(PNG_652x1300);
    const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) => new Response(stream, { status: 200 }));
    const dims = await fetchDims('https://media.starcitizen.tools/f/f0/x.png', fetchImpl);
    expect(dims).toEqual({ width: 652, height: 1300, mime: 'image/png' });
    const init = fetchImpl.mock.calls[0]![1];
    expect(init.redirect).toBe('manual');
    expect((init.headers as Record<string, string>).range).toMatch(/^bytes=0-\d+$/);
    expect(pulled.bytes).toBeLessThanOrEqual(MAX_IMAGE_BYTES + 2 * 4096);
    expect(pulled.cancelled).toBe(true);
  });
  it('treats a redirect as "no image"', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: 'https://evil.example/x.png' } }),
    );
    expect(await fetchDims('https://media.starcitizen.tools/f/f0/x.png', fetchImpl)).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('carryForwardImages', () => {
  const L22 = 'df2166dd-70ba-4b10-90ee-bb2ae203b3e8';
  const L22_IMG = 'https://media.starcitizen.tools/thumb/4/4a/L-22.jpg/600px-L-22.jpg.webp';
  const snapshotWith = (vehicles: Array<{ uuid: string; image_url: string | null }>) =>
    ({
      materials: new Map([['m1', { uuid: 'm1', image_url: null }]]),
      items: new Map([['i1', { uuid: 'i1', image_url: 'https://x/i1-new.png' }]]),
      locations: [{ uuid: 'l1', image_url: null }],
      vehicles,
    }) as unknown as Snapshot;

  it('keeps the previous image for a record the wiki shows imageless, and only then', () => {
    // 4.10.3 (2026-11-13): the API answered images: [] for the L-22
    // while 4.10.2 pictured it; the Caterpillar got its image back
    const known = emptyKnownImages();
    known.vehicles.set(L22, L22_IMG);
    known.vehicles.set('cat', 'https://x/cat-old.png');
    known.items.set('i1', 'https://x/i1-old.png');
    const s = snapshotWith([
      { uuid: L22, image_url: null },
      { uuid: 'cat', image_url: 'https://x/cat-new.png' },
      { uuid: 'brand-new', image_url: null },
    ]);
    expect(carryForwardImages(s, known)).toEqual({ materials: 0, items: 0, locations: 0, vehicles: 1 });
    expect(s.vehicles.map((v) => v.image_url)).toEqual([L22_IMG, 'https://x/cat-new.png', null]);
    expect(s.items.get('i1')?.image_url).toBe('https://x/i1-new.png'); // the wiki's wins
  });

  it('covers every image table and counts per table', () => {
    const known = emptyKnownImages();
    known.materials.set('m1', 'https://x/m1.png');
    known.locations.set('l1', 'https://x/l1.png');
    const s = snapshotWith([]);
    expect(carryForwardImages(s, known)).toEqual({ materials: 1, items: 0, locations: 1, vehicles: 0 });
    expect(s.materials.get('m1')?.image_url).toBe('https://x/m1.png');
    expect(s.locations[0].image_url).toBe('https://x/l1.png');
  });

  it('is a no-op without a previous version', () => {
    const s = snapshotWith([{ uuid: L22, image_url: null }]);
    expect(carryForwardImages(s, emptyKnownImages())).toEqual({ materials: 0, items: 0, locations: 0, vehicles: 0 });
    expect(s.vehicles[0].image_url).toBeNull();
  });
});
