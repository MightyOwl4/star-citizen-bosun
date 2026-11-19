/**
 * The UEX wordmark (045 v2), worn by the UEX lens wherever lenses are
 * picked: the lens whose lines feed the player's UEX listings. The
 * logo is UEX's own (docs/uex-logo-color-orange.svg), used with the
 * integration's blessing; credit lives on /thanks like every other.
 */
import styles from './UexMark.module.scss';

export function UexMark({ title = 'UEX integration enabled' }: { title?: string }) {
  return <img className={styles.mark} src="/integrations/uex-logo.svg" alt="UEX" title={title} />;
}
