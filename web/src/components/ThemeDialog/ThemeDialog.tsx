/**
 * The theme dialog: the four official themes as previews, each drawn
 * in its own colours; a click wears it at once. Plain on purpose — it
 * is the room the theme builder will move into (custom themes are an
 * old plan), opened from "Theme" in the account menu.
 *
 * Rendered into <body>: the menu lives in the sticky bar, whose
 * stacking context would keep a dialog under the docked widgets.
 */
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from '@/hooks/useTheme';
import { THEMES } from '@/lib/theme';
import styles from './ThemeDialog.module.scss';

export function ThemeDialog({ onClose }: { onClose: () => void }) {
  const { theme, setTheme } = useTheme();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className={styles.overlay} onMouseDown={onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Theme"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <strong className={styles.title}>Theme</strong>
        <div className={styles.grid} role="radiogroup" aria-label="Color theme">
          {THEMES.map((t) => (
            <button
              key={t.id}
              // the preview wears its own theme, whatever the page wears
              data-theme={t.id}
              role="radio"
              aria-checked={t.id === theme}
              className={t.id === theme ? styles.cardOn : styles.card}
              onClick={() => setTheme(t.id)}
            >
              <span className={styles.name}>{t.label}</span>
              <span className={styles.sample}>
                <span className={styles.panel}>
                  <span className={styles.accent}>Quantanium</span> 12.5 SCU
                </span>
              </span>
              <span className={styles.swatches} aria-hidden>
                <i className={styles.swAccent} />
                <i className={styles.swText} />
                <i className={styles.swSuccess} />
                <i className={styles.swDanger} />
              </span>
            </button>
          ))}
        </div>
        <footer className={styles.foot}>
          <button className={styles.close} onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
