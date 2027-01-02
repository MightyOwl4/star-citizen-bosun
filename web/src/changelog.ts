/**
 * The changelog, baked into the build: a static page needs no release
 * API to ask, and the notes ship with the code they describe.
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
    version: '1.3.3',
    date: '2027-01-02',
    sections: [
      {
        items: [
          'Crafting: a slot filled from boxes of different quality now shows the same average as the fabricator, which rounds it down. Bosun rounded to the nearest and could read one point high (899 where the game says 898).',
        ],
      },
    ],
  },
  {
    version: '1.3.2',
    date: '2026-12-31',
    sections: [
      {
        items: [
          'UEX monitor: a watch you pause shows as “lapsed — not watching” at once. It used to look as if it were still running until the page was reloaded.',
          'The docs: new pages for the desktop app’s 1.1.0 — the Settings window in tabs, Read ahead while collecting, the vision helper’s marks in the collecting window, and Check again in the box review.',
        ],
      },
    ],
  },
  {
    version: '1.3.1',
    date: '2026-12-30',
    sections: [
      {
        items: [
          'Nothing changes on the site itself. The documentation gains a page for the desktop app’s new option, OCR priority (desktop 1.0.3), and the Settings window page lists it.',
          'Game data: the scheduled sync no longer gives up when its source answers a page with nothing for a moment; it asks again. One run on 30 December failed that way. No data was lost or changed.',
        ],
      },
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-29',
    title: 'Load in SPViewer',
    sections: [
      {
        heading: 'Fleet',
        items: [
          'A ship’s page has a new button, “Load in SPViewer”. It opens the ship in SPViewer, the performance calculator, with every component in place and every crafted part at its exact craft level, slot by slot. No more building the ship a second time by hand.',
          'It works from a shared ship’s page too.',
          'What goes over is what the ship page shows: power plants, coolers, shields, drives, radar, guns, mining lasers and their modules. A part without slot qualities (fitted loose, bought at a shop, the hull’s own) goes over uncrafted. Missiles and paints stay as SPViewer has them.',
          'Hand the same ship over again and its entry in SPViewer’s loadout manager is updated, not copied; what you changed there on missiles and paints is kept. The entry is named “Bosun — ” and your ship’s name; a second ship that would get the same name is numbered.',
        ],
      },
      {
        heading: 'The Bosun extension',
        items: [
          'A website cannot put anything into another website, so the button needs the Bosun extension: a small, optional browser extension, new with this release. Without it the button says what to install. Bosun works as before without it.',
          'It is loaded from a folder, not from a browser’s store: download bosun-extension.zip from this release, unzip it, open your browser’s extensions page, turn on developer mode, load the folder. Chrome and browsers built on it; not Firefox. The documentation walks through it.',
          'What it reads, writes and keeps. On Bosun’s site it says that it is installed and takes the loadout when you press the button. On spviewer.eu it does nothing until you turn on “Load in SPViewer” on the extension’s own page and your browser has asked you about that site; then, in the tab it opened, it reads the ship’s list of ports from the page, saves one loadout in SPViewer’s storage in your browser and presses Load on it. It keeps one note per ship on your computer, to find its own entry again.',
          'It sends nothing to anyone, Bosun included. What goes over is the hull, its components, their craft levels, the ship’s name and Bosun’s id for the ship; nothing about you or your account. The Privacy page says the same, and the source is in Bosun’s repository.',
          'It does not update itself. When the site needs a newer one, the button says so and links it.',
        ],
      },
    ],
  },
  {
    version: '1.2.2',
    date: '2026-12-29',
    sections: [
      {
        heading: 'Materials',
        items: [
          'The game has a small crate of an eighth of an SCU: hand-gathered ore lands in one, and the kiosk shows it as “Capacity: 125.00mSCU”. It is a box size now: the box editor offers “0.125 SCU”, and the box strip draws it as a square with a pick in it.',
          'Edit holdings lists the rows best quality first, then by place. By place first, the qualities were scattered down the list.',
          'The quality picker in that dialog shows “1000” whole; the arrow used to cut its last digit.',
        ],
      },
      {
        heading: 'Catalog',
        items: [
          'A quantum drive’s specifications say what a jump costs: “Quantum Fuel Use”, in SCU of quantum fuel per Gm. A Spectre uses 0.004, an Atlas 0.005, a size 3 drive around 0.039.',
          'The figure shown until now is the one the fabrication kiosk prints, and jumps are not charged by it. It stays, named for what it is: “Fuel Burn (fabricator figure)”. On the blueprint page the crafted line still mirrors the kiosk.',
        ],
      },
      {
        heading: 'Ask your AI',
        items: [
          'The Catalog connection answers fuel burn as the real cost per Gm, and keeps the kiosk figure apart with a warning not to work out range from it. An assistant had computed a ship’s range from the kiosk figure and got it several times too short.',
        ],
      },
    ],
  },
  {
    version: '1.2.1',
    date: '2026-12-28',
    sections: [
      {
        heading: 'Blueprint page',
        items: [
          'The page is as wide as the rest of the app. Specifications sit beside the sliders, one value per line, so nothing is cut off; your presets run across the full width underneath, two cards to a row.',
          'The header is quicker to scan: the kind of item sits beside its name (“Spicule  Quantum Drive”), then its class, grade and size, where the blueprint comes from, and the craft time beside a clock.',
          'Quantum Speed and Quantum Fuel Burn carry their unit in the label (“Quantum Speed, Mm/s”), and the values stand alone. A crafted range no longer runs into the column next to it.',
          'A preset card’s material lines highlight under the pointer, and its buttons stay inside the card.',
        ],
      },
      {
        heading: 'Trade',
        items: [
          'The count of new hits on the UEX monitor tab sits beside the tab’s name again; it had dropped to a line of its own.',
        ],
      },
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-27',
    title: 'Where it comes from',
    sections: [
      {
        heading: 'Crafting',
        items: [
          'The Crafting list now leaves out blueprints that nothing in the game gives: 858 of 1,711 today, most of them armour. The switch “Hide no known source” above the list shows how many are hidden and brings them back, each marked with a red ✕. A blueprint you have marked as yours is always shown.',
          'A blueprint’s page says where it comes from: available by default, given now by a number of missions or by Wikelo’s trades, or given earlier — by an event that has ended, like the FR-66 and FR-76 shields — and still good for crafting if you earned it then.',
          'Ten mission items (Wikelo’s Metamaterial Tests, the Probe and the TH-01 Propulsor) are no longer listed as blueprints. They are made for a contract and are nothing to plan around.',
        ],
      },
      {
        heading: 'Where the crafting data comes from',
        items: [
          'Blueprints, their recipes and their sources are now read from SCMDB first, where they used to come from the SC Wiki with SCMDB filling in the details. SCMDB has a patch’s recipes within hours, the wiki follows in about a week, so on patch day Crafting can be on the new patch while items, ships and mining are still on the last one. The wiki stays as the fallback. Nothing about your own data changes.',
          'The version in the header now shows the live game’s version, with a small bar under it: three parts for crafting, items and ships, and mining, lit when that part describes the live patch. A click lists each part with its build and its source.',
          'The Thanks page names SCMDB as the primary source for crafting.',
        ],
      },
    ],
  },
  {
    version: '1.1.2',
    date: '2026-12-27',
    sections: [
      {
        heading: 'UEX monitor',
        items: [
          'With the browser notification switched on, a Bosun tab in the background keeps checking your watches once a minute, so the notification can reach you while you are in the game or in another window. Before, a hidden tab waited until you came back to it. Any open Bosun page will do; a tab the browser has put to sleep to save memory does not check.',
        ],
      },
      {
        heading: 'Crafting',
        items: [
          'Quantum Speed and Quantum Fuel Burn read in the fabrication kiosk’s own units: “273.94 Mm/s” where it used to say “273,936 km/s”, and “20.71 per Km” where it used to say “0.0207”. The values are the same; they now compare with the kiosk at a glance, and a speed range no longer breaks the line.',
        ],
      },
      {
        heading: 'Docs',
        items: [
          'A guide to running Bosun yourself, on your own database: docs.sc-bosun.space → Privacy → Run Bosun yourself. The commitment’s note for operators links it.',
          'The docs’ start page keeps the list of all pages on the left, and the Capture page’s “check Bosun with an AI” link opens the docs page.',
        ],
      },
    ],
  },
  {
    version: '1.1.1',
    date: '2026-12-26',
    sections: [
      {
        heading: 'UEX monitor',
        items: [
          'A watch can name a UEX category, the tree on the left of UEX’s Marketplace page. “iron” alone answers ore, armour and decorations alike; the category says which. A pasted UEX link brings its category along, and “Open in UEX” carries it back.',
          'A watch now reports only what is listed after it was made. Before, a new watch also showed listings of the last 48 hours that answered it, which read as fresh finds. To see what is on UEX already, use “Open in UEX” on the watch.',
          'A watch renewed after a pause or a lapse likewise starts from that moment and does not report what arrived while it was off.',
          'Each find says both how long ago it was listed on UEX and how long ago Bosun found it. The two differ because UEX reviews a listing before showing it.',
        ],
      },
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-25',
    title: 'On watch',
    sections: [
      {
        heading: 'UEX monitor',
        items: [
          'New tab: Trade → UEX monitor. A watch is a saved search over the newest listings on the UEX marketplace; Bosun tells you when a new listing answers it. You read it and deal on UEX.',
          'Make a watch from a small form or by pasting the link of a search from UEX’s Marketplace page: a good or words in the title, a quality range, a highest price, a system, listings that sell or that want to buy.',
          'Each watch is checked every 15, 30 or 60 minutes, as you choose. What it found in the last 48 hours is listed under it; a listing opens on UEX, and “Open in UEX” opens UEX’s own search with the watch’s filters.',
          'A watch runs 7 days. Renew gives it 7 days from that moment; a lapsed watch stays in the list and can be started again.',
          'While Bosun is open, a count beside Trade and one line under the header tell you about new finds. A browser notification can be switched on in the tab; it works only while a Bosun tab is open.',
          'How many watches you may keep depends on a tier: 3 for every account, 10 for an account in use for four weeks, 20 and an immediate pace with the desktop app in regular use. The tab shows your tier and what the next one takes. A tier, once reached, stays.',
          'No UEX account or key is needed.',
        ],
      },
      {
        heading: 'What Bosun newly reads and keeps',
        items: [
          'Bosun now reads the newest public listings of the UEX marketplace every minute and keeps them for 48 hours, without the seller’s name.',
          'Your watches and what they found are kept in your account, visible to you alone. They are in the file “Download my data” gives you and go when you delete your account.',
          'Your tier is one number kept with your account, worked out from how old the account is, whether it holds anything, and on how many days it changed or your desktop app wrote to it. It is used for the number of watches and nothing else. The Privacy page says all of this.',
        ],
      },
    ],
  },
  {
    version: '1.0.5',
    date: '2026-12-25',
    sections: [
      {
        heading: 'Wishlist',
        items: [
          'The restock notice asks only for what you can craft: what the minimum lacks, never more than the materials allow. With nothing craftable there is no notice.',
          'A UEX wish shows only its stock beside the minimum. How many it can craft, and at which quality, is in the hover text.',
        ],
      },
    ],
  },
  {
    version: '1.0.4',
    date: '2026-12-25',
    sections: [
      {
        heading: 'Wishlist',
        items: [
          'A wish can carry a note: one short line under its header, such as "for my Guardian". A set has one note for all its pieces.',
          'A wish can be marked as made for UEX with the new UEX switch in its footer. WHAT BOSUN SENDS TO UEX CHANGES for such a wish: the stock number of the listing fed by that item, at the exact quality the craft comes out at, now also counts the items the wish\'s reserved materials can make. Nothing changes for a wish whose switch is off, and it is off until you turn it on.',
          'With the UEX switch on, a wish takes a minimum to keep in stock. When your Stash holds fewer finished items than that, a notice on every page says what to craft, summed over all your wishes.',
          'The tabs have a "show UEX wishes" switch. Off hides the cards of those wishes; they keep reserving materials and feeding their listings.',
          'A set folds: click its name. Sets start open, and a folded one stays folded.',
          'A range preset now treats its minimum as a real limit. Material below it no longer counts as progress, except as a top-up that completes an ingredient while the whole mix still averages inside the range; the mix is then shown as one average.',
          'The item\'s name and its preset on a wish open the blueprint with that preset loaded.',
        ],
      },
      {
        heading: 'Crafting',
        items: [
          'A preset\'s name is at most 30 characters. The field counts them, says why a name was refused and keeps what you typed, where a too long name used to be dropped without a word.',
        ],
      },
      {
        heading: 'Fleet',
        items: [
          'A ship\'s page lists its hydrogen and quantum fuel tank capacity.',
        ],
      },
    ],
  },
  {
    version: '1.0.3',
    date: '2026-12-23',
    sections: [
      {
        heading: 'Documentation',
        items: [
          'Bosun has a manual: docs.sc-bosun.space. Guides for each job you do, and a reference page for every screen and setting.',
          'The footer has a Docs link.',
          'Every screen has a help button in the top-right corner. Where a screen had none, it points at that screen\'s page in the docs; the help dialogs that already existed gain the same link.',
        ],
      },
    ],
  },
  {
    version: '1.0.2',
    date: '2026-12-23',
    sections: [
      {
        heading: 'Logbook',
        items: [
          'Most loved ship and Home sweet home have a period: the last 30 or the last 90 days. The logbook keeps 90 days, so there is no all time on these two.',
          'Top earners and Most mined ore get a Last 30 days period beside Last 90 days and All time.',
          'The Logbook\'s icon in the menu is a rising chart.',
        ],
      },
      {
        heading: 'Crafting',
        items: [
          'On a blueprint\'s page, stock of a quality is now marked by a dot before the number: filled when some of it is free, a hollow ring when all of it is reserved. The border of a quality means it is selected, and nothing else.',
        ],
      },
      {
        heading: 'Lenses',
        items: [
          'The decision chain of a cell is one chain per quality. The same quality held at several places is summed, and the chain names the places.',
          'A keep rule that was already filled from other stock now says so, where it used to say "does not match".',
        ],
      },
      {
        heading: 'Locker',
        items: [
          'The "under active development" notice is gone.',
          'A kit\'s contents open in a wider dialog that scrolls as one list.',
        ],
      },
    ],
  },
  {
    version: '1.0.1',
    date: '2026-12-23',
    sections: [
      {
        heading: 'Trade log',
        items: [
          'Donations are a kind of their own, beside sold and bought: goods given away without a price, money given, or both. Donate… is in the trade form. Donations stay out of your balance and out of Top earners, and the log sums them on a line of their own.',
          'A trade suggestion for money you sent can be recorded as a donation, not only logged as a buy or dismissed.',
          'A set sold as a bundle is recorded as that set: when the lot is whole copies of one of your Stash sets, the log shows the set\'s name and how many, and Top earners counts it under that name. Mixed lots stay "bundle". Trades already in the log are not changed.',
          'Logging a sale against a suggestion no longer loses the amount when you pick a set or switch to a bundle: the amount received becomes the bundle total.',
          'The log can be searched by the other player\'s handle.',
        ],
      },
      {
        heading: 'Logistics',
        items: [
          'A transit under way can be amended. Unload… leaves cargo at any place: all of it, some lines, or part of a line, by quantity or by box. What you leave lands in your stock there and the rest stays in transit; when nothing stays aboard, the transit closes as delivered at that place.',
          'Load… takes more aboard from any place you hold stock. Reroute… changes the destination.',
          'With the desktop app\'s logbook on, the place is pre-set to where you are. You can pick any other.',
          'Deleting a buy that started a transit, with rollback, now takes the goods back out of the transit. Discard no longer touches a transit that was already delivered.',
        ],
      },
      {
        heading: 'Crafting · Wishlist · Stash',
        items: [
          'On a blueprint\'s page, a quality you hold stock of has a green border, and its tooltip says how much you hold and how much of it is free. A dashed border means all of it is reserved.',
          'The wishlist badge now reads "buying crafted beats buying mats", and compares like for like: the materials are priced for the cheapest craft that sells at the same price as the one you asked for. The tooltip on the missing figure lists what each material adds.',
          'Crafted armor shows the right temperature range. It scales around 21 °C, not around zero, so the cold end was understated and the warm end overstated.',
          'In the Stash, an item that was not crafted (q500 loot, q0 from a shop) shows no ingredient stats, so the crafts stand out.',
        ],
      },
      {
        heading: 'Fleet · Locker',
        items: [
          'Mining ships show their ore pods as one slot with a count, and a crafted pod can be fitted from your Stash.',
          'After a patch roll, stowed kits move home with the rest of your inventory.',
        ],
      },
      {
        heading: 'UEX',
        items: [
          'A listing for stock you still hold but no longer show on the lens — hidden by a rule, or reserved — is now set out of stock. Before, it was left as it was.',
        ],
      },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-20',
    title: 'Bosun 1.0',
    sections: [
      {
        heading: 'Bosun 1.0',
        items: [
          'Bosun is 1.0, and its code is open. Anyone can read it, and the footer\'s Source link leads there. It is free software under the GNU AGPL, version 3 or later.',
          'Bosun\'s commitment to the players who use it is in force from today: the game is never touched, nothing is for sale, your data stays yours, consent is asked per kind, and everything is in the open. A change to it is announced at least 30 days ahead and never reaches back.',
          'The Privacy page links to it.',
        ],
      },
      {
        heading: 'Your data',
        items: [
          'Settings → Your data → Download my data gives you everything Bosun holds for your account as one file.',
          'Deleting your account removes your data at once. Backups are kept for 45 days and then destroyed.',
          'The Privacy page and the Terms are rewritten. They name every way your data can be shown to others, who else is involved and where, and what the operator can see.',
        ],
      },
      {
        heading: 'Bosun Capture, the desktop app',
        items: [
          'The download is back, on the Capture page. It now comes with an installer: for your Windows account only, no administrator rights, with an uninstaller.',
          'The Capture page has a new section, "Don\'t take our word for it": how someone who is no developer can have an AI assistant check the app they run.',
          'The files are not signed yet, so Windows asks once before the first run.',
        ],
      },
    ],
  },
  {
    version: '0.30.1',
    date: '2026-12-19',
    sections: [
      {
        heading: 'The move',
        items: [
          'Bosun has moved to its new home on the way to 1.0, and the notice at the top of the page is gone. Your data was not touched.',
          'The desktop app download stays paused a little longer. It returns with the 1.0 release. An installed app is not affected by the move.',
          'The Capture page sends rough edges to the support Discord only. The issue tracker it also named is closed.',
        ],
      },
    ],
  },
  {
    version: '0.30.0',
    date: '2026-12-19',
    title: 'Your handle',
    sections: [
      {
        heading: 'Your handle',
        items: [
          'Your handle is the name others see on a link you share and in an organisation. Bosun took it from the account you signed in with — for a Google sign-in that could be your real name. If yours came that way, Bosun now asks once: choose one, or keep the one you have. We suggest your in-game name or a nickname.',
          'Until you have answered, your share links show no name at all.',
          'Anyone can change their handle in Settings, any time. A handle is 2 to 32 characters.',
          'Where a handle is about to be shown to others — sharing a ship, sharing a lens, an organisation invite — the page says which name that will be.',
          'Handles are no longer readable by every signed-in account. You see your own, and those of the people in your organisations.',
        ],
      },
      {
        heading: 'Your account',
        items: [
          'Deleting an account could be refused when a wish on the wishlist was tied to a named preset. It goes through now.',
          'Deleting an account takes its stock history with it. That part used to be left behind; what was left behind by earlier deletions is gone too.',
          'The privacy page says what a handle is and where it shows.',
        ],
      },
      {
        heading: 'SCMDB link',
        items: [
          'The SCMDB page can make a new link. The present one stops working at once — for when a link was pasted somewhere it should not be.',
        ],
      },
      {
        heading: 'Under the hood',
        items: [
          'This release comes out of a security and privacy review done ahead of 1.0.',
          'A page that fails no longer takes the whole app with it: the menu and the other pages stay up.',
          'Error reports carry less: page addresses go without their query and with ids taken out, and the per-visit ping is off.',
          'A sign-in answer can no longer leave session tokens in the address bar or under a copied link.',
          'Your AI connection no longer hands a trade partner\'s in-game name to the assistant.',
          'The notice across the top stays until the move to the new repository is done.',
        ],
      },
    ],
  },
  {
    version: '0.29.2',
    date: '2026-12-18',
    sections: [
      {
        heading: 'A notice for the next day or two',
        items: [
          'Bosun is being prepared for its 1.0 release and for opening its code. While that is under way a notice stands across the top of the site: things could be bumpy for a day or two. Your data is not affected.',
          'The desktop app download is paused for those days. The Capture page says so where the download button was, and the button comes back when the move is done.',
        ],
      },
    ],
  },
  {
    version: '0.29.1',
    date: '2026-12-18',
    sections: [
      {
        heading: 'Logbook · Wealth monitor',
        items: [
          'The 7- and 30-day views draw finer candles: an hour each on 7 days, six hours each on 30. Seven daily candles said little; now a week shows how each session went.',
          'A finer candle is a stretch of your own clock, and each midnight is marked on the chart. A dashed stretch is time the balance did not move.',
          'The 90-day view and the table under the chart stay by day. Estimated stretches keep their dot.',
        ],
      },
    ],
  },
  {
    version: '0.29.0',
    date: '2026-12-17',
    title: 'Gems by the piece',
    sections: [
      {
        heading: 'Trade · Market',
        items: [
          'Gems and other goods sold by the piece are now priced per piece: Hadanite, Dolivine, Aphorite, Sadaryx, Carinite (Pure), Janalite and the rest, Jaclium and Saldynium, and what you gather by hand. Until now a per-piece ask was read as a price per SCU and mostly thrown away, so these had few market prices or none.',
          'Everything that goes through the refinery is priced per SCU, as before.',
          'The "per SCU" switch is now "per unit", and a price says which it is: /SCU or /piece.',
          'A price built from one or two listings shows exactly what those listings ask, under the thin-data mark. Rare stones at the top qualities are often like this — read them as an ask, not as a going rate.',
          'The wishlist, an organisation\'s Trade tab and the trade form use the per-piece prices too.',
        ],
      },
      {
        heading: 'Market prices',
        items: [
          'More listings count. A seller was set aside as a storefront for listing many things; now that takes at least ten stale listings that are also a third of what the account lists. 591 accounts were set aside, 23 are now.',
          'A listing that has stood for weeks is no longer dropped for that alone: a slow good at a fair price sits.',
          'Some prices for metals and ores moved with this, and about seventy that had no price have one. A few plainly wrong ones are corrected.',
        ],
      },
      {
        heading: 'Ask your AI',
        items: [
          'price_estimate says which unit a price is in, per SCU or per piece.',
        ],
      },
    ],
  },
  {
    version: '0.28.1',
    date: '2026-12-15',
    sections: [
      {
        heading: 'Playtime',
        items: [
          'Playtime now counts the time you were in the universe, not the time the game was running. Hours spent at the menu no longer count, and a session that never left the menu is not a played day.',
          'It needs desktop app 0.5.4, which notes when you enter and leave the universe, and asks for your agreement to that. Then use "Import past sessions" in the app\'s Settings so the past 90 days are counted the same way.',
          'Until then nothing changes: sessions recorded by an older app keep counting from the game\'s start to its close.',
        ],
      },
      {
        heading: 'Logbook',
        items: [
          'Raw data lists the new events: entered the universe, left the universe.',
        ],
      },
      {
        heading: 'Privacy',
        items: [
          'The privacy page, Settings → Logbook and the Capture page say that the logbook now keeps when you entered and left the universe.',
        ],
      },
    ],
  },
  {
    version: '0.28.0',
    date: '2026-12-15',
    title: 'Estimated balance',
    sections: [
      {
        heading: 'Wealth monitor',
        items: [
          'The chart no longer starts empty. The days before your first balance reading are now estimated: starting from that reading, Bosun works backwards through what your logbook saw move — shop purchases and sales, commodity trades, aUEC sent and received.',
          'An estimated day is a candle like any other, with a small dot under its day lane. The tooltip and the table say "estimated" too.',
          'It is an estimate: mission payouts, refinery fees, fines, repairs and the like are not in the game\'s log, so it drifts the further back it goes. From the first reading on, only real readings count.',
          'Import past sessions in the desktop app if you have not yet — the estimate uses what the import brought in.',
        ],
      },
      {
        heading: 'Fixes',
        items: [
          'The Wealth monitor and Playtime tabs took several seconds to load and sometimes failed with a timeout. They now load at once. (Fixed on the server on 14 December.)',
        ],
      },
    ],
  },
  {
    version: '0.27.0',
    date: '2026-12-14',
    title: 'Playtime',
    sections: [
      {
        heading: 'Playtime',
        items: [
          'New Logbook tab: Playtime. How long the game was running, a bar per day, with 7, 30 and 90 days to switch between, and a summary of each: time played, sessions, days played, the average per day played and the longest session.',
          'It needs desktop app 0.5.3, which notes when the game is started and closed. That is a new item on the list of what the logbook sends, so the app asks for your agreement again. "Import past sessions" in the app\'s Settings brings in the sessions of the last 90 days.',
          'A session is the game running, menus and idling included. A game that crashed is counted up to the last line its log wrote.',
        ],
      },
      {
        heading: 'Your day',
        items: [
          'A day in the Logbook is now your day, not a UTC one. A session counts, whole, for the day it started in your time zone, so a night that runs past midnight stays one day. The Wealth monitor\'s candles follow the same rule: a balance reading belongs to the day of the session it was read in.',
          'For that, Bosun saves the name of your browser\'s time zone in your account when you sign in (and once now, for accounts that have none). Settings → Account shows it. The desktop app sends no time zone. Until one is saved, days stay in UTC.',
        ],
      },
      {
        heading: 'Logbook',
        items: [
          'Raw data lists the new events: game started, game closed.',
        ],
      },
      {
        heading: 'Privacy',
        items: [
          'The privacy page, Settings → Logbook and the Capture page say that the logbook now keeps when the game was started and closed, and that the time zone name is kept in your account and what it is used for.',
        ],
      },
    ],
  },
  {
    version: '0.26.0',
    date: '2026-12-14',
    title: 'Logbook',
    sections: [
      {
        heading: 'Logbook',
        items: [
          'New section: Logbook, in the account menu (the header chip opens it too). It adds up what your account already holds — nothing new is collected, and it stays yours alone: no lens, organisation, share link or AI connection sees it.',
          'Wealth monitor: your aUEC balance as daily candles, the way a trading chart draws a price. A played day\'s body runs from where the balance stood to where it ended, the wick from its low to its high; hollow green ended higher, filled red ended lower, and a dashed stretch is days you did not play. Switch between 7, 30 and 90 days. The balance comes from the game\'s telemetry, so the chart starts the day that was first read.',
          'Most loved ship and Home sweet home: a pie and a full table of the ships you boarded and the places you arrived at over the last 90 days. They count boardings and arrivals, not hours — the logbook cannot tell how long you stayed.',
          'Most mined ore: refined SCU per material, every quality together, from your refinery orders. Top earners: aUEC earned per item from the sales in your trade log, with what buying the same item cost beside it — revenue, not profit. Both work without the logbook and switch between the last 90 days and all time.',
          'Raw data: every logbook event in words, newest first, with a filter by kind, a date range and pages.',
        ],
      },
      {
        heading: 'Settings',
        items: [
          'Settings → Logbook keeps what is sent, the current state, the counts and the delete button. The event list moved to the Logbook section\'s Raw data tab.',
        ],
      },
    ],
  },
  {
    version: '0.25.0',
    date: '2026-12-13',
    title: 'Pending actions',
    sections: [
      {
        heading: 'Pending actions',
        items: [
          'New, and only with the desktop app\'s logbook on: a trade the game reported is offered to you as a pending action. A count appears in the header only when something is pending, and the Trade page has the same list.',
          'A sale or purchase at a commodity terminal opens the trade form with the place, material, quantity, price and the deal\'s own time filled in. Nothing is added to your trade log or taken from Materials until you save.',
          'A terminal never mixes qualities, so when your stock at that place singles one out, the quality is filled in and marked as a suggestion. A sale of something Bosun does not hold can be recorded on its own.',
          'aUEC moving between you and another player is a pending action too: received proposes a sale, sent a purchase. The form opens on UEX (Discord is one click away) with the amount on the first line you fill. If it was not a trade, "Not a trade" puts it away.',
          'The game caps a single transfer, so a deal paid in several transfers in a row to the same player is one pending action with the amounts added up.',
          'Recorded it by hand already? A trade of the same kind and loosely the same money within a day accounts for the pending action, and it disappears on its own. Dismissed ones can be shown and restored. The list looks back 14 days.',
        ],
      },
      {
        heading: 'Trade log',
        items: [
          'A trade recorded from a transfer keeps the other player\'s in-game name beside the handle. On UEX an empty handle is saved as that name; on Discord it stays empty. Anonymize hides it like the handle.',
        ],
      },
      {
        heading: 'Logbook',
        items: [
          'Settings → Logbook lists the whole history, not only location changes: every kind in words, a filter by kind, 100 a page.',
          '"Refinery orders" in the logbook are now "Ore sales at a refinery". The game writes that line when ore is sold at a refinery\'s ore terminal; a work order leaves no line at all. Events already kept are renamed.',
          'A commodity sale reads by its quantity and total; the terminal\'s own box list proved unreliable.',
        ],
      },
      {
        heading: 'Privacy',
        items: [
          'The privacy page and Settings → Logbook say what pending actions do with the logbook, and that a trade you save from a transfer keeps the other player\'s in-game name in your own trade log, beyond the logbook\'s 90 days.',
        ],
      },
    ],
  },
  {
    version: '0.24.1',
    date: '2026-12-13',
    sections: [
      {
        heading: 'Privacy',
        items: [
          'The privacy page says one more thing the desktop app (0.5.1) does with the logbook on: when you confirm a screen capture at a place the game names by a code Bosun does not know yet, that pair — code and place — is kept in your account, so the next capture there knows where it is. Only you can see it, and deleting the logbook deletes it.',
        ],
      },
    ],
  },
  {
    version: '0.24.0',
    date: '2026-12-13',
    title: 'The logbook',
    sections: [
      {
        heading: 'Logbook',
        items: [
          'New, and only with the desktop app (0.5.0 or later): with your agreement the app reads the game\'s own log file and its local telemetry stream and keeps a logbook in your account — where you are, your aUEC balance, ships boarded and called, items and cargo moved, purchases, sales, commodity trades, refinery orders and aUEC transfers.',
          'The header shows your current location and your balance in short form (11.3M); the exact figure and how old it is are in the tooltip. Nothing is shown until the desktop app has sent something.',
          'Settings → Logbook shows the current state, how many events of each kind are kept, where you have been, and a button that deletes the whole logbook.',
          'Your account keeps 90 days of history; older events are removed daily.',
        ],
      },
      {
        heading: 'Privacy',
        items: [
          'The privacy page and the desktop page say what is read, what is sent and what never is: nothing about other players except the other side of an aUEC transfer and the owner of a ship you board; not the log itself, not kiosk searches, not your own handle.',
          'The logbook is yours alone: it is not part of lenses, organisations, share links or AI connections.',
        ],
      },
    ],
  },
  {
    version: '0.23.2',
    date: '2026-12-12',
    sections: [
      {
        heading: 'Connections',
        items: [
          'A connection can now also read which blueprints you marked as owned in the Crafting library — the marks only, not your favourites. Settings → Connections, the privacy page and the MCP page say so.',
          'With that, a signed-in chat checks your blueprints before it proposes a craft: it tells you whether you have the blueprint, and for one you don\'t have, how many missions award it, with a pointer to scmdb.net for which ones.',
          'If you have marked no blueprints as owned, the chat is told that it cannot know what you have and should ask you.',
        ],
      },
      {
        heading: 'Ask your AI',
        items: [
          'The quantum travel notes now cover routing: interdiction on the direct lanes, camping at orbital markers, and the dog-leg that avoids both.',
        ],
      },
    ],
  },
  {
    version: '0.23.1',
    date: '2026-12-12',
    sections: [
      {
        heading: 'Connections',
        items: [
          'The steps for adding your connection in Claude were wrong. They now match the real dialog: Settings → Plugins → Connectors → Find and add more plugins → Add custom connector, sign-in method "API key", the token alone in the key field, sent as Authorization: Bearer.',
          'If Bosun was already added in Claude without a key, remove that connector and add it again with one.',
          'A signed-in chat was told both "no account, no user data" and "signed in". The server now says the first only when no connection is used.',
        ],
      },
    ],
  },
  {
    version: '0.23.0',
    date: '2026-12-12',
    title: 'Your AI, your hold',
    sections: [
      {
        heading: 'Your AI can read your own hold',
        items: [
          'Settings has a new tab, Connections. Make one, paste its token into your AI client, and the chat can answer from your Bosun: what you hold and where, your wishlist, your ships and what you changed on them, your locker, your presets and your recent crafts, refinery orders, trades and transits.',
          'A connection is read-only by construction. It is not your sign-in and cannot be used as one: it reaches one read function and nothing else, so no chat can change your ledger through it.',
          'The token is shown once. Bosun keeps only a fingerprint of it, with the connection\'s name and when it was last used. Revoke a connection in the same list and it stops working at once. Up to ten per account.',
          'What a chat reads goes to the AI provider you connect, on your request. It never includes your e-mail, your sign-in identities, your UEX key, your share links, your organisations, or the names of players you traded with. The privacy page says the same.',
          'Without a token the server is exactly what it was: public game data, no account.',
        ],
      },
      {
        heading: 'Ask your AI about ships',
        items: [
          'The MCP server knows ship ports now: which power plants, coolers, shields, quantum and jump drives, radars and guns a hull takes, at what size, and what it ships with.',
          'It lists every component that fits a ship, with its stats, class and grade, and for craftable ones what they become crafted from q750 and from q950 materials. It gives numbers to compare and does not pick a "best" — that depends on what the ship is for, and the chat is told to ask.',
          'New background topics for the chat: choosing an upgrade, signatures and stealth, power, what shields and armor stop, and why quantum speed alone misleads. A first version: statements taken from community sources are marked as such.',
        ],
      },
      {
        heading: 'Under the hood',
        items: [
          'A permissions sweep on the database: a set of functions meant for signed-in players could also be called without signing in. They are closed now, and the release checklist tests for it from here on.',
        ],
      },
    ],
  },
  {
    version: '0.22.0',
    date: '2026-12-12',
    title: 'What\'s in the hold',
    sections: [
      {
        heading: 'Crafting: search from the material\'s side',
        items: [
          'The Crafting library has an Advanced search, behind a button next to Clear. It answers "what can I make with this" instead of "how do I make that": pick up to five materials, or let your own free Materials or one of your lenses be the source.',
          'Narrow by how a recipe uses the material — as its primary or secondary stat — and by the stat it moves. The stat chips have three states: off, wanted, and "not this one", so Integrity can be left out of a search with one click. The chips follow the type and subtype filters above.',
          'A summary line per material counts its recipes per stat, with what the search sees of it in stock. A count drills down to that material and that stat; the material\'s name narrows to it and releases it again.',
          'With your Materials or a lens as the source, each recipe shows how many of its slots the stock covers, and a fully covered one says "up to ~N" crafts. "Fully covered" keeps only those. Lock rules and reservations apply: the search sees your free stock.',
        ],
      },
      {
        heading: 'Crafting is open to visitors',
        items: [
          'The Crafting library and every recipe page now work without an account: the recipe, the sliders and the crafted stats are game data. Your own stock, presets, wishlist and the Favorite / Owned / Craft buttons still need a sign-in.',
        ],
      },
      {
        heading: 'Recipe pages',
        items: [
          'Every stat a slider moves now has a line in the panel at the top. Where the game data has no base value — backpacks, clothing, a ship gun\'s Integrity, fire rate and recoil on charged weapons — the line shows the percentage alone instead of being left out.',
          'Two dozen ship guns (NDB, ATVS and DR repeaters, Suckerpunch and others) get the full weapon panel instead of a single line. Fire modes are titled by their name, two modes of the same name by their fire rate, and weapons with several damage types label each DPS line.',
          'Small numbers no longer round the craft away: Quantum Fuel Burn reads "0.0361 → 0.0329" where it used to read "0.04 → 0.03". Quantum Speed is in km/s.',
          'The dismantle-blacklist warning moved into the slot card, next to the material it is about. A click explains what the list is and what it costs you.',
          'A slot whose quality moves no stat says so, with its minimum quality when it has one.',
          'The raw stat dump at the bottom is replaced by Specifications: named, grouped values with units — durability, power and signatures, shield, quantum travel, resistances, mining beams. Internal game fields are gone, and nothing spills out of the panel any more.',
          'Saldynium has its quality steps (301 / 575 / 674 / 757 / 861 / 938 / 955 / 1000), so its slots snap like any other material\'s.',
        ],
      },
    ],
  },
  {
    version: '0.21.0',
    date: '2026-12-12',
    title: 'The ship\'s bell',
    sections: [
      {
        heading: 'Patch day',
        items: [
          'A ship\'s bell in the bottom-left corner says a patch is on its way. The tab beside it carries the patch number and where it stands; the ring fills as the patch moves along CIG\'s cycle — Evocati, the waves, all waves, a release candidate — and turns green once a release candidate is out. It is a stage, not a date: CIG publishes none. A click opens what Bosun knows, with a link to CIG\'s notes.',
          'The bell replaces the line that was to appear under the menu during a release candidate. It is there on every page while a patch is on the PTU and gone once the patch is live. Settings → Patch day keeps its "Coming" line.',
        ],
      },
      {
        heading: 'A shorter menu bar',
        items: [
          'One account button at the end of the bar — your initial in a ring — now holds Settings, Theme and Sign out. Signed out, "Sign in" holds the sign-in buttons and Theme. The bar had grown past 1600 px and now fits much narrower windows.',
          'Theme opens a dialog with the four themes side by side, each drawn in its own colours. A click wears one at once; the dialog stays open so you can compare.',
          'The game-data stamp in the bar shows the short version ("PU 4.10.3"). The full build string is in the note that opens when you click it.',
        ],
      },
    ],
  },
  {
    version: '0.20.1',
    date: '2026-12-11',
    sections: [
      {
        heading: 'Patch day',
        items: [
          'Bosun now watches CIG\'s own Patch Notes forum, so a new release should be known here within about half an hour instead of several hours later. The patch banner and the roll-over offer follow from that. The watcher starts with this release; the slower checks stay on as a fallback.',
          'While a patch is on the PTU, Settings → Patch day says where it stands: which patch, which waves, how many builds so far, and whether a release candidate is out. Once there is a release candidate the same line shows on every page — CIG usually releases within days of one.',
          'After a release the patch banner quotes CIG\'s own "Long Term Persistence" line and links to the release notes. Bosun repeats what CIG wrote and does not interpret it: what survives a patch differs every time.',
          'Game data is refreshed every three hours.',
        ],
      },
      {
        heading: 'Fixes',
        items: [
          'Selling or loading "all of it" from a partly boxed row works again. Where the boxes on record describe only part of a row (7.1 of 12.51 SCU, say), clicking the stock number sent those boxes along with the whole amount and the sale was refused. The full amount of such a row now goes by quantity; a row whose boxes are the whole of it still goes by box.',
          'Housekeeping: dependencies brought up to date, with the security fixes among them.',
        ],
      },
    ],
  },
  {
    version: '0.20.0',
    date: '2026-12-10',
    title: 'Suits stay together',
    sections: [
      {
        heading: 'Stash sets',
        items: [
          'Stash lines can be grouped into a named set — a suit, a gun with its attachments, a bundle of ship components. A set is a list, never a claim: nothing is reserved or locked. It counts as complete where one free piece of every line sits at the same place, and the scarcest piece decides how many.',
          'Crafting a set on the Wishlist leaves a Stash set behind, named after the suit. Crafting the same suit again at the same quality simply raises its count. By hand: "+ Set" on the Stash.',
          'A set shows as one folded line on the Stash ("set of 5", counted in complete sets): click it to unfold its lines underneath. The pencil opens the set — pieces, the count per place, what the next set is missing, rename, break up. "sets folded" switches back to the flat list.',
        ],
      },
      {
        heading: 'Sets everywhere a line goes',
        items: [
          'Stash lenses: a complete set is one thing to a lens. A rule can name a set or "All sets", with its quantity counted in sets, and rules over items and types see only the spare pieces — a suit never leaves in pieces by accident. A set whose pieces share one quality answers to quality windows.',
          'Share links list a set as one line with its pieces and their crafted stats underneath. It can be found by the name of any piece.',
          'UEX: a sell listing for a whole set ties itself to the set its title names (UEX lists full sets as its own items, so the title is what there is to go by), and its stock follows the number of sets your UEX stash lens exposes. The tie is marked auto and can be removed like any other.',
          'Organisations: a set you contribute shows on the org Stash tab as your set — sets are never pooled across members, two halves are not a suit. Org stash lenses can name "All sets".',
          'The Stash filters sit on one line again, with the lens chips under them and the line count below the grid.',
          'Sell and Transfer offer the complete sets at the chosen place: one click adds a whole set (a sale becomes a bundle with one price). Taking a piece alone still works — the dialog says which set it breaks. Editing a piece and equipping one carry the same reminder.',
        ],
      },
    ],
  },
  {
    version: '0.19.0',
    date: '2026-12-08',
    title: 'Gear on the shelf',
    sections: [
      {
        heading: 'Stash lenses',
        items: [
          'The Stash gets everything Materials has: a lens can now be made for gear. It runs the same rule chain — expose, hide, keep, cap, quality windows — over whole pieces, picked by item or by type and subtype ("Armor", "Armor › Helmet"). Only free pieces are ever offered: what is mounted on a ship or worn stays yours.',
          'Lenses are per shelf: a materials lens never touches the Stash and a stash lens never touches materials. Up to five of each.',
          'The preview lists what the lens lets out per item and quality, with what is held and what is in use; a click shows the decision chain. Free pieces that a stored kit lists are marked "in kit", and "Stored kits" is a rule subject of its own: hide them in one rule, and a budget always spends loose pieces first. The Stash page can be viewed through a saved stash lens, and "Sell post" gives the list as chat text.',
        ],
      },
      {
        heading: 'Sharing',
        items: [
          'A share link on a stash lens is a gear list — item, type, quality, count and the crafted stats that make the piece worth asking about. Visitors never see the materials or slot qualities behind a piece. Filter by name, type and quality, copy the list as text, or copy a link that points at one line.',
        ],
      },
      {
        heading: 'UEX',
        items: [
          'Gear listings can be fed too: pick a UEX stash lens in Settings → Integrations and your live sell listings tie themselves to its lines by item and quality, in whole pieces. Hand ties work on any stash lens.',
          'There are no sets yet: a listing for a whole suit is tied by hand to one of its pieces and follows the count of that piece.',
        ],
      },
      {
        heading: 'Organisations',
        items: [
          'A membership can carry a stash lens beside the materials one, and the org gets a Stash tab: the pooled gear by item, quality and roll, who holds how many, and how fresh the claim is. View-only — nobody can claim or pledge gear; ask the member.',
          'Either lens makes you a contributing member. Detaching one leaves the other and its rows alone.',
          'Org lenses are created on a shelf: a stash org lens runs over the pooled gear and shares as a gear list.',
        ],
      },
    ],
  },
  {
    version: '0.18.3',
    date: '2026-12-08',
    title: 'Spelled out',
    sections: [
      {
        heading: 'Shared lenses',
        items: [
          'Box availability spells every box: a whole box now shows its size after the glyph, as a partial one shows its fill — the page is often read by someone who has never seen the box icons.',
          'A material counted in pieces is never boxed, so its dialog is titled plain "availability".',
        ],
      },
      {
        heading: 'UEX',
        items: [
          'Tying a listing by hand from a pasted link works again: UEX changed the shape of its single-listing answer and the lookup refused it. Automatic matching was not affected.',
        ],
      },
    ],
  },
  {
    version: '0.18.2',
    date: '2026-12-06',
    title: 'Pick your batch',
    sections: [
      {
        heading: 'Wishlist',
        items: [
          'Craft set: how many suits to craft is now a selector right beside the Craft button, any number from one up to the most a run allows — the small stepper in the dialog header was easy to miss.',
          'The dialog opens on that maximum (what every open piece still wants, six at most), at the location that covers the most of it as wished. When your stock falls short of the maximum the dialog says so, and you step the selector down.',
        ],
      },
    ],
  },
  {
    version: '0.18.1',
    date: '2026-12-05',
    title: 'Suits by the batch',
    sections: [
      {
        heading: 'Wishlist',
        items: [
          'Craft set takes several suits in one run: the dialog has a suit counter, up to what every open piece still wants and six at most — the same cap as a single item. The rule is unchanged and covers the whole run: each slot is filled from one exact quality that covers every unit of every piece, or nothing is crafted. The dialog opens on the most suits some location can make as wished.',
        ],
      },
    ],
  },
  {
    version: '0.18.0',
    date: '2026-12-05',
    title: 'The whole suit',
    sections: [
      {
        heading: 'Wishlist',
        items: [
          'Armor pieces wished together from an item\'s crafting page now stay a set: a rule header sits over them with the set\'s name and its own controls, and the pieces keep their full width and every control of their own. Sets you fanned out before show up linked too — nothing to redo.',
          'Craft set makes one of every open piece in a single go, and only uniformly: each slot is filled from one exact quality that covers the whole set, the same material and quality in every piece, at one location. The dialog offers the qualities that qualify (a pick outside the wish is marked and yours to make) or says which slot falls short and by how much. Whole or not at all — blends stay with the per-piece craft.',
          'A set is counted on its header: the quantity there is written to every piece, and the pieces\' own counters are switched off while they belong to it. A set whose pieces already differ shows the range and is levelled by the first press.',
          'A set moves as one — the header arrows carry the block, a piece\'s arrows reorder it among its siblings, and changing the tier on any piece takes the whole set along. Remove clears every piece after asking, Break up cuts the link and leaves the pieces as ordinary entries, and "out" on a piece lets just that one go.',
        ],
      },
    ],
  },
  {
    version: '0.17.2',
    date: '2026-12-05',
    title: 'A fair swap',
    sections: [
      {
        heading: 'Fleet & Locker',
        items: [
          'Equipping a stash part straight over another stash part is now a swap: the part that comes off lands where the new one came from, the way the game drops it into local inventory. Before, the old part stayed "aboard" with no port pointing at it — Stash said it was on the ship, the ship page showed only the new one, and the hull could not be removed. Worn gear in the Locker follows the same rule.',
          'A replacement with nowhere to send the old part — a library pick, the hull\'s stock part, a unit already aboard or already worn — waits for an unequip: those picks are greyed out in the equip dialog and say which part to take off first. The swap runs server-side, whole or not at all.',
        ],
      },
    ],
  },
  {
    version: '0.17.1',
    date: '2026-12-04',
    title: 'One price for the lot',
    sections: [
      {
        heading: 'Trade',
        items: [
          'A UEX or Discord sell can be priced as a bundle: switch "bundle" on, give each line its quantity, and type what the lot settled at once. Lines you leave unpriced ride in the bundle — no price is invented for them and no split is made up; a line that settled on its own keeps its own figure, and a bundle total of 0 records the rest as thrown in. The kiosk stays per SCU.',
          'The ledger keeps the deal honest: a bundled sell carries its money on one "bundle" chip, the goods in it read "in bundle" instead of a price, and their quantities are exact as ever — stock shrinks by what left and a rollback puts that back. Totals and the per-patch balance count the bundle, and a resource filter keeps the bundle chip with the goods it covered, so "how did I do on copper" still sees the money.',
        ],
      },
    ],
  },
  {
    version: '0.17.0',
    date: '2026-11-29',
    title: 'Kits, second pass',
    sections: [
      {
        heading: 'Locker',
        items: [
          'A kit is a list of gear, not a box of units. Each line names a piece at a quality on one of the character\'s attachment points; the link to a stash unit is a preference, not a claim. Several kits may list the same gun — one crafted P6 serves both the FPS set and the industrial set — and a unit a stowed kit lists is free to wear by hand. A line whose unit has left (worn, moved, sold, rolled by a patch) keeps the piece and reads "away".',
          'Look inside a kit: the piece count on its card opens the contents — Armor, Weapons with their rails, Utility — each line with its quality, source, and whether the unit sits at the kit\'s place.',
          'Stow in part: both "Stow worn as a new kit…" and the new "Stow worn here…" on every kit open a checklist of what you wear. Unticked pieces stay on you (the undersuit you wear under everything need not ride into every kit); a gun takes its rails along. Stowing into a kit that already lists the point replaces that line.',
          'Equip in part: a kit dresses only the points it names and leaves the rest of what you wear alone. A line already worn as listed is kept in hand; a worn piece the kit displaces lands loose at the kit\'s place; armor the kit swaps hands its guns to the incoming piece\'s same-named points. Gear is remembered by attachment point ("stowed weapon 2"), not by which piece provided it, so a weapons-only kit dresses over any armor that has the points.',
          'A kit is a shortcut, best effort against its list: equipping takes a matching free unit at the kit\'s place for every line and says what it could not find or place in a line under the Kits title — nothing is faked to look complete.',
        ],
      },
      {
        heading: 'Materials',
        items: [
          'The by-location view of a Stash row names the kits that list a unit beside its place ("Lorville · FPS kit") — a reminder, not a filter.',
        ],
      },
    ],
  },
  {
    version: '0.16.6',
    date: '2026-11-29',
    title: 'After the equip',
    sections: [
      {
        heading: 'Fleet',
        items: [
          'A crafted part shows its true stats the moment it is equipped. Moving a unit from the Stash onto a ship gives it a new ledger row, and the per-slot qualities that follow it were not re-read with it, so the ship page priced every slot at the flat average quality (a q934 Helix II read +34% instead of +37.2%) until something else refreshed the page. The same stale read wrote a false "crafted-without-mix" report for every such equip and unequip.',
          'The ship page and the Locker judge their data-integrity checks only once every refetch has landed. The moment after an equip or a wear, the loadout already named the unit\'s new row while the holdings still listed the old one, and that split second was reported as a broken link on every equip.',
        ],
      },
      {
        heading: 'Patch roll',
        items: [
          'Worn gear rides the body through a patch the way parts ride their hull: with "parts aboard ships and worn gear stay put" ticked, the roll leaves the worn kit\'s units where they are. Untick it and they move home like everything else. The 4.10.2 roll sent a worn Defiance Arms to Lorville while the Locker kept pointing at it.',
          'A locker link follows its unit. A slot whose unit rolls home — worn or in a stowed kit — releases it and keeps the piece as a loose pick; the receipt counts the released links.',
        ],
      },
      {
        heading: 'Reporting',
        items: [
          'A request that never found a network (a phone between cells, a tab put to sleep) is no longer reported as an application error.',
        ],
      },
    ],
  },
  {
    version: '0.16.5',
    date: '2026-11-21',
    title: 'Follow-through',
    sections: [
      {
        heading: 'Boxes',
        items: [
          'The Materials grid marks every cell whose box description is in question, with one mark: the hollow box frame with a question mark in the cell\'s top-right corner, where the UEX mark sits on the Trade grid. Muted when a scan is owed (no boxes written, or stock added on top of described boxes — that case drew nothing before), in the warning colour when the boxes add up to more than the holding. The hover text names the place and the amount.',
          'The claims dialog follows a scan that lands while it is open. It used to keep the held number it opened with and compare it against the fresh boxes, flashing "stale" until closed and reopened; the row is now read live, like the edit dialog already did.',
        ],
      },
      {
        heading: 'Shared lenses',
        items: [
          'A gem line no longer says "boxes not recorded — ask the owner": pieces are never boxed, the count is the whole answer.',
          'A cell has a permalink. On a link that shares boxes, the open cell rides the address bar (?mat=…&t=4; no t for the Total column): copy it from the bar or with the new Link button beside Copy, and whoever opens it lands with that material\'s availability and boxes already up. Your own filters never hide a cell a link points at.',
        ],
      },
      {
        heading: 'Stock on UEX',
        items: [
          'A lost relay call is retried. When the wanted number had been written but the call to the relay got no answer (a dropped request, a page left mid-flight), the feed sat at "wants N · UEX has M" for good because the number no longer drifted; such a feed is now poked again on the next pass, a reload included. A number UEX refused still waits for you.',
        ],
      },
    ],
  },
  {
    version: '0.16.4',
    date: '2026-11-21',
    title: 'Ceiling',
    sections: [
      {
        heading: 'Wishlist',
        items: [
          'A ranged slot never reaches above its range max. A wish ranged Iron 710–874 used to grab a q970 Iron first (best-first over everything) and lock it, with a q970 chevron outside its own ladder; the explicit boundary is now the ceiling. Dredging below the range to fulfil is unchanged.',
        ],
      },
      {
        heading: 'Boxes',
        items: [
          'Adding stock on top of described boxes no longer wipes the description. A holding whose boxes add up to less than its quantity is "partial": the boxes still hold — lenses expose them by box, the transit, trade and hand-over selectors still offer them — and the difference is "undescribed", exposed by quantity. The boxes panel and the claims dialog say "+ M undescribed".',
          'Holds land on described boxes first. A lock on a partial holding pins real boxes before it touches the undescribed amount; if the undescribed part could fit a hold better, scanning it is the way.',
          'Only a holding whose boxes add up to MORE than its quantity is stale now (something left or was consumed without naming a box): by quantity until a rescan, as before, but the list stays visible with "over by M since <date>".',
        ],
      },
    ],
  },
  {
    version: '0.16.3',
    date: '2026-11-20',
    title: 'Front and centre',
    sections: [
      {
        heading: 'Capture page',
        items: [
          'The download button sits right under the pitch, with a one-line pointer to the fine print; the long read about the helper and the box scan had pushed it to the very end of the page.',
          'Install steps for the optional Tesseract second opinion: the UB Mannheim installer, the PATH entry it does not add itself, the check, and a restart of Bosun.',
          'The fine print names the desktop app\'s log file (%USERPROFILE%\\.bosun\\bosun.log, new in desktop 0.3.2) for when nothing appears after "Run anyway".',
          'The vision helper\'s CPU path is its own small section, "If you lack VRAM but have enough RAM": one paste-able block (the pull, the two ollama variables that pin the model in RAM, the one that hides the GPU) and the Bosun timeout to add.',
        ],
      },
    ],
  },
  {
    version: '0.16.2',
    date: '2026-11-20',
    title: 'Priced',
    sections: [
      {
        heading: 'UEX marketplace',
        items: [
          'The minimum listing value now actually sees the price: 0.16.1 read every listing without it, so no listing was ever under the floor. Ties pick the price up on the next pass of the UEX lens; a row the floor cannot judge yet says "no price on file".',
        ],
      },
    ],
  },
  {
    version: '0.16.1',
    date: '2026-11-20',
    title: 'The floor',
    sections: [
      {
        heading: 'UEX marketplace',
        items: [
          'Minimum listing value (Settings → Integrations → UEX marketplace): a fed listing whose number times its own UEX price falls under it is held at sold out, and comes back by itself once the stock clears the bar — your “minimum trade 1M” disclaimer, enforced instead of advertising one box of Stileron. Empty = no floor; accepts M/k.',
          'Every tie can carry its own minimum in what its number counts (“Stileron 517 — minimum 15 SCU”) under UEX listings…; it replaces the value floor for that listing. A held listing says so on its row and in the Trade cell mark’s tooltip, with the number the stock would otherwise advertise.',
          'UEX listings… opens from the Trade tab bar too, while the UEX lens is on. Its rows now show the very number the automatic push sends — place split and floor included — and the listing’s price, title, place and expiry are refreshed from UEX on the UEX lens.',
        ],
      },
    ],
  },
  {
    version: '0.16.0',
    date: '2026-11-19',
    title: 'Stock on UEX',
    sections: [
      {
        heading: 'UEX marketplace',
        items: [
          'Your UEX listings follow your stock. Name one lens the UEX lens (Settings → Integrations → UEX marketplace) and every live sell listing whose item and quality match a line it releases is tied by itself: Bosun keeps the listing\'s in-stock number equal to the release — sold out when nothing is left, back when stock returns — and unties it when the listing goes. Title, price and description are never touched. UEX built the stock endpoint on request (thanks, Pomi).',
          'A listing counts only the stock at its own place (on by default): the place named in the ad — "Kel-To - Teasa Spaceport - Lorville" — is matched against where your holdings sit, so 800 Stileron split between Lorville and Ruin Station never advertises 800 at Lorville. A place Bosun does not know gets the whole release, and the dialog says so.',
          'The same settings page takes your UEX secret key (checked on paste, stored encrypted, forget any time) and the whole-SCU choice: cut off (7.4 → 7, the default) or round. "UEX listings…" on the Lenses page is the ledger: each tie, what its number counts (SCU, boxes or pieces, preset from the listing\'s unit), what UEX has and when, or why UEX refused — plus the listings no line answers for, and a hand tie for the odd one.',
        ],
      },
      {
        heading: 'Trade',
        items: [
          'The market grid can be evaluated through a lens, as the Materials table can: the lens chips sit at the end of the filter bar. The UEX lens wears the UEX wordmark wherever lenses are picked — Lenses, Materials, Trade.',
          'Two checks beside Sell… while the UEX lens is on. "Show listings" reads your live UEX listings, says how many are tied and how many have no line, and pins the UEX mark to every cell a tied listing answers for (red-tinted when UEX refused its last push); the check is remembered until you reload. "Update stock" pushes every tied listing\'s number now and then stays off until the stock behind one of them changes, whether or not the automatic push ran in between.',
        ],
      },
      {
        heading: 'Under the hood',
        items: [
          'The push runs through a small relay function that alone holds Bosun\'s UEX app token and the players\' keys (AES-256-GCM at rest); the browser never sees either. Dev builds call UEX in dry-run mode.',
        ],
      },
    ],
  },
  {
    version: '0.15.1',
    date: '2026-11-19',
    title: 'Tidy rows',
    sections: [
      {
        heading: 'Boxes',
        items: [
          'Fix: in the Sell dialog and the transfer box a boxed row\'s box icon has a column of its own, so its take and price fields line up with the unboxed rows instead of wrapping onto a second line (broken since 0.14.0). The strip of chosen boxes no longer spills into the row either: the icon lights up and names them on hover.',
          'Fix: selling or loading whole boxes failed with "the holding does not have 2 × 2 SCU at 2" when the scan had written two identical boxes as two rows. The server now collapses such rows before it takes from them (and before a transit stacks boxes onto them), and the rows already written are collapsed once.',
        ],
      },
      {
        heading: 'Fleet',
        items: [
          'A ship card with a live share link carries the same link icon as the Lenses page: a click copies the link without opening the ship. A stopped share shows nothing.',
        ],
      },
      {
        heading: 'Under the hood',
        items: [
          'Signed out, the app no longer runs its share and org reconcilers: as a visitor they read user tables with the anon key and logged "permission denied" errors on every visit to the front page. A permission denial without a session is now treated as session state, not a bug.',
        ],
      },
    ],
  },
  {
    version: '0.15.0',
    date: '2026-11-17',
    title: 'Boxes on show',
    sections: [
      {
        heading: 'Boxes',
        items: [
          'A personal share link can carry the boxes behind what the lens releases: the link dialog\'s new switch "boxes on the page" (off by default; flipping it on an existing link rewrites the link at once, and a live link keeps the boxes as current as its quantities). The shared page then says "Boxes included — click on any cell for box availability", and a held cell opens the boxes behind that tier (every quality from the Total cell): per exact quality, one glyph row per box size, biggest first, only a partial box spelling its fill, two columns when the list is long; a quality released by quantity says "boxes not recorded — ask the owner". Copy puts the lot on the clipboard as chat text. The boxes are the ones the lens actually frees, merged across places; an org link never carries boxes.',
          'The boxes panel in the holding dialog has a Copy button: the boxes as chat text, one line per distinct content, biggest first, pieces summed across box lines ("2 SCU - 1 pcs"), for a WTS post or a marketplace ad.',
        ],
      },
      {
        heading: 'Desktop',
        items: [
          'Refinery sync: when two panels of one screen are content-identical to one record still cooking, the refinery clock decides — the panel whose remaining time lands on the record\'s stored ETA (ten minutes of slack) is the continuation, a READY panel agrees with any ETA already past, and the order number is only the tiebreak after that.',
        ],
      },
      {
        heading: 'Under the hood',
        items: [
          'Game-data sync: a record the wiki shows imageless keeps the previous complete version\'s image (4.10.3 had lost 19 ship images 4.10.2 had), with a warning in the sync log; a repair script restores them for a snapshot written before that.',
        ],
      },
    ],
  },
  {
    version: '0.14.1',
    date: '2026-11-16',
    title: 'Out of the box',
    sections: [
      {
        heading: 'Boxes',
        items: [
          'The by-box selector is its own small dialog over the transfer box and the trade dialog, titled with the row it serves ("Gold q864 · which boxes leave", the boxed total on the right), instead of a popover that the row list could clip. Clicks inside it, and on its shade, close only the selector; the transit or trade behind it stays open.',
          'The lock line in the Materials table is the exact number again — the "+0.6 bound" suffix is gone from the cells and the totals. Click the cell instead: a claims dialog lists every holding of that tier (every tier from the Total cell) with its boxes, what your plans lock (pledges and org custody loud), what the lock pins beyond its number, what may leave, and which boxes those are.',
        ],
      },
      {
        heading: 'Under the hood',
        items: [
          'Dependencies brought current (the dependabot backlog): React 19.3, react-router 8.5 and the Catalog MCP\'s zod 4.6 each close a high advisory; Vite 8.3, TanStack Query 5.107, supabase-js 2.119, Sentry 11 — whose new data-collection switch is set to collect neither user info nor cookies, the same no-tracking posture as before. The MCP worker is redeployed with this release.',
        ],
      },
    ],
  },
  {
    version: '0.14.0',
    date: '2026-11-14',
    title: 'By the box',
    sections: [
      {
        heading: 'Free stock is whole boxes',
        items: [
          'Where a holding\'s boxes are known (a scan or a hand entry, still matching the total), what is FREE is now the boxes that can actually leave while every claim on it stays behind: a wishlist reservation, a pledge or a lens keep is still the exact number it says, and locks add up; the surplus a lock pins inside a box is shown as "+0.6 bound" beside the lock, never advertised and never claimed. Two plans keeping 0.4 each of two 1 SCU boxes lock 0.8 and still free one whole box. Unboxed, stale and piece-counted stock keep the arithmetic they had.',
          'A lens exposes whole boxes: "expose up to 3 SCU" of 4 SCU boxes exposes nothing, a cap trims whole boxes back, and the preview\'s decision chain reads "locked 0.4 · bound 0.6" with the boxes that may leave; a row without boxes says "by quantity". The WTS post and an org contribution describe boxes that can be handed over.',
        ],
      },
      {
        heading: 'Boxes move with the stock',
        items: [
          'The transfer box and the trade dialog show a box icon on a boxed row: it opens the by-box selector (a stepper per stack, a tick per partial) and the row loads or sells exactly those boxes. A typed take that happens to be whole boxes (3 on 1 SCU boxes) is taken by box; one that is not (2.5) is by quantity and leaves the holding\'s boxes stale, as before. Starting a transit, completing one and recording a sell from a location are now one transaction each.',
          'A transit\'s cargo carries its boxes and shows them; completing it writes them under the destination holding, merged with identical boxes there and dated at the move, so a scan at the origin is not lost at the destination. A sell\'s lines keep the boxes handed over. A pledge is still the number promised, but marking it handed over offers the by-box deduction pre-filled with the boxes that cover it ("that 0.682 box"), and the pledge dialog shows the backing boxes beside "you can back".',
          'Crafting leaves boxes stale on purpose: which box a craft draws on, and what partial it leaves, cannot be forecast — rescan or edit the boxes by hand.',
          'A held SCU holding with no boxes at all (a refinery delivery, stock never scanned) now wears a muted hollow box in the Materials table — "boxes unknown — scan or enter them" — so what still needs a scan can be seen at a glance; stale keeps its warning glyph. The mark appears once your ledger has boxes somewhere.',
        ],
      },
    ],
  },
  {
    version: '0.13.1',
    date: '2026-11-14',
    title: 'Ghosts',
    sections: [
      {
        heading: 'Box scan (desktop companion 0.3.1)',
        items: [
          'The review lists the qualities of the scanned ores the ledger holds at the location that the scan did not see, each ticked under "Delete inventory not in the scan" (on by default); Confirm deletes the ticked pairs in the same transaction. Only the scanned ores qualify: a kiosk filtered to one ore says nothing about the others.',
          'Scan reads: a tooltip laid over a bright crystal icon (Laranite, Beryl) is read where the cursor says it must be; a half-read tooltip is retried like a miss and never outvotes a whole read; a tile label whose Q hides under the tooltip still counts; a torn or icon-cut border is found again. When OCR and the helper disagree on a quality, the reading that is one of the ore\'s tiers (then the one the grid shows) is pre-filled, still amber, so Confirm is enough. Gems scan as pieces: the kiosk\'s 1 mSCU containers stacked ×13 are 13 gems in the ledger, not 0.013 SCU; a stack chip the frame misses gets a zoomed second look, and a gem whose chip still does not read asks for its count instead of pushing one.',
        ],
      },
    ],
  },
  {
    version: '0.13.0',
    date: '2026-11-14',
    title: 'By the box',
    sections: [
      {
        heading: 'Boxes',
        items: [
          'Materials remember their boxes: behind a material’s quantity you can describe the containers it sits in — "3 × 4 SCU, full", "1 × 1 SCU at 0.722" — from the edit dialog’s new Boxes disclosure. Set total from boxes writes the rows and the summed quantity in one go. Box sizes are the game’s seven (1 to 32 SCU); a fill above the box, a zero count or a size the game does not make are refused before they reach the ledger.',
          'Stale, never wrong: the quantity stays the truth. A craft, a move or a hand edit changes it as before and simply leaves the box description behind; a holding whose boxes no longer add up shows a stale-since chip in the dialog (date, total, box sum) and the warn glyph in its tier cell. Hover a cell to see its boxes per location. Re-applying the boxes clears it; no boxes described means unboxed, and nothing nags.',
          'Milli-SCU everywhere: the quantity field steps by 0.001, Logistics cargo chips and transit stock buttons show three places, and the server no longer rounds a saved quantity to two.',
          'History gains the scanned channel for the desktop companion’s box scan (0.3.0): rows written by a sweep of the freight kiosk say so.',
        ],
      },
      {
        heading: 'Box scan (desktop companion 0.3.0, experimental)',
        items: [
          'Collect boxes at the freight kiosk: open it, press Ctrl+Alt+Z, then hover each box tile and hold still for a moment. The instant the cursor rests long enough for the tooltip to appear, the companion takes one screenshot (a shutter click), reads the tooltip — material, quality, box size, fill — and lists it in a small collecting window with a ping; a buzz means nothing was read. Nothing is taken while the mouse moves, and nothing is sent to the game. Press the chord again to open the review; with the vision helper running each box is read once more and merged, as for refinery captures.',
          'The grid is the check: tile labels give the expected boxes per quality, so the dialog says "3 of 4 tiles of q874 hovered" rather than quietly writing three. Empty containers (the refinery’s empty-box bug) and other items’ tooltips are skipped and counted.',
          'Pick the location, then replace: the kiosk does not name where you are, so the dialog pre-fills your last confirmed location in amber and waits until one is picked. Each scanned material and quality shows Before · Scanned · Δ, expandable to the boxes, every cell editable. Confirm replaces exactly those pairs at that location; everything else there is untouched, and Cancel writes nothing.',
        ],
      },
    ],
  },
  {
    version: '0.12.0',
    date: '2026-11-10',
    title: 'A second pair of eyes',
    sections: [
      {
        heading: 'AI vision helper (desktop companion 0.2.0, experimental, optional)',
        items: [
          'Run a small vision-language model on your own GPU (ollama, qwen3-vl:8b-instruct) and the companion reads every refinery capture twice: the built-in OCR and the model, each blind to the other, merged cell by cell. Where both agree the amber clears; where they disagree you see both readings and swap with a right-click. A row only OCR produced that matches no material is dropped as panel furniture; a row only the model saw comes in amber for you to accept. Every cell says who read it. Nothing skips the confirm dialog, and without a model the app behaves exactly as before.',
          'It reads panel by panel — one request per work order, cropped from where OCR found it, at native resolution. Fused cells get two more ways out: a model row whose digits start with the fused string splits it, and a fused row the model missed gets a zoomed re-read of the strip.',
          'The hum tells you: with the helper engaged the capture hum carries a slow sonar sweep; the plain hum means OCR alone. The hum loops until the ping and the read runs off the window thread — no more silent seconds with a frozen window.',
          'Every capture is kept losslessly in ~/.bosun/captures/ (last 200) with what each reader saw and what you confirmed — your evidence, and the corpus a replay command grades the readers against.',
          'Setup, a VRAM table by card memory and the honest limits are on the Capture page under AI Vision helper.',
        ],
      },
      {
        heading: 'Confirm dialog',
        items: [
          'Two numbers to confirm, not four: the dialog shows quality and yield. To do and done are still read, checked (to do + done = yield) and sent, but any doubt about them colours the yield instead of two more cells — hover a yield for the arithmetic.',
          'A rule marks where each order starts, the legend wears the cells’ own colours, and the dialog remembers the size and position you leave it in.',
          'The station name stops at the banner gap, so the in-game r_displayinfo overlay no longer rides into the scan log.',
        ],
      },
    ],
  },
  {
    version: '0.11.1',
    date: '2026-11-08',
    title: 'Locks stay in their lane',
    sections: [
      {
        items: [
          'An "all but" lock no longer pools across materials: "all but 1 SCU" on a category (or multi-material) rule keeps the best 1 SCU of EACH matched material home. Pooled, it scattered the withheld quantity in slivers over every lane — 0.03 SCU off the Iron, 0.04 off the Ouratite — which is no lock anyone meant. Saved lenses need no edit; existing all-but rules simply evaluate per material now.',
          'The each/total switch is gone from "all but" rows accordingly — the lock is per material by definition, and the row pins "each" to say so. Keeps are untouched: a pooled "keep 2 SCU of any mineral" stash is still yours to say.',
        ],
      },
    ],
  },
  {
    version: '0.11.0',
    date: '2026-11-07',
    title: 'Ask your AI',
    sections: [
      {
        heading: 'Catalog MCP server',
        items: [
          'Bosun’s Catalog is now an MCP server any AI chat can plug into — claude.ai (every plan, Free included), Claude Code, Cursor, ChatGPT’s developer mode. One URL, no account, read-only public game data: the /mcp page in the footer has the address and the two-minute setup.',
          'Twelve tools cover the questions worth asking: fuzzy search, blueprints with their slot options and quality curves, recursive crafting cost, predicted craft outcome (a calibrated model — verified against a real Helix II), dismantle returns with blacklist warnings, mining locations with odds and quality ranges, per-exact-quality market estimates, and set-level material queries ("all materials that…" in one call).',
          'The know-how ships with the server: a guide tool carries the domain rules (the q0/q500 traps, why estimates never cross quality brackets, how craft quality really works), and curated field notes fill gaps the wiki data misses — starting with where Sadaryx actually comes from.',
          'Three ready-made prompts — craft-plan, mining-run, price-check — appear in claude.ai’s + menu once connected.',
          'Every answer states the game build it describes, so a patch-stale fact can’t masquerade as current.',
        ],
      },
    ],
  },
  {
    version: '0.10.0',
    date: '2026-11-07',
    title: 'Say it in one rule',
    sections: [
      {
        heading: 'Lens rules, extended',
        items: [
          'Expose rules learned "all but": instead of budgeting what goes out, name what stays home — "expose my iron, all but 2 SCU" keeps the best 2 protected (like a keep) and lets the rest out. The preview reads it as one decision.',
          'Quantities learned "each": a keep (or an all-but) can apply per material instead of one pooled total — "keep 0.5 of each, just in case" is finally one rule, not one rule per material.',
          'Rules can target a whole category — minerals (ship-mining) or harvestables (hand & ROC). Category rules follow the catalog, so materials added in a future game version are covered without touching the lens.',
          'Rules can also target a set of materials: pick several into one row ("keep 1 SCU each of Savrilium and Stileron") instead of duplicating the rule.',
          'SCU and pieces never mix in one pooled quantity: where a selection spans both, the quantity applies per material (the editor says why), and quality windows, chain order, breaks and every existing lens behave exactly as before.',
        ],
      },
    ],
  },
  {
    version: '0.9.0',
    date: '2026-11-02',
    title: 'All hands',
    sections: [
      {
        heading: 'Organisations',
        items: [
          'A new section: Orgs — a virtual shared inventory for your crew. Members attach one of their lenses and what it exposes pools up; nothing is ever transferred, everyone keeps their own stock, and leaving takes it with you.',
          'Invites are links: mint a code (expiry and uses are yours to set), hand it out, and preview exactly what an invitee will see without spending a use. A new org starts as a draft — its share links stay dark until two members contribute a lens.',
          'The pool wears the Materials grid you already know — filters, tier columns, and a per-member breakdown behind every cell — with locations aggregated away by design: members see what, not where.',
          'A Trade tab prices the pool like your own Market view — what a selling run could fetch, per tier, with the org’s Discord WTS post one click away.',
          'The Members roster reads like a ledger: role, contributing state, what each lens currently exposes, how fresh that exposure is, and each member’s last delivery. Owner tools ride the row.',
          'Contributing to several orgs? Your free stock drains top to bottom — the same SCU is never shown to two orgs at once; arrows on the manage page decide whose window comes first.',
        ],
      },
      {
        heading: 'Org wishlist — goals, pledges, deliveries',
        items: [
          'Goals arrive from Crafting: the “+ Org” button on a preset card puts the build on the org wishlist — ranked must-have / desired / nice to have, each goal with a wishlist lead (the founder by default).',
          'A pledge is a consented, exact-quantity promise. The dialog deals in the preset’s own tiers — precise slots pin their quality, ranged ones pick from the ladder — and every option says what your hangar can actually back. A pledge your holdings can’t keep never leaves the dialog; when nothing can back one, it says so in a single sentence.',
          'Ranged goals pledge straight off the chevron ladder — click a tier stop to pledge at it, and the fabricator math follows the pledged mix exactly as it does on your own wishlist.',
          'Delivery is a handshake: the pledger marks the goods handed over (with an offered ledger deduction), the lead confirms receipt (with an offered stow). When pledger and lead are the same person, one click delivers in place — no deduct, no stow, no dance.',
          'Delivered goods sit in the lead’s hangar as org custody — earmarked for the goal, outranking even the lead’s own plans, released when the fulfilled goal is removed. Custody can never back a new pledge or slip into a sale.',
          'Every goal closes with its pledge roster: participant names on the card, and behind one button the full board — material by tier, each member’s pledged / in flight / delivered, your actions right where the number is. The Orgs badge in the nav counts the open goals across your orgs, plus hand-overs waiting on your confirmation.',
        ],
      },
      {
        heading: 'Your ledger, org-aware',
        items: [
          'The claim ladder grew a top rung: org custody first, then your wishlist, then open pledges, then lenses. Materials and Trade now mark the hard part of a lock — pledged or custody — with a filled warning chip beside the familiar one: that stock is spoken for, and not by you alone.',
          'Gems count as pieces everywhere — rosters, pledges, exposure — instead of masquerading as SCU.',
        ],
      },
    ],
  },
  {
    version: '0.8.2',
    date: '2026-10-24',
    title: 'Steady hands',
    sections: [
      {
        heading: 'Lenses',
        items: [
          'Live share links now settle after a change instead of re-pushing the same payload every two seconds — the freshness check compared the stored copy byte-for-byte, and the database returns it with its fields reordered, so it never looked “same”. One real update per real change now, and the snapshot time only moves when the stock does.',
        ],
      },
    ],
  },
  {
    version: '0.8.1',
    date: '2026-10-24',
    title: 'Shakedown',
    sections: [
      {
        heading: 'Lenses',
        items: [
          'A break now gates everything below it — keep rules included. “Expose 600–900 and stop” means exactly that; a keep further down can no longer hollow the exposure out from under it.',
          'Rule subjects no longer freeze as “(unknown)” when the Lenses tab loads before the catalog — names resolve live and heal the moment the data lands.',
          'Share links: the name is optional everywhere (empty takes the lens name — the placeholder is the default), and the description now introduces itself as what it always was: a note to visitors. Timezone, availability, trade minimums…',
          'The public page renders that note as a quoted message from the sender — accent bar, cited to your name, your line breaks preserved.',
        ],
      },
    ],
  },
  {
    version: '0.8.0',
    date: '2026-10-24',
    title: 'Through the lens',
    sections: [
      {
        heading: 'Lenses',
        items: [
          'A new Storage tab: Lenses — named outbound filters over your own materials. “Iron 900+, but keep 1 SCU for me” becomes a saved, reusable selection; a lens exposes nothing until a rule opens it, and lenses never interact with each other.',
          'Four rule kinds: keep (held back for you — always runs first), expose, hide, and cap (a ceiling on how much leaves). The chain reads top to bottom with every rule reshaping the result; a rule marked “break” settles its stock early. The wishlist outranks everything — lenses only ever divide your free stock.',
          'The preview is your Materials grid lit by the lens: a green aperture marks a fully exposed cell, red hidden, amber partial — and clicking any cell opens its decision chain, every rule’s touch spelled out in order. A switch flips the numbers between what leaves and what you hold.',
          'On Materials, lenses ride the grid’s title row as view-through chips behind the aperture icon — pick one and the table shows exactly what that lens exposes.',
          'Sell post: what a lens exposes pastes straight into the Discord WTS composer.',
        ],
      },
      {
        heading: 'Share links',
        items: [
          'Up to ten named links per lens. A live link follows your stock — your app keeps it fresh while you are signed in; a snapshot stays frozen until you refresh it. Deleting a link kills its URL for good.',
          'One-off links burn on the first read by anyone but you — the page warns the reader to copy what they need before closing. Your own opens never spend them.',
          'Opt-in Discord contact: the public page can name you as @you on Discord, linking your profile so visitors can actually reach you.',
          'The public page wears the Materials grid, filters included, says plainly whether it is live or frozen (and since when, in the visitor’s own timezone) — and advertises the game patch your inventory is on, not the dataset build.',
        ],
      },
    ],
  },
  {
    version: '0.7.4',
    date: '2026-10-22',
    title: 'As built',
    sections: [
      {
        heading: 'Crafting',
        items: [
          'Clicking a crafted item in the Stash opens its configurator at the unit’s own slot mix — the page describes the item in your hand, not a default build. The reset button is the way back to baselines.',
          'Craft-log entries lead the same way: a batch’s recorded mix rides into the configurator with the link.',
        ],
      },
    ],
  },
  {
    version: '0.7.3',
    date: '2026-10-14',
    title: 'Point taken',
    sections: [
      {
        heading: 'Patch day',
        items: [
          'The patch banner now watches every version bump, point releases included — 4.10.2 forced a full reset while the old gate only woke for 4.11-sized jumps. Your profile tracks the exact version it rolled to; the ledger still counts 4.10.x as one economy.',
          'The roll wizard stops presuming: wipes vary per patch (4.10 took the ore, 4.10.2 left it), so “materials are lost” now starts unchecked and every step is optional — tick what the patch actually did.',
          '“Leave as is”: a patch that spared you is one click to acknowledge — your profile adopts the new version and not a single row moves.',
          'Settings grew a Patch day section: re-run the roll whenever you need — for the banner you clicked away, or the wipe Bosun never noticed.',
        ],
      },
    ],
  },
  {
    version: '0.7.2',
    date: '2026-09-22',
    title: 'Suit up',
    sections: [
      {
        heading: 'Crafting',
        items: [
          'Wishlist a whole armor set in one click: “+ Set…” on any saved preset finds the suit’s pieces (paint variants stay separate sets), carries the preset onto each, and adds the entries together — pieces already planned under the same preset name sit unchecked, while the same set under a different preset counts as a new build.',
          'Deleting a preset can no longer silently retarget a wish: a preset that is the live target of open wishes now asks first and takes those wishes with it — including the offer to take a whole set’s wishes and presets down in one confirmed sweep. The guard lives in the database, not just the UI.',
          'The wishlist keeps up across browser tabs: coming back to the tab revalidates your data, and a soft wash over the page marks the moment something actually changed elsewhere.',
        ],
      },
      {
        heading: 'Locker',
        items: [
          'Attachment tiles introduce themselves: the photo rides the top of the tile with the attachment’s name underneath — no more telling suppressors apart by silhouette.',
          'The outfit you wear can carry a name without being stowed anywhere — name it right beside the Worn title. Stowing it later inherits the name, and equipping a kit stamps the kit’s name onto what you now wear.',
        ],
      },
      {
        heading: 'Trade',
        items: [
          'An anonymize switch on the trade log: partners show as “Trader 1, Trader 2, …” — stable across filters — so a screenshot exposes no handles.',
        ],
      },
    ],
  },
  {
    version: '0.7.1',
    date: '2026-09-09',
    title: 'Numbers that mean something',
    sections: [
      {
        heading: 'Crafting',
        items: [
          'The wishlist’s per-property value now speaks each item’s language: armor answers in resulting stats (46% mitigation, 116 °C), guns in theirs — fire rate in RPM, damage per shot in the weapon’s dominant type, recoil in degrees and seconds — matching the crafting configurator digit for digit. The value follows the chevron you hover, as before.',
          'A small * marks values that hide more than they show — a material moving several stats at once (a frame turning all three recoil axes), or a total summed across materials; the tooltip points at the crafting configurator for the full picture.',
          'Editing a preset now reaches the wishlist without a full reload — a precise ↔ range flip reshapes the ladders the moment you look.',
        ],
      },
    ],
  },
  {
    version: '0.7.0',
    date: '2026-09-08',
    title: 'The Locker',
    sections: [
      {
        heading: 'Locker',
        items: [
          'A new section — the Fleet twin for your character. The armor rack lines up your six pieces with their wiki shots; weapons and tools sit in banner cards named the way you think (Weapon 1/2, Sidearm, Utility, Gadget), each stowed gun opening its optics, barrel and underbarrel as game-style attachment tiles. Magazines, grenades and medpen loops are deliberately not managed.',
          'The slots follow the game’s real rules, field-verified: weapon points are character-level (wearing a backpack takes over the torso’s back mounts — never four rifle slots), handheld tools ride weapon slots too (a MaxLift stows on the back, a medgun holsters as the sidearm), the “knife” slot is really the second utility slot, and a multitool opens its head slot — the tool is inert without an OreBit, LifeGuard, SRT or tractor head.',
          'Worn gear is storage too: equipping from Stash moves the unit onto your character — it reads “worn” in every place list — and heavier torso armor takes bigger backpacks, the size gate coming straight from the armor’s own ports.',
          'Kits: stow everything you wear as a named set at a location, then equip a kit in one step — what you had on lands loose at that location and the empty kit stays, ready to be refilled. Swaps run server-side: whole, or not at all.',
          'The gear library is finally complete: the catalog sync learned every non-craftable sight, barrel, underbarrel, gadget, knife and shop armor piece — about 1,900 items the blueprint data never met — mounts included. Pickers collapse the wiki’s same-name ghosts (a multitool listed once per pre-fitted head, recolors sharing a label) to one entry each.',
        ],
      },
      {
        heading: 'Crafting',
        items: [
          'The craft box lets you choose what each slot consumes: chips under every material offer the calculated mix or one exact quality you hold — so a breakpoint build can go all-q912 instead of burning the last crumbs of a scarce q960 stack. Crumbs too small for a whole craft only ever serve the mix, and the box opens on the location that crafts the most.',
          'Wishlist rows now say what a slot’s property actually achieves: the value rides right after the property name — the best fulfillable tier at rest, the hovered chevron’s value while you point.',
          'The library arrives whole on a cold visit: bulk reads fetch in parallel batches (the modifier table alone is 6,500 rows), the grid waits for every column, and the wishlist’s spinner marks the wait.',
          'Undoing a craft whose product was the last unit of its stack works again (it used to trip the quantity guard and undo nothing).',
        ],
      },
      {
        heading: 'Storage',
        items: [
          'Stash gained a place facet — filter rows by where their units sit, ships and (now) your character included.',
        ],
      },
    ],
  },
  {
    version: '0.6.9',
    date: '2026-09-04',
    title: 'Open market',
    sections: [
      {
        heading: 'Trade',
        items: [
          'The trade box covers the whole inventory now: sell any holding — gear included — and buy items and commodities, not just crafting materials. Bought items land at the q500 loot/shop convention (buying crafted gear at its real quality is a future step); commodities trade flat at q0, whatever the facility.',
          'The sell list learned the transfer-box manners: the three-way kind switch, a name filter, and anything with a quantity entered stays pinned above the line — it sells no matter what you filter.',
          'The log filters by direction too — bought · sold — beside the channel and location filters; the filter form moved above the log box (the storage pages’ pattern) and the standing “unreliable pricing” banner retired.',
        ],
      },
      {
        heading: 'Storage',
        items: [
          'Every shelf can start a deal: a Trade button beside ⇄ Transfer opens the box on a Buy-or-Sell chooser with that shelf preselected.',
        ],
      },
      {
        heading: 'History',
        items: [
          'Polish round: terse timestamps ("Aug 21, 23:54", 24h), the reference link moved into the Note column (the Channel chips stay uniform), and the Lost quick chip retired — the channel select covers it without shouting.',
        ],
      },
    ],
  },
  {
    version: '0.6.8',
    date: '2026-09-03',
    title: 'Sorted cargo',
    sections: [
      {
        heading: 'Storage',
        items: [
          'Every shelf can start a transfer: Materials, Stash and Commodities carry a ⇄ Transfer button next to Add, opening the transfer box with that shelf preselected.',
        ],
      },
      {
        heading: 'Logistics',
        items: [
          'The transfer box got manners for busy locations: a Materials · Stash · Commodities switch (click the active one to see everything again) and a name filter. Anything you have already loaded stays on screen no matter what you filter — pinned above the line — and always ships.',
        ],
      },
      {
        heading: 'History',
        items: [
          'Materials and commodities join the History tab — every refinery yield, trade and transit of cargo, with SCU deltas — filterable by the same three-way switch. Recorded since 0.6.6 went live; older material changes predate the log’s memory.',
        ],
      },
    ],
  },
  {
    version: '0.6.7',
    date: '2026-09-02',
    title: 'Best case',
    sections: [
      {
        heading: 'Crafting',
        items: [
          'The library says what a recipe is for: each ingredient wears the same chevrons as the workbench (two = the stat that matters, one = secondary), and the primary’s ingredient adds the best craft and where it lands, e.g. "+13.5% [+15%] → 45% [46%]" on a heavy core that starts at 40% damage mitigation — the hard-but-realistic ceiling (q950 mats) up front, the theoretical q1000 bracketed and subdued.',
          'Armor damage mitigation is a real stat now, not a bare percentage: the workbench shows the resistance (40%) and what a craft makes of it (44% at +10%), verified in-game.',
        ],
      },
      {
        heading: 'Crafting, small print',
        items: [
          'The library grew a material filter — every material a slot accepts counts, not just the one shown — and a floating ⓘ badge on the table explaining the chevrons and the readout.',
        ],
      },
      {
        heading: 'Under the hood',
        items: ['The Stash unknown-location check waits for the fleet to load, so a ship as a place no longer trips it (a Sentry false positive).'],
      },
    ],
  },
  {
    version: '0.6.6',
    date: '2026-08-30',
    title: 'Lost & found',
    sections: [
      {
        heading: 'Storage',
        items: [
          'Storage gets a History tab: every change to an item holding, newest first, with why it happened as a chip (added, edited, trade, transit, crafted, craft undone, patch roll, equip, lost), a link to the deal, transit or craft behind it, and the note left on a write-off. Filter by item, by channel, or hit "Lost" for the MIA list; the clock icon on a Stash row opens the tab on that item. Materials and commodities are consumables and stay out of it.',
          'Declare lost: the honest verb for gear the game took. Edit holdings on a Stash row now offers "Lost…" beside the bin (how many, and a note); a ship page with your parts aboard offers "Declare lost…" for all of them at once — the ports empty, the hull stays registered for insurance. Neither is a delete (a correction) nor a sale.',
          'Holdings can be edited and deleted at last: a pencil next to the location pin on Materials, Stash and Commodities opens the row\'s holdings, one line each. Change a value and the line grows a Save button; "Save all" wakes up in the footer; a bin icon (with a confirm) is always there. Edits stay small on purpose: quantity for items and commodities, quantity and quality for crafting materials (a quality change folds into the row already at that quality).',
          'Deleting a unit that sits on a ship\'s port empties that port — the dialog says which ship before you confirm.',
        ],
      },
      {
        heading: 'Fleet',
        items: [
          'Ports can be empty. Unequipping leaves the port bare, as the game does once you have pulled a component; the stock part is one click away in the equip dialog ("Stock") when you want it back.',
        ],
      },
      {
        heading: 'Everywhere',
        items: [
          'Sectioned pages remember their tab for the session: hop Stash to Trade and back and you land on Stash again, filters included. Storage, Trade, Wishlist and Settings; a fresh browser tab starts on the defaults.',
        ],
      },
      {
        heading: 'Under the hood',
        items: [
          'The 4.10 dataset carries real 4.10 crafting data (ore pods, mining modules, the new armor sets). The recipe source now comes from SCMDB\'s public data mirror (thanks, Krovax), so the scheduled sync sees new recipes on its own; a within-patch recipe tweak can be pulled in place without waiting for a wiki build.',
        ],
      },
    ],
  },
  {
    version: '0.6.5',
    date: '2026-08-27',
    title: 'Paper Trail',
    sections: [
      {
        heading: 'Craft log',
        items: [
          'Every craft is now a fact of its own: the Wishlist gets a Craft log tab — product, quality achieved (the slot mix on hover), where, under which patch, when — independent of where the item went afterwards. Expand a row for what the recipe consumed at those qualities and a rumour-voiced aUEC figure.',
          'Undo craft: the unit leaves the stash, the materials come back at the recorded qualities (if they were taken), the wish counts one fewer — or it refuses, when the unit is no longer where it was made.',
          'Fulfilled wishes can be archived: they leave the wishlist for good (wishing again is one click); their crafts stay in the log. The patch-roll wizard archives fulfilled wishes by default.',
          'Crafts fold into batches on the page — the crafts of one wish, or the same recipe at the same mix on the same day — with totals invested across the batch and the units listed beneath.',
          'Crafts made before the log existed are reconstructed from the wishlist at their preset qualities and marked "est." — nothing is invented as fact, and they cannot be undone.',
        ],
      },
      {
        heading: 'Under the hood',
        items: [
          'Error reporting only speaks from production builds (the dev server was chatting about hot reloads), and a visitor whose clock is behind ("JWT issued at future") is a session hiccup, not a bug report.',
        ],
      },
    ],
  },
  {
    version: '0.6.4',
    date: '2026-08-27',
    title: 'Parts Stay Aboard',
    sections: [
      {
        heading: 'Patch roll',
        items: [
          'The roll knows about ships now. 4.10 confirmed it: equipped components stay on the hull (insurance brings them back), so a new checklist line keeps parts aboard by default; untick it if yours turned up in the home inventory and the ports revert to stock. Before this, a roll would have dragged every equipped part home while the ship page kept showing it aboard.',
        ],
      },
    ],
  },
  {
    version: '0.6.3',
    date: '2026-08-26',
    title: 'Eyes Open',
    sections: [
      {
        heading: 'Home',
        items: [
          'Nine cards now: Fleet gets its card, Community links the Discord, and two roadmap teasers name what is next — Kit (FPS loadouts, the Fleet twin for personal gear) and Orgs (shared inventory and wishlists).',
        ],
      },
      {
        heading: 'Patch roll',
        items: [
          'The home picker offers exactly the twelve primary residences the game does — Stanton, Pyro and Nyx — instead of every storage location. The four Nyx service stations become storage locations at the next data sync.',
        ],
      },
      {
        heading: 'Under the hood',
        items: [
          'Error reporting is live (Sentry, as the privacy page has promised since July): crashes, failed requests, and — new habit — data that breaks a rule of the game model, like a crafted part without its slot mix, now get reported instead of silently rendering a guess. Nothing about who you are travels; the exact field list is on /privacy.',
        ],
      },
    ],
  },
  {
    version: '0.6.2',
    date: '2026-08-25',
    title: 'Frozen Links',
    sections: [
      {
        heading: 'Fleet',
        items: [
          'Share links now freeze a snapshot: what a visitor sees is the loadout as it was when you shared (or last hit \'Update snapshot\' — same link), rendered against the catalog version you shared with, crafted parts at their real slot mix. Edits stay private until you choose to publish them.',
          'Stopping a share no longer breaks the link: it turns into a plain "this <model> loadout is no longer shared" page — model only, no title, no name — and sharing again revives the same URL.',
        ],
      },
      {
        heading: 'Stash',
        items: [
          'Moving a crafted part between stash and ship kept only its average quality and dropped the slot mix — the ship page then showed lower properties than crafted. The mix now travels with the unit; parts moved before this fix show the average until re-crafted.',
        ],
      },
    ],
  },
  {
    version: '0.6.1',
    date: '2026-08-24',
    title: 'Loose Ends',
    sections: [
      {
        heading: 'Fleet',
        items: [
          'The equip dialog no longer offers a unit that is already equipped on another ship — taking it would have quietly stripped that ship. Units parked on other hulls now read "aboard <ship>" instead of "(unknown location)".',
          'Locked ports show only when the hull has no changeable port of that type: capital cores stay listed read-only, but the MOLE\'s three per-cab radar dummies are gone — bones, not components.',
        ],
      },
      {
        heading: 'Crafting',
        items: [
          'Mining lasers show Impact Force — their primary — in the product stats table (combined delta; the beam-by-beam mapping is still unverified in-game, so no fabricated base value).',
          'The "Add craft" patch picker offers every patch since crafting landed in Alpha 4.7 — 4.7, 4.8, 4.9 — not just the versions Bosun has synced.',
        ],
      },
    ],
  },
  {
    version: '0.6.0',
    date: '2026-08-24',
    title: 'Fleet Week',
    sections: [
      {
        heading: 'Fleet',
        items: [
          'Your hangar, finally: the Fleet page lists the ships you own as cards — hero shot, role, and the equipment aboard as component pills. Filter by name or profession, hide the pills when you are browsing hulls, and import your whole fleet from a StarJump FleetViewer export (flight-ready hulls matched, quest variants collapsed to the base hull).',
          'Edit mode turns the cards into drag handles: reorder the fleet and the order sticks. While dragging, the grid re-flows live so the card ghosts exactly where it will land.',
        ],
      },
      {
        heading: 'Ship pages',
        items: [
          'Every ship opens into its own page: hero image, base stats (career, dimensions, mass, speeds, cargo, hull HP) and the full component loadout read from the game data — including nested weapon mounts and mining-laser module slots.',
          'Ports equip from two pools. Your stash: the unit physically moves aboard, stays linked, and its location reads "aboard <ship>" everywhere; unequipping asks where the part goes. The game library: the full catalog of shields, coolers, power plants, quantum drives, radars, weapons and mining gear — configure freely, no inventory strings attached.',
          'Crafted parts carry their numbers: a stash part shows its live crafted properties on the row, in priority order, evaluated at the exact slot mix it was crafted with.',
          'A ship with stash parts aboard refuses to be removed until they are unequipped — the modal says what is still aboard.',
        ],
      },
      {
        heading: 'Component pills',
        items: [
          'A hand-drawn icon set — power, coolers, shields, quantum, jump drives, radar, weapons, lasers, modules — each in a ring that doubles as a quality gauge: q500 is the empty ring, q1000 closes the circle. "def" is stock; the numbers band by colour from 700 up.',
        ],
      },
      {
        heading: 'Share your build',
        items: [
          'Every ship can mint a public link: a read-only twin of the ship page — stats, loadout, crafted properties, "shared loadout by you". The link stays stable until you revoke it; revoking kills it for everyone, and sharing again mints a fresh one. Visitors see this one ship and nothing else.',
        ],
      },
      {
        heading: 'Crafting fixes',
        items: [
          'Power pips finally speak pips: they are stepped bonuses (−2…+2 per slot), not percentages — a q580 stator reads "+0 pips" instead of "−100%", and the product stat moves (21 → 25 pips). Fixed everywhere: configurator, stash, wishlist.',
          'Integrity promoted to secondary for shields and power plants — you are dead if either stops working.',
        ],
      },
      {
        heading: 'Under the hood',
        items: [
          'The sync now walks every vehicle\'s full port tree and pulls the game item catalog for all component types, mining-laser module slots included.',
          'Catalog data never refetches on window focus (snapshots are immutable by design), whale fleets no longer overflow query URLs, and the Fleet grid waits for the whole dependent chain before painting — no more pills popping in late.',
        ],
      },
    ],
  },
  {
    version: '0.5.1',
    date: '2026-08-23',
    title: 'What Does q907 Go For',
    sections: [
      {
        heading: 'Trade · Market',
        items: [
          'A "per SCU" switch flips the table between two views. Off (default): stock assessment — totals for what you hold, blank where you hold nothing, because zero is valid math. On: the market price per SCU in every tier cell, held or not — the number people actually ask each other for. "Show unheld" lives under it and lists the materials you hold none of.',
        ],
      },
      {
        heading: 'Crafting',
        items: [
          'Every component now gets the base → crafted → delta stats table weapons always had: shields, coolers, power plants, quantum drives, radars, tractor beams, salvage heads and armor. The sliders move the crafted column.',
          'Bosun knows which stat matters. Each recipe family carries a curated priority — fracture power for a mining laser, speed for a quantum drive, shield strength for a generator — shown as a mark next to the stat (● primary, ○ secondary). Preset cards lead with that stat at the preset\'s qualities instead of an average quality, and slot rows, Stash columns and wishlist ladders pick their headline the same way.',
        ],
      },
    ],
  },
  {
    version: '0.5.0',
    date: '2026-08-23',
    title: 'UEX: Asks Are Not Deals — trying to get more reliable averages',
    sections: [
      {
        heading: 'Market prices, done properly',
        items: [
          'Bosun now keeps its own player-market history. Every day it records each UEX listing it can see — exact quality, patch, seller, free text — forever, instead of leaning on UEX bracket averages that forget everything after a month.',
          'Listings that should not price anything no longer do: sold-out listings, storefront accounts (flagged by behaviour plus a curated list), crafted gear cross-tagged to its material, and per-lot prices on fractional boxes that cannot be normalised. Listings that show real turnover — quantity changing day to day, a quick sale, a price cut — count double.',
          'The price you see is a patch-aware median: this patch\'s last week leads, its last month damps, and at a patch boundary the previous patch\'s FIRST week stands in — never its end-of-patch dump. Bracket averages remain only where no estimate exists yet.',
          'Rare qualities get a long-term benchmark: Bosun\'s own daily medians across every patch it has seen (each patch\'s final-week dump left out). A month with one or two listings leans on it, the flag counts listings over the cell\'s lifetime, and when the live market runs far from the benchmark the live market wins — demand moved.',
        ],
      },
      {
        heading: 'Trade · Market',
        items: [
          'Every tier cell is priced, held or not — per SCU where the bucket is empty, totals where you hold stock. A "show unheld" switch lists the materials you hold none of.',
          'Colour now means one thing: green when the UEX side clears your worth-the-trip bar against the kiosk, neutral otherwise. Thin or suspect evidence is a small warning glyph with the reason in its tooltip — a profitable-but-thin spot is green with a glyph, not greyed out.',
          'The cell card names the evidence: how many listings stand behind the number, how many were ignored as storefront or sold-out, and which window produced it.',
        ],
      },
    ],
  },
  {
    version: '0.4.9',
    date: '2026-08-23',
    title: 'Where Is It, Exactly',
    sections: [
      {
        heading: 'Commodities',
        items: [
          'The Commodities table gains the location filter Materials always had: pick a place and every row narrows to what sits there — one cell, one total, no tail. With "meaningful rows only" on, that is your shelf at that location and nothing else.',
        ],
      },
    ],
  },
  {
    version: '0.4.8',
    date: '2026-08-22',
    title: 'The Ranta Dung Club',
    sections: [
      {
        heading: 'Commodities get a room of their own',
        items: [
          'A whole universe of goods lived outside the app until today: everything you gather, buy, haul, and sell as-is — gases, halogens, alloys, synthetics, processed goods, food, vice, organics, waste, ship restock supplies. None of it has a quality ladder, a refinery run, or a blueprint slot, so none of it fit Materials. Storage grows a fifth tab, Commodities, where all of it finally has shelves.',
          'The table thinks in locations, not qualities: each commodity’s row shows where it sits, busiest stash first, folding the long tail into “and X SCU at Y other locations”. The pin opens the full per-location list. The familiar name filter and the meaningful-rows switch carry over from Materials.',
          'Adding is two fields — what and how much. No quality asked, because these goods simply don’t have one.',
          'Inert Materials and Mixed Mining, long barred from Materials as non-craftables, are welcome here — sellable refinery leftovers are exactly what this shelf is for.',
          'And yes: Ranta Dung is trackable now. The club that named this gap finally gets its room.',
          'Shop-bought refined metals — Aluminum, Titanium, Copper and friends at q0 — finally have a home too: they list on Commodities as flat stock, and Materials stops pretending they are T0. Add them here; the Materials add dialog no longer offers q0, while buying them at a kiosk through Trade still lands them on this shelf.',
        ],
      },
      {
        heading: 'Refinement log learns the trade-log filter',
        items: [
          'The material filter is now the same picker the trade log and the add dialog use: type a few letters, pick, and it becomes a chip — stack several to see orders carrying any of them. A quality range (min – max) joins it.',
          'An order stays in the log when one of its yields matches; the siblings that don’t are rendered subdued, so the row you searched for is the one that stands out.',
        ],
      },
    ],
  },
  {
    version: '0.4.7',
    date: '2026-08-17',
    title: 'The Magic Numbers',
    sections: [
      {
        heading: 'q500 and q0 become catalog facts',
        items: [
          'Two quality values have always lived outside the tier ladders: q500 — what materials come back at when you dismantle shop or loot items — and q0, the quality of everything shops, hauls, and missions hand you. Until now the pickers rejected q500 outright; recording dismantle output meant fighting the validation. Both are now synced game data: the catalog knows exactly which materials can come back from a dismantle (the wiki’s per-blueprint returns, already net of CIG’s no-recovery blacklist) and every tradeable commodity carries its q0.',
          'The quality pickers in bulk-add and trade buys offer q500 for dismantle-capable materials and validate it like any tier constant. Crafting sliders and wishlist allocation gain a 500 stop where it applies — dismantle stock is plannable now.',
          'A field session at the fabricator sharpened the rule before it shipped: dismantling a CRAFTED item returns the exact input qualities at about half quantity — q500 is strictly the shop/loot story. The wording everywhere says so.',
          'Sadaryx dismantles to q500 in the ’verse but the wiki’s blueprint data doesn’t know it — so the same curated vocabulary that carries its tier ladder now marks it dismantle-capable too. Synced data always wins; the curation only fills the gap.',
          'Older game-data snapshots predate all this and behave exactly as before — the special tiers light up from the next synced version onward.',
        ],
      },
      {
        heading: 'Location pickers learn your routes',
        items: [
          'Every location picker on the site now opens its list on click — no typing required — with your last five picked locations leading, most recent first, then everything else. While typing, a matching recent stays pinned on top: if MIC-L5 is one of your haunts, "L5" puts it first instead of somewhere among four stations.',
          'Recents are user data (synced like every preference) and recorded from every pick, everywhere. Nothing is ever preselected — a wrong default you don’t notice gets saved, so the pick stays explicit and just gets fast.',
        ],
      },
      {
        heading: 'One door for everything you hold',
        items: [
          'Materials and Stash merged under a single Storage section — the kiosk’s own word — with Materials, Stash, Logistics, and Refinement log as its tabs. The nav breathes again, and there’s room for what’s coming (fleet, the untracked gatherables, per-type trading).',
          'Every old link forwards forever: /materials and its tabs, /stash, and even the ancient /inventory land where they should. Nothing about your data changed — only the doors moved.',
          'Under the hood each tab is its own route now, so opening the Refinement log no longer loads the whole Materials machinery (and vice versa).',
        ],
      },
      {
        heading: 'Housekeeping',
        items: [
          'The raw-data Catalog browser is gone — it never grew past a dev curiosity, and every fact it showed lives better in Crafting, Materials, and the element cards. The synced game-data catalog underneath is untouched.',
          'The header’s game-data version is a stamp now, not a dropdown — "PU ‹build›". A dropdown promised choices that were never there: Bosun follows the most recent PU only. Click it for the one-line explanation.',
        ],
      },
    ],
  },
  {
    version: '0.4.6',
    date: '2026-08-15',
    title: 'Why Bosun?',
    sections: [
      {
        items: [
          'The home page now answers the question every visitor silently asks: why this, next to the community’s excellent specialized tools? We don’t compete with them — in their areas of expertise, they’re better. Bosun covers the generalist’s daily loop of hauling, refining, crafting, stashing, and trading instead, keeping the books so you can fly.',
          'The page also introduces itself to search engines properly now (a meta description — overdue hygiene).',
        ],
      },
    ],
  },
  {
    version: '0.4.5',
    date: '2026-08-15',
    title: 'Under the Hood',
    sections: [
      {
        items: [
          'The Capture page now explains how capture actually works: one hotkey, everything local — screenshot, anchor matching to recognize the screen, on-device RapidOCR to read it, then a reality check against the game’s actual vocabulary before anything reaches the confirm dialog. Plus an honest note on Tesseract as an optional second opinion for stubborn digits (may or may not help; never nagged about).',
          'Both OCR engines join the credits on the Thanks page — attribution lives where it always has.',
          'Bosun has Terms of Service now, in the same register as the privacy page: free hobby project, your data is yours, fair use, no warranty, and a promise of notice if the lights ever go out. Linked in the footer.',
          'Release announcements in the Discord lost their confusing footer timestamp (“Today at 03:00” was midnight UTC dressed up in your timezone) — the post’s own clock is the only one now.',
        ],
      },
    ],
  },
  {
    version: '0.4.4',
    date: '2026-08-14',
    title: 'Now Boarding',
    sections: [
      {
        items: [
          'Bosun Capture is downloadable: the Capture page now carries a Windows download instead of a “coming soon” badge. Early build, unsigned (SmartScreen will grumble — every release publishes its SHA-256 so you can verify), and it announces new versions in the Discord automatically.',
        ],
      },
    ],
  },
  {
    version: '0.4.3',
    date: '2026-08-13',
    title: 'Roll With the Patches',
    sections: [
      {
        heading: 'The patch roll — game reality, mirrored',
        items: [
          'A minor SC version wipes consumables and ores and piles every survivor into the home location you pick at first login. Bosun now rolls with it: one wizard (Settings, or the patch-day banner) deletes the non-survivors, consolidates the rest at your home location, and optionally reopens wishlist craft progress — all in one transaction, every change in the audit log.',
          'The defaults follow game reality — materials lost, gems and items survive per LTP — but every group is a checkbox, because the game’s edges are buggy and Bosun records what actually happened. Gems keep their recorded qualities with a reminder to spot-check: re-rolls happen.',
          'Bosun learns a patch went live from an hourly poll of the public UEX version feed — server-side, so your browser still talks to nothing but our own backend. The rollout history is kept: every LIVE version and when it landed.',
          'Your profile’s patch is assigned, not chosen: new profiles adopt the current LIVE version automatically, and only the roll moves it — the site-wide warning stays up until you’ve rolled (it doubles as “yes, I logged in and picked my home location”). On patch day new records stamp “4.10” immediately instead of waiting days for the synced snapshot to catch up.',
        ],
      },
      {
        heading: 'Patch awareness everywhere',
        items: [
          'The trade log splits at patch boundaries: a separator carries each patch’s subtotal, right in the flow — patch economies are incomparable and now they don’t visually blend. A location filter joins the filter bar.',
          'Stash rows wear their provenance: stock recorded under an earlier patch gets a “from 4.9” badge, and a patch filter answers “what here predates the wipe”.',
          'The configurator’s craft dialog takes an optional patch override — for items crafted before Bosun knew about the new version.',
        ],
      },
      {
        heading: 'Housekeeping',
        items: [
          'Bosun has a support Discord now — announcements, a bug/feature-request forum, and a place to just talk shop. The invite lives in the footer; release notes post there automatically from here on.',
          'Long-lived tabs no longer white-page after a deploy: a failed chunk load reloads once automatically, and a tab that outlives its deployment gets a “Bosun has been updated — Reload” banner instead of surprise 404s.',
          'Cache headers are now explicit end to end: hashed assets immutable for a year, the app shell always revalidated.',
        ],
      },
    ],
  },
  {
    version: '0.4.2',
    date: '2026-08-12',
    title: 'Blend Like the Fab',
    sections: [
      {
        heading: 'Crafting — the fabricator’s real math',
        items: [
          'A field session at the kiosk rewrote the craft model: the fabricator fills every slot best-first across the whole batch and averages — all products of a batch come out identical, and leftover crumbs top the blend up instead of staying behind. The wishlist dialog now reproduces the kiosk’s Avg. Q to the digit.',
          'The blend depends on the batch size, so the dialog replans as you change the count instead of slicing a fixed plan — ×1 rides the crumb high, ×3 spreads it thin.',
          'Craftable counts rise where the old “crumbs stay behind” rule undercounted: piles too small to cut a whole unit at one quality now blend one.',
          'Batches cap at ×6 — the fab runs 2 work orders and queues 4 more; the dialog says so when the cap is what binds.',
        ],
      },
      {
        heading: 'Looks',
        items: [
          'Nightshade is the default theme — petrol walls, sand accents. An explicit theme choice, local or synced, is honored exactly as before; fresh eyes just land in the branded look.',
        ],
      },
    ],
  },
  {
    version: '0.4.1',
    date: '2026-08-10',
    title: 'Craft Where You Stand',
    sections: [
      {
        heading: 'Crafting — the game’s rule, end to end',
        items: [
          'Crafting is location-specific: the fabricator sees only materials deposited at the crafting location — mats elsewhere count as non-existent. This also ends nondeterministic cross-hangar deductions when the same material and quality sits in several places.',
          'The configurator’s dialog plans per “Craft at” location (cross-location numbers remain as the unpicked preview); the wishlist’s dialog reallocates against the chosen location’s own stock and reports what’s craftable there.',
          'The database enforces it: a deduction whose holding isn’t at the crafting location rolls the whole craft back.',
          'The card’s ⚒ button opens freely — craftability is judged where it belongs, at the location pick, not by a pre-scan that went dark whenever stock was scattered.',
        ],
      },
    ],
  },
  {
    version: '0.4.0',
    date: '2026-08-10',
    title: 'Full Circle',
    sections: [
      {
        heading: 'Stash — the loop closes',
        items: [
          'New section: the Stash, home of your crafted and looted gear. One row per item × quality with the Crafting library’s filters, per-slot ingredient properties valued at the quality actually crafted in, counts, and a per-location dialog.',
          '“Add loot” registers finds and trades: pick items, count pieces — quality is stamped q500, the unknown-provenance default.',
          'A Stash card joins the home page, and the Materials blurb stops claiming everything you hold.',
        ],
      },
      {
        heading: 'Crafting — the ⚒ button',
        items: [
          'The configurator crafts for real: a dialog confirms the configured qualities, shows per-ingredient availability at those exact tiers, asks where the product lands, and deducts consumed holdings — with a switch off for items acquired before Bosun tracked them.',
          'Every craft is ONE database transaction: deduct, merge into the stash, record the slot mix. A holding that no longer covers its take rolls the whole craft back — no negatives, no partial crafts.',
          'The wishlist crafts in batches at pinned qualities, best first — crumbs that would force a blend cap the count below the wish. But blends are the fallback: a slot with no exact-tier unit offers the fabricator’s average of its reserve instead.',
          'Crafting fulfils the wish: entries track progress (⚒ 2/6), the remainder stops overbooking materials, and fully-crafted wishes close into a Crafted log — +1 reopens them.',
          'A ⚠ after the name warns when the wish outruns the unlocks — blueprint not owned.',
        ],
      },
      {
        heading: 'Materials & Trade — reservations everywhere',
        items: [
          'Both tier tables show what the wishlist has spoken for: a red-lock second line per claimed cell and total — or flip “free stock only” to see inventory minus reservations.',
          'The trade market splits into Minerals and Harvestables (the Materials layout, mirrored) and gains a quality window (q≥/q≤); the evaluation total follows the view.',
          'The WTS… button composes a Discord sell post from the visible stock — best quality first, optional bold markdown, copy-ready. Reserved and unspecified-quality stock never advertise.',
        ],
      },
      {
        heading: 'Honesty patrol',
        items: [
          'The header product ladder dropped its lead chevron — it priced missing materials at the range minimum, which is a projection, not a craft. Rungs now light up from real stock only.',
          'A range minimum that isn’t a tier stop no longer fabricates a rung (the Helix’s blueprint demanded q481 Sadaryx — no such thing exists).',
        ],
      },
    ],
  },
  {
    version: '0.3.10',
    date: '2026-08-08',
    title: 'The Extra Mile',
    sections: [
      {
        heading: 'Wishlist — the blend grows up',
        items: [
          'The range is a goal, not a filter: the fabricator goes the extra mile and dredges ANY quality-specified stock to fill a ranged slot, best-first — 50× q1000 plus 8× q561 still averages a proud Σq939 instead of leaving the slot short.',
          'Stop percents now decompose the mix: each stop shows its own bracket’s contribution to the blend, so 20 units riding at q1000 no longer inflate the q965 stop’s number.',
          'Stops the blend has already surpassed go green — you progressed past that quality — but keep their percent in amber, the honest “this rung itself isn’t whole” color.',
          'Covered stops are binary ✓/✗ again, and the ✗ tells the truth about the reserve: “none of the reserve sits exactly at q907” — the stock may exist, but best-first spent it elsewhere.',
          'Σ only appears when something was actually averaged: a pure single-quality pile off the preset’s ladder renders as plain q1000, not a fake blend.',
          'Float crumbs (0.58 + 0.1 SCU) can no longer fake an amber chevron into claiming 100%.',
        ],
      },
      {
        heading: 'Cosmetics',
        items: [
          'Wishlist card names are links, but they now wear the theme — no more browser visited-purple.',
        ],
      },
    ],
  },
  {
    version: '0.3.9',
    date: '2026-08-06',
    title: 'The Fabricator’s Mix',
    sections: [
      {
        heading: 'Wishlist — the ladder learns to blend',
        items: [
          'The Σ chevron: the fabricator averages mixed-quality input (field-verified — 20× q1000 + 38× q965 crafted a q977 slot), and the ladder now shows that calculated blend as a rung of its own. Green with a ✓ when your pile fully covers the requirement, amber with a percent while it’s short; the tooltip spells out the exact mix.',
          'Checkmarks turned honest: a ✓ now demands stock exactly AT the stop. A stop covered only by higher-quality stock jumping down keeps its green but wears a subdued ✗ — you never held that tier.',
          'Priority sliders are per-slot: an item consuming the same material in two slots (the FR-76 feeds Stileron to both Integrity and Max. Shield Strength) can now rank them apart instead of moving as one.',
          'Gem holdings finally reach the allocation engine — five q959 Hadanite no longer sit invisible next to a sniper that wants exactly one.',
        ],
      },
      {
        heading: 'Crafting',
        items: [
          'Sadaryx and Carinite grew their quality ladders: the curated tier vocabulary now reaches the configurator’s snap stops and the wishlist alike. Carinite’s T1–T6 come from live market observation; its T0 is absent because no sub-500 Carinite exists — the ladder honestly starts where the material does.',
          'Quality sliders floor at the material’s lowest tier — no more dragging through qualities that don’t exist — and switching Free back to Snap pulls stray values onto the nearest stop.',
        ],
      },
    ],
  },
  {
    version: '0.3.8',
    date: '2026-08-04',
    title: 'The Chevron Ladder',
    sections: [
      {
        heading: 'Wishlist — ranged plans grew a language',
        items: [
          'Ranged materials render as a chevron ladder: one step per quality stop, lowest first — green when your stock covers it, amber with a bold percent while in progress, grey untouched.',
          'Every step names its price: hover opens a mini market table (your exact missing amount, then 0.1 / 0.5 / 1 SCU) — because nobody sells you 0.02 SCU.',
          'Slots name their affected property ("Iron / Impact Force") and every step shows the property value at that stop ("q907 → +9.4%").',
          'Ranged headers lead with the quality you can craft RIGHT NOW (missing mats counted at their range minimum), then a product-quality ladder of the possible climbs — each gated by your scarcest material.',
          'The tier is supreme: per-material priority offsets reorder claims only WITHIN an importance tier, never across — a nice-to-have can no longer out-claim a must-have.',
          'Priority offsets became −5…+5 sliders that commit on release, replacing the type-anything number boxes.',
          'Footer widgets got a frame, a title, and a close button — groundwork for more expanding panels.',
        ],
      },
      {
        heading: 'Materials',
        items: [
          'New Refinement tab: every captured refinery order, newest first, paginated, with date-range and material filters.',
        ],
      },
      {
        heading: 'Honesty patrol',
        items: [
          'Commodity-terminal buy prices apply to q500 alone — the only quality a terminal actually sells. Every other bracket is player-market or honestly unpriced.',
          'Both Wishlist and Trade now lead with it plainly: the UEX integration is young — read every aUEC figure as a rumour, not a quote.',
          'The wishlist paints once: a "calculating …" gate holds the page until all inputs are in, instead of rendering in waves.',
        ],
      },
    ],
  },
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
