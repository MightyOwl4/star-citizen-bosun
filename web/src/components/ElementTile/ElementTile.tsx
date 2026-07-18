import type { CSSProperties } from 'react';
import styles from './ElementTile.module.scss';

/**
 * Periodic-table element tile for a mineable's two-letter code
 * (shared/vocab/element-codes.json). Size, inner padding, and font
 * size are configurable; defaults match the tier-table usage.
 * With onClick it renders as a button (→ ElementCard popup).
 */
export function ElementTile({
  code,
  signature,
  size,
  pad,
  fontSize,
  onClick,
  title,
}: {
  code: string;
  /** base scan signature, shown small under the code (Strata layout) */
  signature?: number | null;
  /** overall tile box size (default 3em) */
  size?: string;
  /** inner padding between glyph and border (default 0) */
  pad?: string;
  /** code glyph size (default 0.86rem) */
  fontSize?: string;
  onClick?: () => void;
  title?: string;
}) {
  const style = {
    ...(size && { '--tile-size': size }),
    ...(pad && { '--tile-pad': pad }),
    ...(fontSize && { '--tile-font': fontSize }),
  } as CSSProperties;

  const content = (
    <>
      <span className={styles.code}>{code}</span>
      {signature != null && (
        <span className={styles.sig}>{signature.toLocaleString('en-US')}</span>
      )}
    </>
  );

  return onClick ? (
    <button className={styles.tile} style={style} title={title} onClick={onClick}>
      {content}
    </button>
  ) : (
    <span className={styles.tile} style={style} title={title}>
      {content}
    </span>
  );
}
