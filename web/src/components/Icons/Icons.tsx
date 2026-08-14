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

/** Treasure chest — the Stash (item holdings) section. */
export function ChestIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      {/* domed lid over a body, hasp at the seam — the RPG stash */}
      <g {...strokeProps}>
        <path d="M18,46 L18,30 Q18,18 32,18 L68,18 Q82,18 82,30 L82,46 Z" />
        <path d="M18,46 L18,78 L82,78 L82,46" />
        <path d="M43,46 H57 V58 H43 Z" />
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

/** Star — the Wishlist section. */
export function StarIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <path
        {...strokeProps}
        d="M50,18 L59.5,38.5 L82,41 L65.5,56.5 L70,79 L50,67.5 L30,79 L34.5,56.5 L18,41 L40.5,38.5 Z"
      />
    </svg>
  );
}

/** Balance scales — the Trade section. */
export function ScalesIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <g {...strokeProps}>
        <path d="M50,22 L50,72" />
        <path d="M22,32 L78,32" />
        <path d="M34,76 L66,76" />
        <path d="M22,32 L12,54 L32,54 Z" />
        <path d="M78,32 L68,54 L88,54 Z" />
      </g>
    </svg>
  );
}

/** Capture reticle — the desktop companion app. */
export function ReticleIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <g {...strokeProps}>
        <circle cx="50" cy="50" r="24" />
        <path d="M50,14 L50,30 M50,70 L50,86 M14,50 L30,50 M70,50 L86,50" />
        <circle cx="50" cy="50" r="3" />
      </g>
    </svg>
  );
}

/** Gear — the Settings section. */
export function GearIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <g {...strokeProps}>
        <circle cx="50" cy="50" r="14" />
        <path d="M50,22 L50,32 M50,68 L50,78 M78,50 L68,50 M32,50 L22,50" />
        <path d="M70,30 L63,37 M37,63 L30,70 M70,70 L63,63 M37,37 L30,30" />
      </g>
    </svg>
  );
}

/** Warning — the patch banner's attention lead. */
export function WarnTriangleIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <g {...strokeProps}>
        <path d="M50,20 L86,80 L14,80 Z" />
        <path d="M50,42 L50,60" />
        <path d="M50,70 L50,70.5" />
      </g>
    </svg>
  );
}
