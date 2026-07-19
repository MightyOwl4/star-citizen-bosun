/**
 * In-place sign-in interstitial for gated routes (feature 006): the
 * URL is preserved — after OAuth the user returns to exactly this
 * page. Declares noindex while mounted: a static SPA cannot serve a
 * real 401, so this is the honest signal to crawlers that gated
 * pages are not content.
 */
import { useEffect } from 'react';
import { Logo } from '@/components/Logo/Logo';
import { ProviderButtons } from '@/components/ProviderButton/ProviderButton';
import styles from './SignInGate.module.scss';

export function SignInGate() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  return (
    <div className={styles.gate}>
      <Logo size={72} className={styles.mark} />
      <h2 className={styles.title}>Authorization required</h2>
      <p className={styles.blurb}>
        This deck is for signed-in crew. Sign in and you&rsquo;ll continue
        straight to <code className={styles.path}>{window.location.pathname}</code>.
      </p>
      <div className={styles.buttons}>
        <ProviderButtons />
      </div>
    </div>
  );
}
