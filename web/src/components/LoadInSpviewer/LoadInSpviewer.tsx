/**
 * "Load in SPViewer" (074): hands the ship on this page to the Bosun
 * extension, which opens it in SPViewer with every component and
 * craft level in place. The button is always shown; without the
 * extension, with the integration off, or with an extension too old
 * for this site, it says what is needed instead.
 */
import { useEffect, useState } from 'react';
import {
  EXTENSION_DOCS_URL,
  SPVIEWER_PROTOCOL,
  extensionZipUrl,
  integrationState,
  sendHandover,
  useExtensionMark,
} from '@/lib/extension';
import { HELD_BACK_TEXT, type HandoverOutput } from '@/lib/handover';
import styles from './LoadInSpviewer.module.scss';

type Popup =
  | { kind: 'none' }
  | { kind: 'off' }
  | { kind: 'too-old' }
  | { kind: 'held-back' }
  | { kind: 'no-hull' }
  | { kind: 'failed'; text: string };

const REFUSED: Record<string, string> = {
  off: 'The SPViewer integration is off in the Bosun extension.',
  'too-old': 'This Bosun extension is older than this site needs. Load the newer one.',
  malformed: 'The extension did not accept this loadout. Load the newer extension; if it still fails, tell us on Discord.',
};

export function LoadInSpviewer({ build, className }: { build: () => HandoverOutput; className?: string }) {
  const mark = useExtensionMark();
  const [popup, setPopup] = useState<Popup | null>(null);
  const [sent, setSent] = useState(false);
  const zip = extensionZipUrl(__APP_VERSION__, import.meta.env.DEV);

  useEffect(() => {
    if (!popup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopup(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [popup]);

  const send = async (): Promise<void> => {
    const { handover } = build();
    if (!handover) return setPopup({ kind: 'no-hull' });
    const result = await sendHandover('spviewer', SPVIEWER_PROTOCOL, handover);
    if (result.answer === 'accepted') {
      setPopup(null);
      setSent(true);
      window.setTimeout(() => setSent(false), 4000);
    } else if (result.answer === 'refused') {
      setPopup({ kind: 'failed', text: REFUSED[result.reason] ?? 'The extension refused this loadout.' });
    } else {
      setPopup({
        kind: 'failed',
        text: 'The extension did not answer. Reload this page and try again; if it was just updated, that is all it needs.',
      });
    }
  };

  const onClick = (): void => {
    const state = integrationState(mark, 'spviewer', SPVIEWER_PROTOCOL);
    if (state !== 'on') return setPopup({ kind: state });
    const { handover, heldBack } = build();
    if (!handover) return setPopup({ kind: 'no-hull' });
    if (heldBack.length > 0) return setPopup({ kind: 'held-back' });
    void send();
  };

  const heldBack = popup?.kind === 'held-back' ? build().heldBack : [];

  return (
    <>
      <button
        className={className}
        title="Open this ship in SPViewer with its components and craft levels — needs the Bosun extension"
        onClick={onClick}
      >
        {sent ? 'Opening SPViewer…' : 'Load in SPViewer'}
      </button>
      {popup && (
        <div className={styles.overlay} onClick={() => setPopup(null)}>
          <div className={styles.dialog} role="dialog" aria-modal="true" aria-label="Load in SPViewer" onClick={(e) => e.stopPropagation()}>
            <strong className={styles.title}>Load in SPViewer</strong>
            {popup.kind === 'none' && (
              <>
                <p className={styles.text}>
                  This needs the <b>Bosun extension</b>: a small, optional browser extension that opens this ship in
                  SPViewer with every component and craft level in place.
                </p>
                <p className={styles.text}>
                  It is loaded from a folder, not from a store: unzip it, open your browser’s extensions page, turn on
                  developer mode, load the folder. It sends nothing to anyone.
                </p>
                <p className={styles.links}>
                  <a href={zip} target="_blank" rel="noreferrer">Download the extension</a>
                  <a href={EXTENSION_DOCS_URL} target="_blank" rel="noreferrer">How to install it</a>
                </p>
              </>
            )}
            {popup.kind === 'off' && (
              <>
                <p className={styles.text}>
                  The Bosun extension is installed, and its <b>SPViewer</b> integration is off.
                </p>
                <p className={styles.text}>
                  Click the extension’s icon in your browser’s toolbar and turn <b>Load in SPViewer</b> on. Your
                  browser will ask about spviewer.eu once.
                </p>
                <p className={styles.links}>
                  <a href={EXTENSION_DOCS_URL} target="_blank" rel="noreferrer">What the integration does</a>
                </p>
              </>
            )}
            {popup.kind === 'too-old' && (
              <>
                <p className={styles.text}>
                  Your Bosun extension{mark ? ` (${mark.version})` : ''} is older than this site needs. It does not
                  update itself: download the newer one and load it over the old folder.
                </p>
                <p className={styles.links}>
                  <a href={zip} target="_blank" rel="noreferrer">Download the newer extension</a>
                  <a href={EXTENSION_DOCS_URL} target="_blank" rel="noreferrer">How to update it</a>
                </p>
              </>
            )}
            {popup.kind === 'no-hull' && (
              <p className={styles.text}>
                Bosun has no class name for this hull in the current game data, so it cannot name the ship to
                SPViewer.
              </p>
            )}
            {popup.kind === 'held-back' && (
              <>
                <p className={styles.text}>
                  These parts are left at the ship’s stock part in SPViewer; everything else goes over:
                </p>
                <ul className={styles.lines}>
                  {heldBack.map((h, i) => (
                    <li key={i}>
                      <b>{h.part}</b> on {h.port} {HELD_BACK_TEXT[h.reason]}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {popup.kind === 'failed' && <p className={styles.text}>{popup.text}</p>}
            <div className={styles.buttons}>
              {popup.kind === 'held-back' && (
                <button className={styles.primary} onClick={() => void send()}>
                  Continue
                </button>
              )}
              <button className={styles.close} onClick={() => setPopup(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
