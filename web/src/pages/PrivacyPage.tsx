import styles from './PrivacyPage.module.scss';

/**
 * Public page (outside the auth gate) — required by Google's OAuth
 * brand verification and honest to a fault: this is a hobby project
 * with no monetization and no tracking.
 */
export function PrivacyPage() {
  return (
    <article className={styles.page}>
      <h1>Privacy</h1>
      <p className={styles.updated}>Last updated: 2026-08-14</p>

      <p>
        Bosun is a free, non-commercial hobby project for Star Citizen
        players. There are no ads, no analytics, no tracking pixels, and
        no selling or sharing of your data — ever. This page lists the
        little we do store and why.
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
          orders, craft presets, and similar game data you enter or
          capture. It&rsquo;s visible only to your account.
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

      <h2>Who else is involved</h2>
      <p>
        Sign-in is handled by Discord or Google under their own privacy
        policies; we only receive the basics listed above. Data lives on
        Supabase&rsquo;s infrastructure. Game data (items, materials,
        locations) comes from public community sources and contains
        nothing about you.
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
        your account, so the next capture there knows where it is.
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

      <h2>Deleting your data</h2>
      <p>
        Delete your account yourself any time under Settings →
        Account — it removes the account and everything under it,
        immediately and permanently.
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
