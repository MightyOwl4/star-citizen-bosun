/**
 * Section icons — outline stroke style (option C from
 * docs/design-mocks/icon-compare.html, picked 2026-07-18). currentColor throughout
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

/** Stacked stores — the Storage section (020; the shape served the
 * Catalog as CrateIcon until 2026-08-16). */
export function StorageIcon({ size = 24, className }: IconProps) {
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

/** Ship silhouette — the Fleet section. */
export function ShipIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <g {...strokeProps}>
        <path d="M50,22 L60,46 L84,62 L84,72 L56,64 L44,64 L16,72 L16,62 L40,46 Z" />
        <path d="M44,64 L50,78 L56,64" />
      </g>
    </svg>
  );
}

/** Backpack — the Items (owned inventory) section. */
export function BackpackIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <g {...strokeProps}>
        <path d="M28,40 Q50,28 72,40 L75,74 Q50,82 25,74 Z" />
        <path d="M41,34 Q50,20 59,34" />
        <path d="M34,62 Q50,68 66,62" />
      </g>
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

/** Palette — the theme (and, one day, the theme builder). */
export function PaletteIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <g {...strokeProps}>
        <path d="M50,16 C28,16 12,31 12,50 C12,69 28,84 47,84 C56,84 58,77 54,71 C50,64 54,57 63,57 L72,57 C81,57 88,51 88,43 C88,28 71,16 50,16 Z" />
        <circle cx="33" cy="47" r="4" />
        <circle cx="46" cy="33" r="4" />
        <circle cx="64" cy="35" r="4" />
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

/** Two figures — Orgs (shared inventory & wishlists, roadmap). */
export function OrgIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <g {...strokeProps}>
        <circle cx="38" cy="34" r="12" />
        <path d="M14,78 Q14,54 38,54 Q62,54 62,78 Z" />
        <path d="M62,26 A11,11 0 1 1 62,48" />
        <path d="M70,54 Q88,56 88,78 L70,78" />
      </g>
    </svg>
  );
}

/** Speech bubble — Community (Discord). */
export function CommunityIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <g {...strokeProps}>
        <path d="M18,24 L82,24 L82,64 L48,64 L30,80 L30,64 L18,64 Z" />
        <path d="M34,38 L66,38 M34,50 L58,50" />
      </g>
    </svg>
  );
}

/** Pencil — edit the holdings behind an inventory row (030). */
export function PencilIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <g {...strokeProps}>
        <path d="M22,78 L26,60 L66,20 L80,34 L40,74 Z" />
        <path d="M58,28 L72,42" />
      </g>
    </svg>
  );
}

/** History (031) — a clock face */
export function HelpIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round">
        <path d="M34,38 C34,26 41,19 50,19 C59,19 66,26 66,37 C66,45 60,49 55,53 C51,56 50,59 50,65" />
        <path d="M50,79 V80" />
      </g>
    </svg>
  );
}

export function ClockIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round">
        <circle cx="50" cy="50" r="36" />
        <path d="M50,28 V52 L66,62" />
      </g>
    </svg>
  );
}

/** Rising bars under a trend arrow — the Logbook: what it adds up to
 * (wealth, earners, time), not the raw log behind it. */
export function TrendIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12,50 L32,32 L50,46 L86,14" />
        <path d="M64,12 H88 V36" />
        <path d="M20,88 V68 M44,88 V72 M68,88 V60 M90,88 V50" strokeWidth={10} />
      </g>
    </svg>
  );
}

/** Camera aperture — the Lenses affordances (021). Deliberately not a
 * magnifier: a lens here frames what others get to see. */
export function ApertureIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden>
      <g {...strokeProps}>
        <circle cx="50" cy="50" r="36" />
        <path d="M58.3,35.6 L79,71.4" />
        <path d="M41.7,35.6 L83,35.6" />
        <path d="M33.4,50 L54,14.2" />
        <path d="M41.7,64.4 L21,28.6" />
        <path d="M58.3,64.4 L17,64.4" />
        <path d="M66.6,50 L46,85.8" />
      </g>
    </svg>
  );
}

/** A padlock — a plan's claim on stock: the lock line in the tier
 * grid and the claims dialog behind it (TierTable sizes it 9). */
export function LockIcon({ size = 9, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth={12} strokeLinejoin="round">
        <rect x="20" y="45" width="60" height="42" rx="8" />
        <path d="M33,45 V32 C33,20 40,12 50,12 C60,12 67,20 67,32 V45" />
      </g>
    </svg>
  );
}
