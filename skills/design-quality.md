# Design Quality Rules (UI Components)

Applies to `.tsx` files in `apps/web/src/` that render visible UI (not types, hooks, or utilities).

REJECT if:

- Game components NOT importing from `motion/react` (`m`, `AnimatePresence`) — static mount without animation
  - Exception: pure CSS 3D visuals (DiceVisual, CoinVisual) where motion.div flattens `preserve-3d` — must document in JSDoc
- `ease-linear` in interactive/game components — use spring physics from `shared/lib/motion.ts`
  - Exception: progress bars with `scaleX` transform only
- Buttons without `whileHover` + `whileTap` (Framer Motion) or `press-feedback` + `hover:` (CSS)
- Hard DOM swaps in game components without `AnimatePresence` — BLOCKER
- Hard DOM swaps in non-game interactive components without `AnimatePresence` — WARNING
- `animate-pulse` (CSS) in game components — use Framer Motion `animate` with spring
- Animating `width`, `height`, `top`, `left` via style prop — use `transform` (scale, translate)
