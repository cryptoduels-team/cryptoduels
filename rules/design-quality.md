# Design Quality (UI Components)

> Part of CryptoDuels GGA rules — see GGA-rules.md

Applies to `.tsx` files in `apps/web/src/` that render visible UI:

REJECT if:
- Game components (`games/**/*.tsx`) don't import from `motion/react` (`m`, `AnimatePresence`)
- `ease-linear` used in interactive/game components — use spring physics from `shared/lib/motion.ts`
- New UI components with buttons lack `whileHover` + `whileTap` (Framer Motion) or `press-feedback` + `hover:` (CSS)
- State transitions in game components don't use `AnimatePresence` (hard DOM swaps)
- `animate-pulse` (CSS) used in game components — use Framer Motion `animate`
- Animating `width`, `height`, `top`, `left` via style prop — use `transform` (scale, translate)

Exception: pure CSS 3D visual components (DiceVisual, CoinVisual) where motion.div would flatten `preserve-3d` — document in JSDoc.