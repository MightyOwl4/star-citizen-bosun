/**
 * The changelog, baked into the build (the repo is private, so there
 * is no release API to fetch from — and a static page needs no one).
 *
 * RELEASE CEREMONY: add the new version's entry HERE, on dev, BEFORE
 * tagging. The tag then ships notes and code together, and the footer
 * version links straight to its own entry.
 *
 * Newest first. Versions are the bare semver (the "web-" tag prefix
 * stays in git).
 */

export interface ChangelogSection {
  heading?: string;
  items: string[];
}

export interface ChangelogEntry {
  version: string;
  date: string; // ISO yyyy-mm-dd
  title?: string;
  sections: ChangelogSection[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.3.7',
    date: '2026-07-26',
    title: 'The Wishlist',
    sections: [
      {
        heading: 'Wishlist — plan your crafts',
        items: [
          'A craft plan is a blueprint × count × your saved preset, linked live — edit the preset and every plan tracking it updates.',
          'Three importance tiers (must-have / desired / nice-to-have) with free ordering inside each; the allocation engine reserves your actual holdings against each slot, in that order.',
          'Per-material priority offsets: promote one material’s claim ahead of the queue — the first top-quality Hadanite can be reserved for the tier-3 sniper while everything else follows tier order.',
          'Range presets push to the max goal, mixing stock greedily best-first; the projected blend is quantity-weighted.',
          'Buy vs craft, honestly: missing-materials cost next to the item’s market price, with a projection row for every click stop of a range preset.',
          '"+ Wishlist" lives on each preset card in the crafting configurator. Only saved presets can be wishlisted — the wishlist never invents numbers you didn’t choose.',
        ],
      },
      {
        heading: 'Materials',
        items: [
          'Quality is now mandatory for materials at every entry point, backed by a database constraint — if it can’t be known, it doesn’t enter the ledger.',
        ],
      },
      {
        heading: 'Fixes & polish',
        items: [
          'Settings sync can no longer block the app: if the account store is unreachable, local settings take over.',
          'A mistyped URL gets a themed 404 ("no such berth") instead of an empty page.',
          'This changelog page — the footer version now links to it.',
        ],
      },
      {
        heading: 'Under the hood',
        items: [
          'Releases are self-contained: tagging applies pending database migrations in pre-flight and stamps the version.',
          'Game-data sync survives scmdb outages by carrying the previous crafting data forward — loudly, with provenance — instead of aborting.',
          'The desktop companion got a large batch: sturdier station and order-number recognition, dialog validation against real tier tables, scanner-style audio cues, and focus-grab over the game.',
        ],
      },
    ],
  },
  {
    version: '0.3.6',
    date: '2026-07-22',
    sections: [
      {
        items: [
          'Settings follow your account across devices — theme and font size sync when signed in, with local settings for anonymous visits (migrated on first sign-in).',
        ],
      },
    ],
  },
  {
    version: '0.3.5',
    date: '2026-07-22',
    sections: [
      {
        items: [
          'Release pipeline: the footer version is stamped from the release tag automatically — no more releases wearing last week’s number.',
        ],
      },
    ],
  },
  {
    version: '0.3.4',
    date: '2026-07-22',
    sections: [
      {
        items: [
          'Trade location picker disambiguates duplicate names with classification and parent ("Stanton Gateway · Space station · Pyro").',
        ],
      },
    ],
  },
  {
    version: '0.3.2',
    date: '2026-07-22',
    sections: [
      {
        items: [
          'Kiosk sells record the true per-SCU price — the kiosk total lies and is no longer trusted.',
          'Vehicle catalog synced (fleet groundwork); logistics tab badge alignment fixed.',
        ],
      },
    ],
  },
  {
    version: '0.3.1',
    date: '2026-07-21',
    sections: [
      {
        items: [
          'Crafting detail page wires up every weapon property stat; assorted polish.',
        ],
      },
    ],
  },
  {
    version: '0.3.0',
    date: '2026-07-21',
    title: 'Crafting',
    sections: [
      {
        items: [
          'The Crafting library arrives: every recipe with ingredients, craft times, and have-vs-need against your holdings.',
          'The configurator: quality sliders per slot with live product-stat curves, saveable as named presets (star one as default).',
          'Faceted filter bar; scmdb crafting data integrated into the catalog sync.',
        ],
      },
    ],
  },
  {
    version: '0.2.1',
    date: '2026-07-20',
    sections: [
      {
        items: [
          'Deleting a trade offers a rollback of its holdings movement (your call, not automatic).',
          'Sell dialog: click an inventory number to fill its row; tolerant validation for display-rounded takes.',
        ],
      },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-07-20',
    title: 'Trade',
    sections: [
      {
        items: [
          'The Trade market arrives: the tier table — kiosk vs player-market price per material and quality bracket, judged by your own thresholds.',
          'Cell pricing cards, offer averages labeled as what they are, and the version badge in the footer.',
        ],
      },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-07-19',
    title: 'First berth',
    sections: [
      {
        items: [
          'Bosun goes live at sc-bosun.space: the materials ledger (holdings by location and quality tier), the game-data catalog behind it, and four official themes.',
        ],
      },
    ],
  },
];
