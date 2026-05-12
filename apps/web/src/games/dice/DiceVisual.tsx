'use client';

/**
 * Pure CSS 3D cube — no perspective, no game logic.
 * Renders a six-faced die with transform-style: preserve-3d.
 *
 * @note D1 exception: No framer-motion import. This is intentional because
 * `motion.div` enters with `opacity: 0` and toggles `will-change`, which on
 * some engines produces a new stacking context that collapses the parent's
 * `transform-style: preserve-3d` into a flat layer, breaking the cube.
 * Same pattern as `CoinVisual`. `DiceAnimation` orchestrates Framer Motion
 * for text/glow OUTSIDE this component.
 * The PARENT is responsible for providing the perspective container.
 *
 * Visual language: premium frosted-surface die using platform tokens.
 * No custom dice colors — uses --background-elevated, --border-subtle, --foreground.
 *
 * Static visual properties live in Tailwind utility classes so each inline
 * `style` block only carries values that depend on runtime props (size, dot
 * positions) or that mix dynamic values with CSS variables. Keeps every
 * block below react-doctor's `no-inline-exhaustive-style` threshold.
 */

interface DiceVisualProps {
  /** Which face to show to the viewer (1-6). */
  face: 1 | 2 | 3 | 4 | 5 | 6;
  /** Side length in px. Default 80. */
  size?: number;
  /** When true, applies animate-dice-tumble (CSS keyframe, infinite). */
  isRolling?: boolean;
  /** Dim the die (loser state). */
  isDimmed?: boolean;
  /** Extra className on the cube body. */
  className?: string;
}

const CUBE_BODY_CLASS = 'relative [transform-style:preserve-3d]';

const CUBE_FACE_WRAPPER_CLASS = 'absolute [transform-style:preserve-3d]';

const DICE_FACE_SURFACE_CLASS =
  'absolute [backface-visibility:hidden] [-webkit-backface-visibility:hidden]';

const DICE_DOT_CLASS = 'absolute rounded-full';

type DiceFaceValue = 1 | 2 | 3 | 4 | 5 | 6;

/** Rotation to orient the given face toward the viewer. */
const FACE_ROTATIONS: Record<DiceFaceValue, string> = {
  1: 'rotateX(0deg) rotateY(0deg)',
  2: 'rotateX(0deg) rotateY(-90deg)',
  3: 'rotateX(90deg) rotateY(0deg)',
  4: 'rotateX(-90deg) rotateY(0deg)',
  5: 'rotateX(0deg) rotateY(90deg)',
  6: 'rotateX(0deg) rotateY(180deg)',
};

/**
 * Dot positions in a 3x3 grid. Each entry is [row, col] where 0 = top/left, 2 = bottom/right.
 */
const DOT_LAYOUTS: Record<DiceFaceValue, [number, number][]> = {
  1: [[1, 1]],
  2: [
    [0, 2],
    [2, 0],
  ],
  3: [
    [0, 2],
    [1, 1],
    [2, 0],
  ],
  4: [
    [0, 0],
    [0, 2],
    [2, 0],
    [2, 2],
  ],
  5: [
    [0, 0],
    [0, 2],
    [1, 1],
    [2, 0],
    [2, 2],
  ],
  6: [
    [0, 0],
    [0, 2],
    [1, 0],
    [1, 2],
    [2, 0],
    [2, 2],
  ],
};

/**
 * Each face is positioned via its own rotation + translateZ(half).
 * CSS order: rotation first, then translate along the rotated Z axis.
 */
const FACE_TRANSFORMS: Record<DiceFaceValue, string> = {
  1: 'translateZ(HALF)', // front
  2: 'rotateY(90deg) translateZ(HALF)', // right
  3: 'rotateX(-90deg) translateZ(HALF)', // top
  4: 'rotateX(90deg) translateZ(HALF)', // bottom
  5: 'rotateY(-90deg) translateZ(HALF)', // left
  6: 'rotateY(180deg) translateZ(HALF)', // back
};

function DiceFace({ value, size }: { value: DiceFaceValue; size: number }) {
  const dotSize = Math.round(size * 0.16);
  const padding = Math.round(size * 0.18);
  const cellSize = (size - padding * 2) / 2; // distance between grid positions
  const radius = size * 0.15;

  return (
    <div
      className={DICE_FACE_SURFACE_CLASS}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: 'var(--background-elevated)',
        border: '1px solid var(--border-subtle)',
        boxShadow: `
          inset 0 1px 0 var(--dice-face-highlight),
          var(--shadow-md)
        `.trim(),
      }}
    >
      {DOT_LAYOUTS[value].map(([row, col]) => (
        <div
          key={`${row}-${col}`}
          className={DICE_DOT_CLASS}
          style={{
            width: dotSize,
            height: dotSize,
            background: 'var(--text-primary)',
            boxShadow: 'inset 0 1px 2px var(--dice-dot-shadow)',
            top: padding + row * cellSize - dotSize / 2,
            left: padding + col * cellSize - dotSize / 2,
          }}
        />
      ))}
    </div>
  );
}

export function DiceVisual({
  face,
  size = 80,
  isRolling = false,
  isDimmed = false,
  className,
}: DiceVisualProps) {
  const safeFace = face >= 1 && face <= 6 ? face : 1;
  if (face !== safeFace) {
    console.error(JSON.stringify({ action: 'DiceVisual', error: 'invalid_face', face }));
  }

  const half = size / 2;

  // Build face transform strings with actual half value
  const faceTransforms = Object.fromEntries(
    Object.entries(FACE_TRANSFORMS).map(([key, val]) => [key, val.replace('HALF', `${half}px`)]),
  ) as Record<DiceFaceValue, string>;

  return (
    <div
      aria-hidden="true"
      className={[
        CUBE_BODY_CLASS,
        isRolling ? 'animate-dice-tumble' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        width: size,
        height: size,
        transform: isRolling ? undefined : FACE_ROTATIONS[safeFace],
        transition: isRolling ? 'none' : 'transform 0.8s var(--ease-premium)',
        opacity: isDimmed ? 0.5 : 1,
      }}
    >
      {([1, 2, 3, 4, 5, 6] as const).map((faceValue) => (
        <div
          key={faceValue}
          className={CUBE_FACE_WRAPPER_CLASS}
          style={{
            width: size,
            height: size,
            transform: faceTransforms[faceValue],
          }}
        >
          <DiceFace value={faceValue} size={size} />
        </div>
      ))}
    </div>
  );
}
