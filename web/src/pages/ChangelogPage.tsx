import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { CHANGELOG } from '@/changelog';
import styles from './ChangelogPage.module.scss';

/**
 * Public page (outside the auth gate) — the release history, baked
 * into the build. The footer version links here with a #v-anchor so
 * "what am I running" lands on its own entry.
 */
export function ChangelogPage() {
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <article className={styles.page}>
      <h1>Changelog</h1>
      <p>
        What changed, release by release. The version in the footer is
        the one you&rsquo;re sailing.
      </p>
      {CHANGELOG.map((e) => {
        const anchor = `v${e.version}`;
        return (
          <section key={e.version} id={anchor} className={styles.entry}>
            <h2 className={styles.entryHead}>
              <Link to={`#${anchor}`} className={styles.versionLink}>
                {e.version}
              </Link>
              {e.title && <span className={styles.entryTitle}>{e.title}</span>}
              <time className={styles.entryDate} dateTime={e.date}>
                {e.date}
              </time>
            </h2>
            {e.sections.map((s, i) => (
              <div key={i}>
                {s.heading && <h3 className={styles.sectionHead}>{s.heading}</h3>}
                <ul>
                  {s.items.map((item, j) => (
                    <li key={j}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        );
      })}
    </article>
  );
}
