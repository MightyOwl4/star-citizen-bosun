import styles from './PrivacyPage.module.scss';

/**
 * Public page (outside the auth gate) — required by Google's OAuth
 * brand verification and honest to a fault: this is a hobby project
 * with no monetization and no tracking.
 */
const COMMITMENT = 'https://github.com/MightyOwl4/star-citizen-bosun/blob/main/COMMITMENT.md';

export function PrivacyPage() {
  return (
    <article className={styles.page}>
      <h1>Privacy</h1>
      <p className={styles.updated}>Last updated: 2026-12-20</p>

      <p>
        Bosun is a free, non-commercial hobby project for Star Citizen
        players. There are no ads, no analytics, no tracking pixels, and
        no selling or sharing of your data — ever. This page lists what
        is stored, where, and who can see it. The promises behind it
        are written down in{' '}
        <a href={COMMITMENT} target="_blank" rel="noreferrer">
          Bosun&rsquo;s commitment
        </a>
        ; where this page and that file ever disagree, the file holds.
      </p>

      <h2>What we store</h2>
      <ul>
        <li>
          <strong>Your account</strong> — when you sign in with Discord or
          Google, our database (hosted on Supabase) keeps your e-mail
          address, provider account id, and display name. That&rsquo;s
          what makes your data yours and nobody else&rsquo;s.
        </li>
        <li>
          <strong>Your handle</strong> — the one name other players see:
          on the share links you make and in an organisation you join.
          You choose it and can change it in Settings. A Discord sign-in
          starts with your Discord name; a Google sign-in is asked, so
          the name on your Google account is shown to nobody unless you
          pick it yourself. We
          suggest your in-game name or a nickname rather than your real
          name. Until you have chosen, your share pages name no owner.
        </li>
        <li>
          <strong>What you put in</strong> — material holdings, refinery
          orders, craft presets, ships, trades and similar game data you
          enter or capture. It&rsquo;s visible only to your account,
          until you switch on one of the ways to show some of it (next
          section).
        </li>
        <li>
          <strong>Error reports</strong> — when something breaks, Sentry
          receives the error: the stack trace, the app release, your
          browser and OS names, the page path (never its query string),
          and the ids needed to find the offending row. No account id,
          handle or email, no session replay, no performance tracing.
          Sentry sees your IP address in transit. Used solely for fixing
          bugs.
        </li>
        <li>
          <strong>Browser storage</strong> — your session token and UI
          preferences (like the theme) live in your own browser&rsquo;s
          local storage. No third-party cookies.
        </li>
      </ul>

      <h2>What you can show to others</h2>
      <p>
        Nothing of yours is shown to anyone until you switch one of
        these on, and each can be switched off again:
      </p>
      <ul>
        <li>
          <strong>A lens</strong> is a filter you define over your own
          stock. By itself it shows nothing to anyone.
        </li>
        <li>
          <strong>A share link</strong> (a lens or a ship) is a page
          anyone with the address can open, signed in or not. It shows
          what the lens lets through or the ship&rsquo;s loadout, and
          your handle. A lens link also names your Discord contact when
          you signed in with Discord, unless you untick that when you
          make the link. Taking the link down ends it.
        </li>
        <li>
          <strong>An organisation</strong> you join sees your handle
          and, if you attach a lens, what that lens lets through, plus
          the pledges you make there.
        </li>
        <li>
          <strong>UEX</strong> — if you connect your UEX account, Bosun
          keeps your UEX secret key (encrypted) and your UEX username,
          and pushes the stock of the listings you tie to it. Your
          browser also asks UEX directly for your own listings.
          &ldquo;Forget&rdquo; on the UEX page removes the key.
        </li>
        <li>
          <strong>The UEX monitor</strong> — a watch you save (Trade →
          UEX monitor) and the listings it found are kept in your
          account: a listing&rsquo;s title, quality, price and place,
          for 48 hours, without the seller&rsquo;s name. Nobody else
          can read them, and they need no UEX account. How many watches
          you may keep is set by a tier: one number, worked out from
          how long your account has existed, whether it holds
          anything, and on how many days it changed or your desktop
          app wrote to it. The tab shows it with its reasons; it is
          used for nothing else.
        </li>
        <li>
          <strong>SCMDB</strong> — if you switch the link on, SCMDB
          sends your owned and favourite blueprint marks to your
          account through a personal address; nothing goes the other
          way.
        </li>
        <li>
          <strong>An AI chat</strong> you connect (below).
        </li>
      </ul>

      <h2>Who else is involved</h2>
      <ul>
        <li>
          <strong>Discord or Google</strong> handle sign-in under their
          own policies; Bosun receives only the basics listed above and
          never a password.
        </li>
        <li>
          <strong>Supabase</strong> holds the database and the sign-in
          records, in the EU (Stockholm).
        </li>
        <li>
          <strong>Vercel</strong> serves the site&rsquo;s pages and, like
          any web host, sees your IP address when you load them.
        </li>
        <li>
          <strong>Amazon Web Services</strong> keeps the daily backups
          (same region, taken by an automated job on GitHub) and runs a
          small server that refreshes game data and market prices and
          does the daily clean-up.
        </li>
        <li>
          <strong>Cloudflare</strong> runs the server an AI chat talks
          to, if you connect one.
        </li>
        <li>
          <strong>Sentry</strong> (United States) receives error
          reports, as described above.
        </li>
        <li>
          <strong>Picture hosts</strong> — item and ship pictures are
          loaded by your browser straight from three community sites
          (starcitizen.tools, star-citizen.wiki, cstone.space), also on
          a share page. They see your IP address and which picture was
          asked for, nothing about your account.
        </li>
      </ul>
      <p>
        Game data (items, materials, locations) comes from public
        community sources and contains nothing about you.
      </p>

      <h2>Other players and sellers</h2>
      <p>
        Bosun collects nothing about other players, except the names
        that appear in your own dealings: the player on the other side
        of a transfer, the owner of a ship you board, and names you
        type yourself into a trade. They stay in your own records until
        you delete them. For its price history Bosun also reads the
        public listings of the UEX marketplace once a day and keeps
        them as UEX shows them, the seller&rsquo;s UEX username
        included. No page of Bosun shows those names and no account can
        read them. For the UEX monitor Bosun reads UEX&rsquo;s newest
        public listings every minute and keeps them for 48 hours,
        this time without the seller&rsquo;s name.
      </p>

      <h2>What the operator can see</h2>
      <p>
        Bosun is run by one person, and whoever runs a service can
        reach its data. The operator&rsquo;s console shows counts and
        dates and the links shared in public; it does not show what you
        hold. An account&rsquo;s own data is opened only when that
        player asks for help, to act on something shared in public, or
        to repair a record an error report points at — never out of
        curiosity, never to play or trade with it. No account on the
        site has more rights than another. The full wording is in the{' '}
        <a href={COMMITMENT} target="_blank" rel="noreferrer">
          commitment
        </a>
        , with the one way around it: the code is open, and you can run
        Bosun yourself.
      </p>

      <h2>AI connections</h2>
      <p>
        Only if you make one under Settings → Connections: an AI chat you
        connect can then read your Bosun ledger — Materials, wishlist,
        presets, owned-blueprint marks, fleet, locker and history — through Bosun&rsquo;s MCP server, and
        what it reads goes to the AI provider you chose, under their
        terms. A connection is read-only, never includes your e-mail,
        sign-in identities or the names of players you traded with, and
        stops the moment you revoke it. Bosun keeps no record of what a
        chat asks; it stores a fingerprint of the connection&rsquo;s token
        and when it was last used.
      </p>

      <h2>The Bosun extension</h2>
      <p>
        Optional, and only if you install it: a small browser extension
        that hands a ship&rsquo;s loadout from Bosun to another site you
        turn on in it — so far SPViewer. On Bosun&rsquo;s own site it
        says that it is installed and takes the loadout when you press
        the button. On the other site it works only after you have
        switched that integration on and your browser has asked you
        about the site; there it saves one loadout in that site&rsquo;s
        storage in your browser. What goes over is the hull, its
        components, their craft levels, the ship&rsquo;s name and
        Bosun&rsquo;s id for the ship — nothing about you or your
        account. The extension sends nothing to anyone, Bosun included,
        and keeps one note per ship on your computer to find its own
        entry again.{' '}
        <a href="https://docs.sc-bosun.space/reference/extension/" target="_blank" rel="noreferrer">
          What it does, in full
        </a>
        .
      </p>

      <h2>Logbook (desktop app)</h2>
      <p>
        Only if you agree to it in the desktop app, which asks once
        before reading anything: the app then reads the game&rsquo;s own
        log file and local telemetry stream on your machine and sends a
        fixed list of events to your account — location changes, your
        aUEC balance when it changes, ships boarded and called, items
        and cargo moved, shop purchases and sales, commodity trades,
        ore sold at a refinery, aUEC you sent or received, when the game was
        started and closed, and when you entered and left the universe.
        When you confirm
        a screen capture at a place the game names by a code Bosun does
        not know yet, the app also keeps that pair (code and place) in
        your account, so the next capture there knows where it is. The
        operator reads those pairs, and nothing else of the logbook,
        to teach Bosun the code for everyone.
        Nothing about
        other players is sent, with two exceptions: the handle on the
        other side of an aUEC transfer, and the handle of the owner of a
        ship you board. The log and the telemetry stream themselves
        never leave your machine, and neither does what you type into a
        kiosk, your health, position or flight data. Only you can see
        your logbook — no lens, organisation, share link or AI
        connection includes it. A commodity trade it saw, or aUEC moving
        between you and another player, is offered back to you as a
        pending action, a trade form with what is known filled in;
        nothing reaches your trade log or your Materials until you save
        it. A trade you save from a transfer keeps the other
        player&rsquo;s in-game name in your own trade log, like a handle
        you type there yourself. Bosun keeps 90 days of history and
        deletes older events daily; you can delete all of it any time
        under Settings → Logbook, and turn it off in the desktop app.
      </p>
      <p>
        So that a day in your Logbook is your day, Bosun saves the name
        of your browser&rsquo;s time zone (for example
        &ldquo;Europe/Sofia&rdquo;) in your account when you sign in.
        It is shown under Settings → Account, is used only to decide
        which day a play session and its balance readings count for, and
        goes when you delete your account. The desktop app sends no time
        zone.
      </p>

      <h2>Taking your data with you</h2>
      <p>
        Settings → Account → &ldquo;Download my data&rdquo; gives you
        everything Bosun keeps under your account as one JSON file,
        made in your browser. It leaves out three keys (your UEX key,
        the fingerprint of an AI connection, the SCMDB link&rsquo;s
        token) and what belongs to an organisation as a whole.
      </p>

      <h2>Deleting your data</h2>
      <p>
        Delete your account yourself any time under Settings →
        Account. The account and everything under it are gone from the
        service at once: holdings, orders, presets, ships, trades, the
        logbook, lenses, share links, connections, and your place in
        any organisation. Backups are kept for 45 days and then
        destroyed. Every deletion is also written to a log, by account
        number only, which is copied out of the database every hour and
        kept apart from the backups; if a backup ever has to be
        restored, the deletions in that log are carried out again
        before the service comes back.
      </p>

      <h2>Contact</h2>
      <p>
        Bosun is run by a single player. Join the{' '}
        <a href="https://discord.gg/T8fceZxsze" target="_blank" rel="noreferrer">
          support Discord
        </a>{' '}
        or reach the operator there directly (
        <span className={styles.mono}>mightyowl4</span>).
      </p>
    </article>
  );
}
