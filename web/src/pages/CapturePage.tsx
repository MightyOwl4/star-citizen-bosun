import { ReticleIcon } from '@/components/Icons/Icons';
import styles from './CapturePage.module.scss';

/**
 * Public teaser for the desktop companion (feature 005's capture
 * pipeline) — unabashed propaganda until public builds ship.
 */
export function CapturePage() {
  return (
    <article className={styles.page}>
      <div className={styles.hero}>
        <ReticleIcon size={64} className={styles.heroIcon} />
        <h1>Bosun Capture</h1>
        <span className={styles.soon}>coming soon</span>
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

      <h2>When?</h2>
      <p>
        It exists and it works — it&rsquo;s ferrying real work orders
        from Ruin Station every day. Public builds come once it survives
        more resolutions, more terminals, and more of the &rsquo;verse&rsquo;s
        creative lighting. Watch this page.
      </p>
    </article>
  );
}
