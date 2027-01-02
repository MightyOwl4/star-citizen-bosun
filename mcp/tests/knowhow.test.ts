import { describe, expect, it } from 'vitest';
import { GUIDE_TOPICS, INSTRUCTIONS, PROMPTS } from '../src/knowhow.ts';

describe('guide topics', () => {
  it('covers the advertised set', () => {
    expect(Object.keys(GUIDE_TOPICS).sort()).toEqual(
      [
        'crafting', 'market', 'mining', 'qualities', 'start', 'versions',
        'upgrades', 'signatures', 'stealth', 'power', 'shields', 'armor', 'quantum',
        'quantum_travel',
      ].sort(),
    );
  });

  it('carries the load-bearing domain rules', () => {
    expect(GUIDE_TOPICS.qualities).toMatch(/q500/);
    expect(GUIDE_TOPICS.qualities).toMatch(/EXACT/);
    expect(GUIDE_TOPICS.qualities).toMatch(/blacklist/i);
    expect(GUIDE_TOPICS.market).toMatch(/never smoothed/i);
    expect(GUIDE_TOPICS.market).toMatch(/bracket/i);
    expect(GUIDE_TOPICS.crafting).toMatch(/FIRST option/i);
    expect(GUIDE_TOPICS.versions).toMatch(/crafting_data_version/);
    expect(GUIDE_TOPICS.start).toMatch(/wipes/i);
  });

  it('mechanics topics keep their guard rails (054)', () => {
    expect(GUIDE_TOPICS.upgrades).toMatch(/no formula/i);
    expect(GUIDE_TOPICS.upgrades).toMatch(/Ask what the ship does/);
    expect(GUIDE_TOPICS.signatures).toMatch(/never quote one/i); // no invented detection range
    // the 4.7 model: the formula with its source, CS on ping, power is assist range
    expect(GUIDE_TOPICS.signatures).toMatch(/\(emission - ambient x \(1 - piercing\)\) x sensitivity/);
    expect(GUIDE_TOPICS.signatures).toMatch(/spviewer\.eu/);
    expect(GUIDE_TOPICS.signatures).toMatch(/only to an active PING/);
    expect(GUIDE_TOPICS.signatures).toMatch(/does NOT change how far it detects/);
    expect(GUIDE_TOPICS.armor).toMatch(/NO hull armor thresholds/);
    expect(GUIDE_TOPICS.power).toMatch(/WHOLE NUMBER ADDED/);
    expect(GUIDE_TOPICS.shields).toMatch(/45%/);
    expect(GUIDE_TOPICS.quantum).toMatch(/does NOT change spool/);
    expect(GUIDE_TOPICS.quantum).toMatch(/SCU of quantum fuel\s+per Gm/);
    expect(GUIDE_TOPICS.quantum).toMatch(/fabricator_fuel_figure[\s\S]*never compute\s+range/);
    expect(GUIDE_TOPICS.stealth).toMatch(/does NOT change a component's signature/);
    expect(GUIDE_TOPICS.quantum_travel).toMatch(/APPROXIMATE/);
    expect(GUIDE_TOPICS.quantum_travel).toMatch(/CC BY-SA/);
    expect(GUIDE_TOPICS.quantum_travel).toMatch(/Ve is NOT in Bosun's data/);
    expect(INSTRUCTIONS).toMatch(/ship_ports/);
  });

  it('instructions point at the guide and the tool chain', () => {
    expect(INSTRUCTIONS).toMatch(/guide\(/);
    expect(INSTRUCTIONS).toMatch(/find_entity/);
  });

  it('carries the calibrated quality model and known-gaps warning', () => {
    expect(GUIDE_TOPICS.crafting).not.toMatch(/divide by 10/i); // the derailment of 2026-11-07
    expect(GUIDE_TOPICS.crafting).toMatch(/craft_outcome/);
    expect(GUIDE_TOPICS.crafting).toMatch(/0\.04/);
    expect(GUIDE_TOPICS.crafting).toMatch(/NOT a q330 shopping list/);
    expect(GUIDE_TOPICS.crafting).toMatch(/ROUNDED DOWN/);
    expect(GUIDE_TOPICS.mining).toMatch(/KNOWN DATA GAPS/);
    expect(GUIDE_TOPICS.mining).toMatch(/field_notes/);
    expect(INSTRUCTIONS).toMatch(/craft_outcome/);
  });
});

describe('field notes', () => {
  it('sadaryx carries the curated sources, dated', async () => {
    const { FIELD_NOTES } = await import('../src/knowhow.ts');
    const n = FIELD_NOTES.sadaryx;
    expect(n.as_of).toMatch(/4\.10/);
    expect(n.notes.join(' ')).toMatch(/QV Breaker/);
    expect(n.notes.join(' ')).toMatch(/rounds DOWN/);
  });
});

describe('prompts', () => {
  it('each prompt embeds its required args in the built text', () => {
    for (const p of PROMPTS) {
      const args = Object.fromEntries(p.args.map((a) => [a.name, `__${a.name}__`]));
      const built = p.build(args);
      for (const a of p.args.filter((a) => a.required)) {
        expect(built).toContain(`__${a.name}__`);
      }
      expect(built).toMatch(/guide\(/); // every workflow routes through the know-how
    }
  });

  it('price-check works without the optional quality', () => {
    const p = PROMPTS.find((x) => x.name === 'price-check')!;
    expect(p.build({ material: 'Gold' })).toMatch(/tier structure/);
    expect(p.build({ material: 'Gold', quality: '900' })).toMatch(/quality 900/);
  });
});

// 2026-12-12: a signed-in chat was told "no account, no user data" and
// "SIGNED IN" in the same instructions.
describe('instructions agree with the connection', () => {
  it('claims "no user data" only signed out', async () => {
    const k = await import('../src/knowhow.ts');
    expect(k.INSTRUCTIONS).toContain('no account, no user data');
    expect(k.INSTRUCTIONS).not.toContain('PUBLIC_ONLY');
    expect(k.INSTRUCTIONS_SIGNED_IN_BASE).not.toContain('no user data');
    expect(k.INSTRUCTIONS_SIGNED_IN_BASE).not.toContain('PUBLIC_ONLY');
    expect(k.INSTRUCTIONS_SIGNED_IN_BASE).toContain('Read-only.');
  });
});

describe('quantum topic covers routing', () => {
  it('names the dog-leg and what it costs', async () => {
    const k = await import('../src/knowhow.ts');
    const t = (k.GUIDE_TOPICS as Record<string, string>).quantum;
    expect(t).toContain('dog-leg');
    expect(t).toContain('Interdiction');
    expect(t).toContain('not game data');
  });
});

// owner's correction 2026-12-12: OM camping needs no interdiction device
describe('quantum topic keeps interdiction and OM camping apart', () => {
  it('says no interdiction device is needed at an OM point', async () => {
    const k = await import('../src/knowhow.ts');
    const t = (k.GUIDE_TOPICS as Record<string, string>).quantum;
    expect(t).toContain('No interdiction device is needed there');
    expect(t).toContain('cooldown ends and the next target is locked');
  });
});

describe('power and shields redundancy', () => {
  it('the power topic carries the several-plants rule with its source', () => {
    expect(GUIDE_TOPICS.power).toContain('SEVERAL PLANTS DO NOT SUM');
    expect(GUIDE_TOPICS.power).toContain('= 22, not 36');
    expect(GUIDE_TOPICS.power).toContain('community-derived');
  });
  it('the shields topic says only two generators run', () => {
    expect(GUIDE_TOPICS.shields).toContain('at most TWO shield generators');
  });
});
