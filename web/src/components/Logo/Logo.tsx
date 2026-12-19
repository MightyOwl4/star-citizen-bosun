/**
 * The Bosun mark — angular bosun's call (tube, faceted buoy, keel,
 * lanyard ring), the variant picked from docs/design-mocks/logo-prototypes.html.
 * Draws in currentColor so it follows the surrounding text/accent.
 */
export function Logo({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden
      className={className}
    >
      <g transform="rotate(-28 50 58)" fill="currentColor" stroke="none">
        <polygon
          points="10,44.5 14.8,47.2 14.8,52.8 10,55.5 5.2,52.8 5.2,47.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
        />
        <polygon points="16,45 58,48 58,54 16,55" />
        <path
          fillRule="evenodd"
          d="M58,50 L68,45 L78,50 L83,60 L78,70 L68,75 L58,70 L53,60 Z
             M68,45.8 L71.2,49 L68,52.2 L64.8,49 Z"
        />
        <polygon points="18.5,55 62,71 56,76 17,59" />
      </g>
    </svg>
  );
}
