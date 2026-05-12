'use client';

/**
 * Pure 3D coin body — no perspective, no game logic.
 * Renders the coin faces with transform-style: preserve-3d.
 * The PARENT is responsible for providing the perspective container.
 *
 * 0° shows HEADS (emerald), 180° shows TAILS (blue).
 * Uses only CSS transforms + tokens — no images, no hex literals.
 *
 * @note D1 exception: No framer-motion import. This is intentional because
 * `motion.div` enters with `opacity: 0` and toggles `will-change`, which on
 * some engines produces a new stacking context that collapses the parent's
 * `transform-style: preserve-3d` into a flat layer, breaking the 3D coin.
 * Same pattern as `DiceVisual`. The coin's flip animation is driven by the
 * parent via `rotateY` + `transition` props.
 *
 * Visual-static properties live in Tailwind utility classes so the inline
 * `style` block only carries values that depend on runtime props (size,
 * rotateY, transition) or that mix dynamic computation with CSS variables
 * (border width, gradient, boxShadow). This keeps each style block below
 * react-doctor's `no-inline-exhaustive-style` threshold without sacrificing
 * the parametric 3D rendering.
 */

interface CoinVisualProps {
  /** Current rotateY in degrees. 0 = HEADS face, 180 = TAILS face. */
  rotateY: number;
  /** Diameter in px. Default 160. */
  size?: number;
  /** CSS transition for rotateY changes. Default: 'none'. */
  transition?: string;
  /**
   * Extra className applied to the coin body div.
   * Use this to add CSS animation classes (e.g. 'animate-coin-spin').
   */
  className?: string;
}

const COIN_BODY_CLASS = 'relative rounded-full [transform-style:preserve-3d]';

const COIN_FACE_CLASS =
  'absolute inset-0 rounded-full flex flex-col items-center justify-center gap-1 [backface-visibility:hidden] [-webkit-backface-visibility:hidden]';

const FACE_LETTER_CLASS = 'font-extrabold leading-none select-none';

const FACE_SUBTEXT_CLASS = 'font-semibold select-none';

export function CoinVisual({
  rotateY,
  size = 160,
  transition = 'none',
  className,
}: CoinVisualProps) {
  const edgeWidth = Math.round(size * 0.075);

  return (
    <div
      aria-hidden="true"
      className={[COIN_BODY_CLASS, className].filter(Boolean).join(' ')}
      style={{
        width: size,
        height: size,
        transform: `rotateY(${rotateY}deg)`,
        transition,
      }}
    >
      {/* HEADS face — emerald */}
      <div
        className={COIN_FACE_CLASS}
        style={{
          background: `radial-gradient(circle at 35% 35%, var(--coin-heads-bg), var(--coin-heads-border))`,
          border: `${edgeWidth}px solid var(--coin-heads-border)`,
          boxShadow: `inset 0 2px 8px var(--coin-inset-highlight), inset 0 -2px 8px var(--coin-inset-shadow), 0 8px 24px var(--coin-shadow)`,
        }}
      >
        <span
          className={FACE_LETTER_CLASS}
          style={{
            fontSize: size * 0.28,
            fontFamily: 'var(--font-display)',
            color: 'var(--coin-face-text)',
            letterSpacing: '-0.02em',
            textShadow: '0 1px 3px var(--coin-text-shadow)',
          }}
        >
          C
        </span>
        <span
          className={FACE_SUBTEXT_CLASS}
          style={{
            fontSize: size * 0.1,
            fontFamily: 'var(--font-body)',
            color: 'var(--coin-face-subtext)',
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
          }}
        >
          Cara
        </span>
      </div>

      {/* TAILS face — blue, pre-rotated 180° */}
      <div
        className={COIN_FACE_CLASS}
        style={{
          transform: 'rotateY(180deg)',
          background: `radial-gradient(circle at 35% 35%, var(--coin-tails-bg), var(--coin-tails-border))`,
          border: `${edgeWidth}px solid var(--coin-tails-border)`,
          boxShadow: `inset 0 2px 8px var(--coin-inset-highlight-subtle), inset 0 -2px 8px var(--coin-inset-shadow), 0 8px 24px var(--coin-shadow)`,
        }}
      >
        <span
          className={FACE_LETTER_CLASS}
          style={{
            fontSize: size * 0.28,
            fontFamily: 'var(--font-display)',
            color: 'var(--coin-face-text)',
            letterSpacing: '-0.02em',
            textShadow: '0 1px 3px var(--coin-text-shadow)',
          }}
        >
          X
        </span>
        <span
          className={FACE_SUBTEXT_CLASS}
          style={{
            fontSize: size * 0.1,
            fontFamily: 'var(--font-body)',
            color: 'var(--coin-face-subtext)',
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
          }}
        >
          Cruz
        </span>
      </div>
    </div>
  );
}
