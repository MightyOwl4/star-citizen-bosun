import { ReticleIcon } from '@/components/Icons/Icons';
import styles from './CapturePage.module.scss';

/**
 * Public page for the desktop companion (feature 005's capture
 * pipeline) — pitch on top, download at the bottom.
 */
export function CapturePage() {
  return (
    <article className={styles.page}>
      <div className={styles.hero}>
        <ReticleIcon size={64} className={styles.heroIcon} />
        <h1>Bosun Capture</h1>
        <span className={styles.live}>early build</span>
      </div>

      <p className={styles.pitch}>
        You&rsquo;re standing at the refinery terminal. Eleven yield rows,
        five materials, quality values you&rsquo;ll never remember by the
        time you dock. The old way: squint, alt-tab, type, typo, sigh.
        The Bosun way: <strong>press one hotkey.</strong>
      </p>

      <h2>What it does</h2>
      <ul>
        <li>
          <strong>Hotkey → ledger.</strong> Capture your refinery work
          orders off the screen; on-device OCR reads every material,
          quality, and yield — validated against the game&rsquo;s actual
          tier constants, so a misread 33O can&rsquo;t sneak past as
          quality 330&hellip; wait, bad example. It knows. It always
          knows.
        </li>
        <li>
          <strong>Confirm, don&rsquo;t retype.</strong> A review dialog
          shows exactly what was read, flags anything uncertain, and
          pushes to your account in one click. Recaptures merge —
          scroll the terminal, snap again, nothing doubles.
        </li>
        <li>
          <strong>Lives in your tray.</strong> Sign in once with the
          same Discord/Google account; ETAs land on the web app with a
          live countdown, ready for transfer or a transit the moment
          the refinery finishes.
        </li>
      </ul>

      <h2>What it will never do</h2>
      <p>
        No memory reading, no injection, no hooks, no input automation —
        nothing that touches the game process. Capture is a passive
        screenshot of what&rsquo;s already on your screen, processed
        locally on your CPU. Built to be boringly, demonstrably
        EULA-friendly.
      </p>

      <h2>Get it</h2>
      <p>
        <a
          className={styles.download}
          href="https://github.com/MightyOwl4/bosun-releases/releases/latest"
          target="_blank"
          rel="noreferrer"
        >
          Download for Windows
        </a>
      </p>
      <p>
        Early build, and unsigned — Windows SmartScreen will raise an
        eyebrow the first time (&ldquo;More info&rdquo; →
        &ldquo;Run anyway&rdquo;). Every release publishes its SHA-256
        so you can verify exactly what you got. It&rsquo;s been ferrying
        real work orders from Ruin Station every day, but expect rough
        edges under the &rsquo;verse&rsquo;s creative lighting — bring
        them to the{' '}
        <a
          href="https://discord.gg/T8fceZxsze"
          target="_blank"
          rel="noreferrer"
        >
          support Discord
        </a>{' '}
        or the{' '}
        <a
          href="https://github.com/MightyOwl4/bosun-releases/issues"
          target="_blank"
          rel="noreferrer"
        >
          issue tracker
        </a>
        .
      </p>
    </article>
  );
}
