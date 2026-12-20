import styles from './TermsPage.module.scss';

/**
 * Public page (outside the auth gate) — required by Discord's app
 * verification (alongside /privacy) and written in the same honest
 * register: a free hobby project's terms, not a law firm's.
 */
export function TermsPage() {
  return (
    <article className={styles.page}>
      <h1>Terms of Service</h1>
      <p className={styles.updated}>Last updated: 2026-12-20</p>

      <p>
        Bosun is a free, non-commercial hobby project for Star Citizen
        players — no ads, no paid tiers, nothing to buy. Using it means
        agreeing to the few terms below; they exist to keep the service
        healthy for everyone.
      </p>

      <h2>Your account</h2>
      <p>
        You sign in with a Discord or Google account and you must be old
        enough to hold one under their terms. Your data stays yours: you
        can download everything under your account as a file, and
        delete the account and everything under it, at any time via
        Settings → Account. A deleted account is gone from the service
        at once and from the backups after 45 days. What we store and
        why is covered by the <a href="/privacy">privacy page</a>.
      </p>

      <h2>Fair use</h2>
      <p>
        Don&rsquo;t abuse the service: no flooding or scraping the
        backend, no attempts to reach other users&rsquo; data, no using
        Bosun to harass anyone. Accounts doing so may be removed —
        that&rsquo;s the entire moderation policy of a one-person
        project.
      </p>

      <h2>Shared content</h2>
      <p>
        Some features publish things you write to anyone holding the
        link — a share&rsquo;s name, a note to visitors, a loadout&rsquo;s
        title. That text is yours and so is the responsibility for it:
        nothing offensive, deceptive, or unrelated to trading virtual
        ore with fellow citizens. Links carrying such content get
        removed without notice, repeat offenders lose the account.
        Seen something that shouldn&rsquo;t be there? Report it in the{' '}
        <a
          href="https://discord.gg/T8fceZxsze"
          target="_blank"
          rel="noreferrer"
        >
          Discord
        </a>
        .
      </p>

      <h2>No warranty</h2>
      <p>
        Bosun is open-source software provided <em>as is</em>, with no
        warranty of any kind. Within that, we do our best to keep your
        data intact: the database is backed up every day, the backups
        are kept for 45 days, and the service can be restored from
        them if something goes wrong. You can also download your own
        data as a file from Settings at any time.
      </p>
      <p>
        Bosun tracks a game whose patches could wipe the very things
        it tracks. When the game takes something away, Bosun&rsquo;s
        record of it cannot bring it back.
      </p>

      <h2>Availability</h2>
      <p>
        As a hobby project, Bosun may change or shut down at any time.
        If that day ever comes, it will be announced in the{' '}
        <a
          href="https://discord.gg/T8fceZxsze"
          target="_blank"
          rel="noreferrer"
        >
          Discord
        </a>{' '}
        and on the site itself, at least 30 days ahead, and until then
        you can take what&rsquo;s yours with you as a file.
      </p>
      <p>
        Bosun is built to run with little upkeep, for a number of
        players we could reasonably foresee. If use grows well past
        that, parts of the service may be slowed, limited or paused
        for a time. A limit is never a paid tier, and your own data,
        its download and deleting your account stay available
        throughout.
      </p>

      <h2>Third parties</h2>
      <p>
        Game data comes from community sources credited on the{' '}
        <a href="/thanks">thanks page</a>. Bosun is an unofficial fan
        project, not affiliated with Cloud Imperium Games. Star
        Citizen®, Squadron 42® and Cloud Imperium® are registered
        trademarks of Cloud Imperium Rights LLC.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these terms? Ask in the{' '}
        <a
          href="https://discord.gg/T8fceZxsze"
          target="_blank"
          rel="noreferrer"
        >
          support Discord
        </a>
        .
      </p>
    </article>
  );
}
