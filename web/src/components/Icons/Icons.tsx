/**
 * Section icons — outline stroke style (option C from
 * docs/icon-compare.html, picked 2026-07-18). currentColor throughout
 * so they inherit the surrounding accent in every theme.
 */
interface IconProps {
  size?: number;
  className?: string;
}

const strokeProps = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 5,
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
} as const;

/** Mining — the Materials (holdings) section. */
export function PickaxeIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      {/* content spans y≈22–80 so its visual center matches the box
          center — keeps it aligned when flex-centered next to text */}
      <g {...strokeProps}>
        <path d="M14,40 Q50,4 86,40 Q50,24 14,40 Z" />
        <path d="M50,20 L50,80" />
      </g>
    </svg>
  );
}

/** Smithing — the Crafting section. */
export function AnvilIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <path
        {...strokeProps}
        d="M8,36 L26,29 L88,29 L88,43 L60,43 L54,57 L70,63 L70,72 L26,72 L26,63 L42,57 L36,43 L22,43 Z"
      />
    </svg>
  );
}

/** Stacked stores — the Catalog section. */
export function CrateIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <g {...strokeProps}>
        <path d="M50,26 L76,39 L76,65 L50,78 L24,65 L24,39 Z" />
        <path d="M24,39 L50,52 L76,39" />
        <path d="M50,52 L50,78" />
      </g>
    </svg>
  );
}
