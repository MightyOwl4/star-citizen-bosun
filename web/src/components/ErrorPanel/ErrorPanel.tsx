/**
 * What replaces a white page when rendering throws (028): plain
 * words, a reload, and the report id so a Discord message can quote
 * it. Rendered by the root error boundary in Providers.
 */
import styles from './ErrorPanel.module.scss';

export function ErrorPanel({ eventId }: { eventId: string | null }) {
  return (
    <div className={styles.panel} role="alert">
      <h1 className={styles.title}>Something broke</h1>
      <p className={styles.text}>
        The page hit an error it could not recover from. Your data is
        safe on the server — reloading usually clears it.
      </p>
      {eventId && (
        <p className={styles.text}>
          If it keeps happening, mention this id on the Discord:{' '}
          <code className={styles.id}>{eventId}</code>
        </p>
      )}
      <button className={styles.button} onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>
  );
}
