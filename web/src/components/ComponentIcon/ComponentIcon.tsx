/**
 * Component glyphs (feature 027) — drawn for Bosun, deliberately not
 * the shapes erkul or SPViewer use (no classic shield crest, no
 * snowflake cooler, no lightning-bolt power plant, no dish radar).
 * Ring-free glyphs so they can sit inside the pill's circle (`ring`)
 * with lead around them; the circle is part of the SVG then, and the
 * glyph is scaled to the inner two thirds. currentColor throughout.
 * Placeholder set until/unless a licensed set lands.
 */
import type { VehiclePortRow } from '@/types/crafting';

export type ComponentKind =
  | 'shield'
  | 'cooler'
  | 'power'
  | 'quantum'
  | 'jump'
  | 'radar'
  | 'gun'
  | 'laser'
  | 'mount'
  | 'missile'
  | 'tool'
  | 'module'
  | 'pod'
  | 'armor'
  | 'generic';

export function componentKind(port: Pick<VehiclePortRow, 'port_type' | 'sub_type'>): ComponentKind {
  switch (port.port_type) {
    case 'Shield': return 'shield';
    case 'Cooler': return 'cooler';
    case 'PowerPlant': return 'power';
    case 'QuantumDrive': return 'quantum';
    case 'JumpDrive': return 'jump';
    case 'Radar': return 'radar';
    case 'WeaponGun': return 'gun';
    case 'WeaponMining': return 'laser';
    case 'Turret': return port.sub_type === 'GunTurret' ? 'mount' : 'generic';
    case 'MissileLauncher': return 'missile';
    case 'ToolArm': return 'tool';
    case 'Module': return 'module';
    case 'Armor': return 'armor';
    default: return 'generic';
  }
}

export const KIND_LABEL: Record<ComponentKind, string> = {
  shield: 'shield generator',
  cooler: 'cooler',
  power: 'power plant',
  quantum: 'quantum drive',
  jump: 'jump drive',
  radar: 'radar',
  gun: 'weapon',
  laser: 'mining laser',
  mount: 'weapon mount',
  missile: 'missile rack',
  tool: 'tool arm',
  module: 'module',
  pod: 'ore pod',
  armor: 'armor',
  generic: 'component',
};

// all glyphs live in a 24-box and avoid outer rings of their own
const PATHS: Record<ComponentKind, string[]> = {
  // a bubble: rounded hexagon, a dot at heart
  shield: ['M12,3 L20,7.5 V16.5 L12,21 L4,16.5 V7.5 Z', 'M12,12 m-1.5,0 a1.5,1.5 0 1,0 3,0 a1.5,1.5 0 1,0 -3,0'],
  // a stylised snowflake: six spokes through a small hexagonal core,
  // no branched arms (the weather glyph everyone else draws)
  cooler: [
    'M12,3 V21', 'M4.2,7.5 L19.8,16.5', 'M4.2,16.5 L19.8,7.5',
    'M12,8.6 L14.9,10.3 V13.7 L12,15.4 L9.1,13.7 V10.3 Z',
  ],
  // radioactivity: the trefoil is FILLED (see FILLED below); nothing stroked
  power: [],
  // twin forward chevrons — a drive, not a sun
  quantum: ['M5,6 L11,12 L5,18', 'M13,6 L19,12 L13,18'],
  // three chevrons on a track line — the drive, further
  jump: ['M3,12 H21', 'M4,6.5 L9,12 L4,17.5', 'M10,6.5 L15,12 L10,17.5', 'M16,6.5 L21,12 L16,17.5'],
  // the classic scope: one inner arc (the pill's ring is the outer
  // circle), the FILLED sweep wedge (below) covers the open quarter
  radar: ['M18.5,12 A6.5,6.5 0 1 1 12,5.5'],
  // a cartridge, tipped like it's chambered — the nose is FILLED (below)
  gun: ['M7.5,10.5 H16.5 V18.5 H7.5 Z', 'M6.5,18.5 H17.5', 'M6.5,21 H17.5'],
  // a beam: emitter with a widening ray
  laser: ['M3,12 H8', 'M8,9 H11 V15 H8 Z', 'M11,12 L21,8', 'M11,12 L21,16', 'M11,12 H21'],
  // a gun on a pivot
  mount: ['M12,16 m-3,0 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0', 'M12,13 V5', 'M8,5 H18', 'M5,21 H19'],
  // a rocket with two fins
  missile: ['M12,3 L15,9 V17 H9 V9 Z', 'M9,17 L6,20', 'M15,17 L18,20', 'M12,17 V21'],
  // a claw
  tool: ['M12,3 V10', 'M12,10 L7,15 L9,20', 'M12,10 L17,15 L15,20', 'M7,15 H17'],
  // a cube
  module: ['M12,3 L20,7.5 V16.5 L12,21 L4,16.5 V7.5 Z', 'M4,7.5 L12,12 L20,7.5', 'M12,12 V21'],
  // a canister: a tall drum with two bands
  pod: ['M8,4 H16 V20 H8 Z', 'M8,9 H16', 'M8,15 H16'],
  // plates
  armor: ['M4,6 H20 V10 H4 Z', 'M6,14 H18 V18 H6 Z'],
  generic: ['M12,12 m-5,0 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0'],
};

// per-kind stroke override (pre-scale units): the radar's arc reads
// crisper hairline-thin — ≈1px on screen after the 0.66 glyph scale
const STROKE: Partial<Record<ComponentKind, number>> = {
  radar: 1.6,
};

// per-kind dash override: the radar's arc dissolves into dots (round
// caps turn near-zero dashes into points) — a fainter echo, not a line
const DASH: Partial<Record<ComponentKind, string>> = {
  radar: '0.1 2.8',
};

// solid parts — the radiation trefoil needs real beams to read
const FILLED: Partial<Record<ComponentKind, string[]>> = {
  // the cartridge's nose
  gun: ['M7.5,10.5 C7.5,6 9.8,3.5 12,2.5 C14.2,3.5 16.5,6 16.5,10.5 Z'],
  // the sweep wedge (12 → 3 o'clock) and the contact at heart
  radar: [
    'M12,12 L12,2 A10,10 0 0 1 22,12 Z',
    'M12,12 m-2,0 a2,2 0 1,0 4,0 a2,2 0 1,0 -4,0',
  ],
  power: [
    'M12,12 m-1.7,0 a1.7,1.7 0 1,0 3.4,0 a1.7,1.7 0 1,0 -3.4,0',
    'M16.5,4.21 A9,9 0 0,0 7.5,4.21 L10.25,8.97 A3.5,3.5 0 0,1 13.75,8.97 Z',
    'M3,12 A9,9 0 0,0 7.5,19.79 L10.25,15.03 A3.5,3.5 0 0,1 8.5,12 Z',
    'M16.5,19.79 A9,9 0 0,0 21,12 L15.5,12 A3.5,3.5 0 0,1 13.75,15.03 Z',
  ],
};

const RING_R = 11.1;
const RING_C = 2 * Math.PI * RING_R;

export function ComponentIcon({
  kind,
  size = 16,
  className,
  ring = false,
  progress,
}: {
  kind: ComponentKind;
  size?: number | string;
  className?: string;
  /** draw the circle around a two-thirds-scale glyph (the pill's look) */
  ring?: boolean;
  /**
   * fill the ring proportionally (0..1) — quality as an arc, the way
   * ore scanners draw abundance: a faint full track, the arc on top,
   * clockwise from 12 o'clock. Omit/null for the plain full ring.
   */
  progress?: number | null;
}) {
  const p = progress == null ? null : Math.max(0, Math.min(1, progress));
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth={ring ? 2.2 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ring && (p === null ? (
        <circle cx="12" cy="12" r={RING_R} strokeWidth={1.5} />
      ) : (
        <>
          <circle cx="12" cy="12" r={RING_R} strokeWidth={1.5} opacity={0.3} />
          {p > 0 && (
            <circle
              cx="12"
              cy="12"
              r={RING_R}
              strokeWidth={1.5}
              strokeDasharray={`${RING_C * p} ${RING_C}`}
              transform="rotate(-90 12 12)"
            />
          )}
        </>
      ))}
      <g transform={ring ? 'translate(12 12) scale(0.66) translate(-12 -12)' : undefined}>
        {PATHS[kind].map((d, i) => (
          <path key={i} d={d} strokeWidth={STROKE[kind]} strokeDasharray={DASH[kind]} />
        ))}
        {(FILLED[kind] ?? []).map((d, i) => (
          <path key={`f${i}`} d={d} fill="currentColor" stroke="none" />
        ))}
      </g>
    </svg>
  );
}
