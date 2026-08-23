import { headlineKey, orderByTier, primaryKeys, tierOf } from '@/lib/statPriority';

describe('statPriority', () => {
  it('tiers curated keys and treats the rest as tertiary', () => {
    expect(tierOf('QuantumDrive', 'quantum_speed')).toBe('primary');
    expect(tierOf('QuantumDrive', 'quantum_fuelrequirement')).toBe('secondary');
    expect(tierOf('QuantumDrive', 'health_maxhealth')).toBe('tertiary');
    expect(tierOf('QuantumDrive', 'something_new')).toBe('tertiary');
  });
  it('wildcards cover the armor family; unknown types have no opinion', () => {
    expect(tierOf('Char_Armor_Torso', 'armor_damagemitigation')).toBe('primary');
    expect(primaryKeys('Char_Armor_Helmet')).toEqual(['armor_damagemitigation']);
    expect(primaryKeys('Cargo')).toEqual([]);
    expect(primaryKeys(null)).toEqual([]);
  });
  it('orders by tier, then curated order, then input order', () => {
    const keys = ['health_maxhealth', 'weapon_tractor_maxdist', 'weapon_tractor_force', 'weapon_tractor_maxvolume'];
    expect(orderByTier('TractorBeam', keys, (k) => k)).toEqual([
      'weapon_tractor_force', 'weapon_tractor_maxvolume', 'weapon_tractor_maxdist', 'health_maxhealth',
    ]);
    // no entry: input order is kept (the "first property" convention)
    expect(orderByTier('Cargo', keys, (k) => k)).toEqual(keys);
  });
  it('headline is the primary where there is one, else the first key', () => {
    expect(headlineKey('Shield', ['health_maxhealth', 'shield_maxhealth'])).toBe('shield_maxhealth');
    expect(headlineKey('Cargo', ['health_maxhealth', 'shield_maxhealth'])).toBe('health_maxhealth');
    expect(headlineKey('Shield', [])).toBeNull();
  });
});
