/**
 * Patch watch (052), the pure reader — over REAL forum data: the 200
 * newest threads of CIG's Patch Notes forum and the openings of the
 * nine LIVE threads 4.7 → 4.10.3, fetched 2026-12-10.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import {
  classifyThread,
  compareVersions,
  confirmsRelease,
  newestVersion,
  readCycle,
  readOpening,
  releaseVersion,
  versionKey,
  type ForumThread,
  type ThreadBody,
} from '../src/patchwatch.ts';

const fixture = (name: string) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)), 'utf8'));

const THREADS: ForumThread[] = fixture('spectrum-threads.json').threads;
const OPENINGS: (ThreadBody & { subject: string })[] = fixture('spectrum-live-openings.json').threads;

/** the forum as it stood at a moment: only threads posted by then */
const asOf = (iso: string) => {
  const t = Date.parse(iso) / 1000;
  return THREADS.filter((x) => x.time_created <= t);
};

it('versions: trailing zeros are the same patch, order is numeric', () => {
  expect(versionKey('4.10.0')).toBe('4.10');
  expect(versionKey('4.10')).toBe('4.10');
  expect(versionKey('5.0.0')).toBe('5');
  expect(versionKey('4.x')).toBeNull();
  expect(compareVersions('4.10', '4.9')).toBeGreaterThan(0);
  expect(compareVersions('4.10.0', '4.10')).toBe(0);
  expect(compareVersions('5.0', '4.10.3')).toBeGreaterThan(0);
  expect(newestVersion(['4.9', '4.10.0', '4.10.3', '4.10.1', 'junk'])).toBe('4.10.3');
});

it('titles: every bracket shape CIG has typed', () => {
  expect(classifyThread('[All Waves] Star Citizen Alpha 5.0 PTU Patch Notes 13392454')).toEqual({
    version: '5.0', channel: 'PTU', audience: 'all-waves', rc: null, build: '13392454', kind: 'notes',
  });
  expect(classifyThread('[All Waves] Star Citizen Alpha 4.10.3 PTU RC1 Patch Notes 13160301')).toMatchObject({
    version: '4.10.3', channel: 'PTU', rc: 1, build: '13160301',
  });
  expect(classifyThread('[All Backer PTU] Star Citizen Alpha 4.7.0 RC2 11509651 PTU Patch Notes')).toMatchObject({
    version: '4.7.0', audience: 'all-backers', rc: 2, build: '11509651',
  });
  expect(classifyThread('[Evocati PTU NDA) Star Citizen Alpha 4.4 PTU 10607776 Patch Notes')?.audience).toBe('evocati');
  expect(classifyThread('(All Waves PTU) Star Citizen Alpha 4.3.1 PTU 10228504 Patch Notes')?.audience).toBe('all-waves');
  expect(classifyThread('[All Wave] Star Citizen Alpha 4.10 PTU Patch Notes 12457370')?.audience).toBe('all-waves');
  expect(classifyThread('[Wave 3 PTU] Star Citizen Alpha 4.10.2 PTU Patch Notes 12811422')?.audience).toBe('wave-3');
  expect(classifyThread('[ETF NDA] Star Citizen Alpha 4.7 11368704 PTU Patch Notes')?.audience).toBe('evocati');
  expect(classifyThread('[NDA Evocati Playtest] Star Citizen Alpha 4.2.1 EPTU 9875737 Patch Notes')).toMatchObject({
    channel: 'PTU', audience: 'evocati',
  });
});

it('titles: LIVE notes, point-release hotfixes and the renamed hotfix thread', () => {
  expect(classifyThread('Star Citizen Alpha 4.10.3 LIVE Release Notes')).toMatchObject({
    version: '4.10.3', channel: 'LIVE', kind: 'notes', build: null,
  });
  expect(classifyThread('Star Citizen Alpha 4.5.0 10966564 LIVE Release Notes')).toMatchObject({
    version: '4.5.0', channel: 'LIVE', kind: 'notes', build: '10966564',
  });
  expect(classifyThread('Star Citizen Alpha 4.8.1 LIVE - Hotfix 11952564')).toMatchObject({
    version: '4.8.1', channel: 'LIVE', kind: 'hotfix',
  });
  expect(classifyThread('Star Citizen Alpha 4.10.3 LIVE - Hotfix Central  (Updated 11.19.2026)')?.kind).toBe('hotfix-central');
});

it('titles: what is not a build thread is nothing', () => {
  expect(classifyThread('[All Backer] TTK TTD Balance Test Tech-Preview #3')).toBeNull();
  expect(classifyThread('Star Citizen Alpha 4.5.0 PTU: Engineering Design Doc')).toBeNull();
  expect(classifyThread('[Now Closed] Star Citizen Alpha 5.0 PTU 13119881 - Genesis, QDSM, Starchitect, Mission Boards')).toBeNull();
  expect(classifyThread('Star Citizen Alpha 4.10.3 LIVE')).toBeNull();
});

it('the fixture: nearly every thread is a build thread, and no PTU title ever reads as LIVE', () => {
  const facts = THREADS.map((t) => ({ t, f: classifyThread(t.subject) }));
  expect(facts.filter((x) => x.f === null).map((x) => x.t.subject).sort()).toEqual(
    [
      '[All Backer] TTK TTD Balance Test Tech-Preview #3',
      '[Now Closed] Star Citizen Alpha 5.0 PTU 13119881 - Genesis, QDSM, Starchitect, Mission Boards',
      'Star Citizen Alpha 4.5.0 PTU: Engineering Design Doc',
    ].sort(),
  );
  for (const { t, f } of facts) {
    if (f && /\bPTU\b/.test(t.subject)) expect(f.channel, t.subject).toBe('PTU');
  }
});

it('today (2026-12-10, 4.10.3 live): 5.0 is in flight for all waves, no RC, no candidate', () => {
  const cycle = readCycle(THREADS, '4.10.3');
  expect(cycle.inFlight.map((c) => c.version)).toEqual(['5.0']);
  const five = cycle.inFlight[0];
  expect(five).toMatchObject({ audience: 'all-waves', rc: null, build: '13392454', builds: 17, live: null });
  expect(five.ptuSince?.toISOString().slice(0, 10)).toBe('2026-11-13');
  expect(five.thread?.slug).toBe('star-citizen-alpha-5-0-ptu-patch-notes-9');
  expect(cycle.candidate).toBeNull();
});

it('history replayed: each release is a candidate the hour its notes appear, and never before', () => {
  // [known live before, release, notes posted (UTC)]
  const releases: [string, string, string][] = [
    ['4.9', '4.10', '2026-08-26T12:48:00Z'],
    ['4.10.0', '4.10.1', '2026-09-16T14:53:00Z'],
    ['4.10.1', '4.10.2', '2026-10-09T12:27:00Z'],
    ['4.10.2', '4.10.3', '2026-11-12T15:17:00Z'],
    ['4.8', '4.8.1', '2026-06-06T01:30:00Z'], // a point release posted as a hotfix
  ];
  for (const [known, version, posted] of releases) {
    const at = Date.parse(posted);
    const before = readCycle(asOf(new Date(at - 10 * 60_000).toISOString()), known);
    expect(before.candidate, `${version} 10 min early`).toBeNull();
    const after = readCycle(asOf(new Date(at + 60_000).toISOString()), known);
    expect(after.candidate?.key, `${version} once posted`).toBe(versionKey(version));
  }
});

it('an RC precedes every release: the day before 4.10.3, RC1 is on record and nothing is live', () => {
  const cycle = readCycle(asOf('2026-11-11T12:00:00Z'), '4.10.2');
  const v = cycle.inFlight.find((c) => c.key === '4.10.3')!;
  expect(v).toMatchObject({ rc: 1, live: null, audience: 'all-waves' });
  expect(v.rcSince?.toISOString().slice(0, 10)).toBe('2026-11-10');
  // 5.0's one-off playtest thread of Nov 5 is not a build thread
  expect(cycle.inFlight.map((c) => c.version)).toEqual(['4.10.3']);
  // two versions in flight at once, oldest first: 4.10.3 was still in
  // PTU when a tester would already have seen 5.0 wave 1
  const both = readCycle(asOf('2026-11-14T00:00:00Z'), '4.10.2');
  expect(both.inFlight.map((c) => c.version)).toEqual(['4.10.3', '5.0']);
  expect(both.candidate?.version).toBe('4.10.3');
});

it('the renamed hotfix-central thread is never a release; an empty table declares nothing', () => {
  const central = THREADS.filter((t) => /Hotfix Central/.test(t.subject));
  expect(central.length).toBeGreaterThan(0);
  expect(readCycle(central, '4.0').candidate).toBeNull();
  expect(readCycle(THREADS, null).inFlight).toEqual([]);
});

it('a thread not posted by CIG staff is not read', () => {
  const forged: ForumThread = {
    id: 'x', slug: 'x', time_created: 1_900_000_000,
    subject: 'Star Citizen Alpha 9.9 LIVE Release Notes',
    member: { meta: { badges: [{ name: 'High Admiral' }] } },
  };
  expect(readCycle([...THREADS, forged], '4.10.3').candidate).toBeNull();
});

it('openings: all nine LIVE threads confirm their own release', () => {
  expect(OPENINGS).toHaveLength(9);
  for (const o of OPENINGS) {
    const facts = classifyThread(o.subject)!;
    const opening = readOpening(o);
    expect(opening.released, o.subject).toBe(true);
    expect(confirmsRelease(facts.version, opening), o.subject).toBe(true);
    expect(opening.ltp, o.subject).toMatch(/^(Preserved|Enabled|Not Preserved)$/);
  }
});

it('openings: the persistence line is CIG verbatim; 4.8 was the wipe', () => {
  const ltp = (subject: string) => readOpening(OPENINGS.find((o) => o.subject === subject)!).ltp;
  expect(ltp('Star Citizen Alpha 4.10.3 LIVE Release Notes')).toBe('Preserved');
  expect(ltp('Star Citizen Alpha 4.8 LIVE Release Notes')).toBe('Not Preserved');
  expect(ltp('Star Citizen Alpha 4.7 LIVE Release Notes')).toBe('Enabled');
});

it('openings: the build in the sentence is not trusted, the version is', () => {
  const o = readOpening(OPENINGS.find((x) => x.subject === 'Star Citizen Alpha 4.10.3 LIVE Release Notes')!);
  // CIG's line carries 4.10.1's build number; only x.y.z is taken
  expect(o).toMatchObject({ sentenceVersion: '4.10.3', tokenVersion: '4.10.3' });
  expect(releaseVersion('4.10.3', o)).toBe('4.10.3');
  // 4.10 is spelled 4.10.0 by the launcher (and by UEX): that is what is recorded
  const ten = readOpening(OPENINGS.find((x) => x.subject === 'Star Citizen Alpha 4.10 LIVE Release Notes')!);
  expect(releaseVersion('4.10', ten)).toBe('4.10.0');
  // the 4.8.2 notes name 4.8.1 in the sentence; the launcher token decides
  const hot = readOpening(OPENINGS.find((x) => x.subject.startsWith('Star Citizen Alpha 4.8.2 LIVE'))!);
  expect(hot).toMatchObject({ sentenceVersion: '4.8.1', tokenVersion: '4.8.2' });
  expect(confirmsRelease('4.8.2', hot)).toBe(true);
});

it('openings: another version, a PTU body or an empty body confirm nothing', () => {
  const o = readOpening(OPENINGS[0]);
  expect(confirmsRelease('5.0', o)).toBe(false);
  expect(confirmsRelease('5.0', readOpening({}))).toBe(false);
  const ptu: ThreadBody = {
    content_blocks: [{ type: 'text', data: { blocks: [
      { text: 'Alpha Patch 5.0 has been released to the PTU, and is now available to test! Patch should now show: VERSION 5.0.0-PTU.13392454.' },
    ] } }],
  };
  expect(readOpening(ptu).released).toBe(false);
});
