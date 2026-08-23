import { heroImageCandidates, heroImageUrl } from '@/lib/heroImage';

it('walks wiki thumbs down to the original; other hosts pass through', () => {
  const thumb = 'https://media.starcitizen.tools/thumb/0/03/L-21_Wolf.png/600px-L-21_Wolf.png.webp';
  expect(heroImageCandidates(thumb)).toEqual([
    'https://media.starcitizen.tools/thumb/0/03/L-21_Wolf.png/1600px-L-21_Wolf.png.webp',
    'https://media.starcitizen.tools/thumb/0/03/L-21_Wolf.png/1200px-L-21_Wolf.png.webp',
    'https://media.starcitizen.tools/0/03/L-21_Wolf.png',
    thumb,
  ]);
  expect(heroImageUrl(thumb)).toContain('1600px');
  expect(heroImageCandidates('https://cstone.space/uifimages/x.png')).toEqual(['https://cstone.space/uifimages/x.png']);
  expect(heroImageCandidates(null)).toEqual([]);
});
