/**
 * UEX's marketplace categories for goods — the tree on the left of
 * its Marketplace page — by UEX's own ids, as its public `categories`
 * list gave them on 2026-12-25. A watch (072) may name one.
 *
 * A copy, not a live read: a category UEX adds later is missing here
 * until this list is refreshed. A watch made from a pasted link keeps
 * such a category all the same and shows it by its number.
 */
export interface UexCategory {
  id: number;
  section: string;
  name: string;
}

export const UEX_CATEGORIES: readonly UexCategory[] = [
  { id: 1, section: 'Armor', name: 'Arms' },
  { id: 2, section: 'Armor', name: 'Backpacks' },
  { id: 7, section: 'Armor', name: 'Full Set' },
  { id: 3, section: 'Armor', name: 'Helmets' },
  { id: 4, section: 'Armor', name: 'Legs' },
  { id: 5, section: 'Armor', name: 'Torso' },
  { id: 82, section: 'Avionics', name: 'Flight Blade' },
  { id: 83, section: 'Avionics', name: 'Radar' },
  { id: 72, section: 'Clothing', name: 'Dresses' },
  { id: 68, section: 'Clothing', name: 'Eyeware' },
  { id: 8, section: 'Clothing', name: 'Footwear' },
  { id: 15, section: 'Clothing', name: 'Full Set' },
  { id: 9, section: 'Clothing', name: 'Gloves' },
  { id: 10, section: 'Clothing', name: 'Hats' },
  { id: 11, section: 'Clothing', name: 'Jackets' },
  { id: 12, section: 'Clothing', name: 'Jumpsuits' },
  { id: 13, section: 'Clothing', name: 'Legwear' },
  { id: 14, section: 'Clothing', name: 'Shirts' },
  { id: 36, section: 'Commodities', name: 'Commodities' },
  { id: 87, section: 'Commodities', name: 'Harvestables' },
  { id: 69, section: 'Consumable', name: 'Consumable' },
  { id: 111, section: 'Data', name: 'Cards' },
  { id: 37, section: 'Data', name: 'Points of Interest' },
  { id: 112, section: 'Data', name: 'Storage' },
  { id: 75, section: 'Decorations', name: 'Decorations' },
  { id: 107, section: 'Flair', name: 'Surface' },
  { id: 20, section: 'Liveries', name: 'Liveries' },
  { id: 16, section: 'Miscellaneous', name: 'Consumables' },
  { id: 65, section: 'Miscellaneous', name: 'Container' },
  { id: 62, section: 'Miscellaneous', name: 'Drinks' },
  { id: 63, section: 'Miscellaneous', name: 'Foods' },
  { id: 61, section: 'Miscellaneous', name: 'Miscellaneous' },
  { id: 74, section: 'Module', name: 'Module' },
  { id: 38, section: 'Other', name: 'Other' },
  { id: 17, section: 'Personal Weapons', name: 'Attachments' },
  { id: 18, section: 'Personal Weapons', name: 'Personal Weapons' },
  { id: 86, section: 'Propulsion', name: 'Jump Modules' },
  { id: 81, section: 'Systems', name: 'Batteries' },
  { id: 19, section: 'Systems', name: 'Coolers' },
  { id: 84, section: 'Systems', name: 'Gravity Generator' },
  { id: 103, section: 'Systems', name: 'Life Support Generator' },
  { id: 21, section: 'Systems', name: 'Power Plants' },
  { id: 22, section: 'Systems', name: 'Quantum Drives' },
  { id: 23, section: 'Systems', name: 'Shield Generators' },
  { id: 73, section: 'Technology', name: 'Mobiglas' },
  { id: 24, section: 'Undersuits', name: 'Undersuits' },
  { id: 64, section: 'Utility', name: 'Container' },
  { id: 25, section: 'Utility', name: 'Docking Collars' },
  { id: 26, section: 'Utility', name: 'External Fuel Tanks' },
  { id: 109, section: 'Utility', name: 'Fabricator' },
  { id: 27, section: 'Utility', name: 'Fuel Nozzle' },
  { id: 28, section: 'Utility', name: 'Gadgets' },
  { id: 29, section: 'Utility', name: 'Mining Laser Heads' },
  { id: 30, section: 'Utility', name: 'Mining Modules' },
  { id: 110, section: 'Utility', name: 'Salvage Beams' },
  { id: 31, section: 'Utility', name: 'Scraper Beams' },
  { id: 67, section: 'Utility', name: 'Tractor Beams' },
  { id: 90, section: 'Vehicle Weapons', name: 'Bomb Racks' },
  { id: 70, section: 'Vehicle Weapons', name: 'Bombs' },
  { id: 32, section: 'Vehicle Weapons', name: 'Guns' },
  { id: 33, section: 'Vehicle Weapons', name: 'Missile Racks' },
  { id: 34, section: 'Vehicle Weapons', name: 'Missiles' },
  { id: 79, section: 'Vehicle Weapons', name: 'Point Defense Cannon' },
  { id: 80, section: 'Vehicle Weapons', name: 'Torpedo Tubes' },
  { id: 35, section: 'Vehicle Weapons', name: 'Turrets' },
  { id: 102, section: 'Vehicles', name: 'Vehicles' },
];

/** "Armor › Helmets", or the one word when section and name agree; an
 * id this list does not know reads "category 123" */
export function uexCategoryName(id: number): string {
  const c = UEX_CATEGORIES.find((x) => x.id === id);
  if (!c) return `category ${id}`;
  return c.section === c.name ? c.name : `${c.section} › ${c.name}`;
}

/** the sections in order, each with its categories — the picker's groups */
export function uexCategorySections(): Array<{ section: string; categories: UexCategory[] }> {
  const out: Array<{ section: string; categories: UexCategory[] }> = [];
  for (const c of UEX_CATEGORIES) {
    const last = out[out.length - 1];
    if (last && last.section === c.section) last.categories.push(c);
    else out.push({ section: c.section, categories: [c] });
  }
  return out;
}
