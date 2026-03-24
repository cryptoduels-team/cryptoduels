'use client';

/**
 * Pure 3D coin visual — no game logic.
 * Renders a coin that can be rotated via the `rotateY` prop (degrees).
 * 0° shows HEADS (emerald), 180° shows TAILS (blue).
 * Uses only CSS transforms + tokens — no images.
 */

interface CoinVisualProps {
  /** Current rotateY in degrees. 0 = HEADS face, 180 = TAILS face. */
  rotateY: number;
  /** Applied to the perspective container for glow/highlight effects. */
  glowColor?: string;
  /** Diameter in px. Default 160. */
  size?: number;
}

export function CoinVisual({ rotateY, glowColor, size = 160 }: CoinVisualProps) {
  const edgeWidth = Math.round(size * 0.075);

  return (
    <div
      aria-hidden="true"
      style={{
        perspective: 800,
        width: size,
        height: size,
      }}
    >
      {/* Glow halo — behind the coin */}
      {glowColor && (
        <div
          style={{
            position: 'absolute',
            inset: -20,
            borderRadius: '50%',
            background: `radial-gradient(ellipse at center, ${glowColor} 0%, transparent 70%)`,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Coin body — preserve-3d for front/back stacking */}
      <div
        style={{
          width: size,
          height: size,
          position: 'relative',
          transformStyle: 'preserve-3d',
          transform: `rotateY(${rotateY}deg)`,
          transition: 'none', // Framer Motion controls transitions externally
          borderRadius: '50%',
        }}
      >
        {/* HEADS face — emerald */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            background: `radial-gradient(circle at 35% 35%, var(--coin-heads-bg), var(--coin-heads-border))`,
            border: `${edgeWidth}px solid var(--coin-heads-border)`,
            boxShadow: `inset 0 2px 8px rgba(255,255,255,0.25), inset 0 -2px 8px rgba(0,0,0,0.3), 0 8px 24px var(--coin-shadow)`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <span
            style={{
              fontSize: size * 0.28,
              fontWeight: 800,
              fontFamily: 'var(--font-display)',
              color: 'rgba(255,255,255,0.9)',
              letterSpacing: '-0.02em',
              lineHeight: 1,
              textShadow: '0 1px 3px rgba(0,0,0,0.4)',
              userSelect: 'none',
            }}
          >
            H
          </span>
          <span
            style={{
              fontSize: size * 0.1,
              fontWeight: 600,
              fontFamily: 'var(--font-body)',
              color: 'rgba(255,255,255,0.55)',
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              userSelect: 'none',
            }}
          >
            HEADS
          </span>
        </div>

        {/* TAILS face — blue, pre-rotated 180° */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            transform: 'rotateY(180deg)',
            background: `radial-gradient(circle at 35% 35%, var(--coin-tails-bg), var(--coin-tails-border))`,
            border: `${edgeWidth}px solid var(--coin-tails-border)`,
            boxShadow: `inset 0 2px 8px rgba(255,255,255,0.2), inset 0 -2px 8px rgba(0,0,0,0.3), 0 8px 24px var(--coin-shadow)`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <span
            style={{
              fontSize: size * 0.28,
              fontWeight: 800,
              fontFamily: 'var(--font-display)',
              color: 'rgba(255,255,255,0.9)',
              letterSpacing: '-0.02em',
              lineHeight: 1,
              textShadow: '0 1px 3px rgba(0,0,0,0.4)',
              userSelect: 'none',
            }}
          >
            T
          </span>
          <span
            style={{
              fontSize: size * 0.1,
              fontWeight: 600,
              fontFamily: 'var(--font-body)',
              color: 'rgba(255,255,255,0.55)',
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              userSelect: 'none',
            }}
          >
            TAILS
          </span>
        </div>
      </div>
    </div>
  );
}
