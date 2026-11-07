/**
 * The lens rule quantity (039): the number plus its two modifiers —
 * mode (expose rules: "up to" budget / "all but" reserve-the-rest)
 * and scope (total pool / each material). Owns the unit rule where
 * the engine enforces it: an all-but total over a unit-mixed subject
 * would add SCU to pieces and the engine no-ops it, so the scope
 * locks to "each" there. A plain reserve keeps its pre-039 freedom —
 * mixed total reserves are legal 021 behavior and stay untouched.
 */
import styles from './LensRuleControls.module.scss';

export type RuleUnits = 'scu' | 'count' | 'mixed' | 'none';

export function unitWord(u: RuleUnits): string {
  return u === 'scu' ? 'SCU' : u === 'count' ? 'pcs' : u === 'mixed' ? 'own unit' : '';
}

/** the scope the engine will actually honor — the editor displays and
 * SAVES this, so the rule row never lies about what will happen */
export function effectiveScope(
  kind: 'include' | 'exclude' | 'reserve' | 'cap',
  allBut: boolean,
  scope: 'total' | 'each',
  units: RuleUnits,
  hasQty: boolean,
): 'total' | 'each' {
  return kind === 'include' && allBut && hasQty && units === 'mixed' ? 'each' : scope;
}

export function QuantityControl({
  kind,
  value,
  onValue,
  allBut,
  onAllBut,
  scope,
  onScope,
  units,
}: {
  kind: 'include' | 'exclude' | 'reserve' | 'cap';
  /** the quantity as typed (string state, '' = uncapped) */
  value: string;
  onValue: (v: string) => void;
  allBut: boolean;
  onAllBut: (b: boolean) => void;
  /** pass the effectiveScope() result — display and save must agree */
  scope: 'total' | 'each';
  onScope: (s: 'total' | 'each') => void;
  /** effective unit of what the rule's subject can match */
  units: RuleUnits;
}) {
  const hasQty = value.trim() !== '';
  const scoped = kind === 'reserve' || (kind === 'include' && allBut);
  const mixedLock = kind === 'include' && allBut && hasQty && units === 'mixed';
  return (
    <span className={styles.qty}>
      {kind === 'include' && (
        // the mode as a SEGMENT (the settings radio-group style): both
        // sides visible, the active one filled — an inverted quantity
        // never reads as a plain budget
        <span className={styles.seg}>
          <button
            type="button"
            className={allBut ? styles.segBtn : styles.segActive}
            title="up to: expose at most the quantity (empty = no limit)"
            onClick={() => onAllBut(false)}
          >
            up to
          </button>
          <button
            type="button"
            className={allBut ? styles.segActive : styles.segBtn}
            title="all but: expose everything this rule matches EXCEPT the quantity — the best of it stays home, protected like a keep"
            onClick={() => onAllBut(true)}
          >
            all but
          </button>
        </span>
      )}
      <input
        className={styles.qtyInput}
        // a keep's empty box MEANS "all it matches" (021 semantics — the
        // only way to say "keep all my 950+"), so the blank box says so
        placeholder={kind === 'cap' ? 'max' : kind === 'reserve' ? 'all' : 'qty'}
        inputMode="decimal"
        title={
          kind === 'reserve'
            ? 'how much to keep back (empty = all it matches)'
            : kind === 'cap'
              ? 'the output ceiling — at most this much leaves (empty = no-op)'
              : allBut
                ? 'how much stays home — everything else this rule matches goes out'
                : 'at most this much let out by this rule (empty = no limit)'
        }
        value={value}
        onChange={(e) => onValue(e.target.value.replace(/[^\d.]/g, ''))}
      />
      <span className={styles.unit}>{hasQty ? unitWord(units) : ''}</span>
      {scoped && hasQty && (
        <button
          type="button"
          className={scope === 'each' ? styles.modeBtnOn : styles.modeBtn}
          disabled={mixedLock}
          title={
            mixedLock
              ? 'the subjects mix SCU and pieces — one pooled total would add boxes to gems, so the quantity applies per material'
              : scope === 'each'
                ? 'each: the quantity applies per material independently'
                : 'total: one pooled quantity across everything the rule matches'
          }
          onClick={() => onScope(scope === 'each' ? 'total' : 'each')}
        >
          {scope}
        </button>
      )}
    </span>
  );
}
