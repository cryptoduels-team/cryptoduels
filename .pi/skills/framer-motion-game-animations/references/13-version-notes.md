# framer-motion-game-animations — reference material

## 14. Version Notes (Latest: 14.14.0 — Nov 2026)

**Latest on npm**: **v14.14.0** (2026-11-13). CryptoDuels: `motion@^14.8.0` (resolves to latest 14.x). No breaking changes in v14 — only removal of internal `framer-motion` compatibility shims.

**v14 migration**: MAJOR version bump but NO user-facing breaking changes. Only removal of internal `framer-motion` compatibility shims for smaller bundle. Same imports, same APIs. [Migration guide](https://motion.dev/docs/react-upgrade-guide#140).

### Motion 14.x Changelog

**v14.0.0**: Removal of internal `framer-motion` compatibility shims. No user-facing API changes. [Changelog #1400](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1400)

**v14.2.0**: Hardware acceleration for independent transforms (`x`, `y`, `scaleX`, `scaleY`). [Changelog #1420](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1420)

**v14.3.0**: `scaleZ` support for 3D perspective transforms; `stagger()` accepts `from: "edges" | "random"` for edge-direction stagger. [Changelog #1430](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1430)

**v14.3.1**: `cubicBezier` 2x faster and more accurate. [Changelog #1431](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1431)

**v14.6.0**: `processFrame`/`stepFrames` for tests; shared layout animations no longer apply scale/x/y twice. [Changelog #1460](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1460)

**v14.5.0**: `scopeMotion`/`useScopeMotion` — scope animations, gestures, default transitions, root elements, media queries, and easy cleanup. [Changelog #1450](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1450)

**v14.12.0**: `visualDuration`/`bounce` respect `velocity` — springs more natural on touch. [Changelog #14120](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14120)

**v14.13.0**: `layout` preserves spring velocity in animated layers (better mobile scroll/list perf). `mass: "auto"` — spring mass relative to element size. [Changelog #14130](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14130)

**v14.14.0**: `LazyMotion` async hydration blink fix (prevents UI flicker on mobile SSR/hydration). [Changelog #14140](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14140)

**New sub-paths (14.x)**: `motion/react-animate-view` (dedicated AnimateView entry), `motion/react-mini` (mini React build). [npm exports](https://registry.npmjs.org/motion/latest)

**v14.7.0**: `transition.out` for exit-only transitions; mutable timeline sequences; `useScroll` returns `scrollXLength`/`scrollYLength` in addition to `scrollY`. [Changelog #1470](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1470)

**v14.7.1**: Transforms degrade to CPU when interrupted by a layout animation — prevents jank when game UI layout changes mid-animation. [Changelog #1471](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1471)

**v14.9.1** (CRITICAL for CryptoDuels): `AnimatePresence` — `exit` never starts if the child mounts already in exit; shared `layoutId` card no longer stuck after changing items. Also: WebKit accelerated-animation cleanup fix. Directly protects bet→suspense→result phase transitions. [Changelog #1491](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1491)

**v14.10.1**: Nested timeline sequence recognition fixed — nested `<AnimatePresence>` with `mode="wait"` correctly chains exit animations before entering children. Relevant when game result panels are nested inside AnimatePresence with wait mode. [Changelog #14101](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14101)

**v14.11.1**: Pinch snap points computed by scroll velocity. Game-irrelevant (no pinch gestures in CryptoDuels). [Changelog #14111](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14111)

Sources: [Upgrade Guide](https://motion.dev/docs/upgrade-guide), [React Upgrade Guide](https://motion.dev/docs/react-upgrade-guide), [Changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md), [npm dist-tags](https://registry.npmjs.org/motion)

## 13. Version Notes

**Latest 13.x**: **v13.5.1** (Oct 2026). npm `latest` dist-tag points to 14.1.0, but `motion@13.5.1` is installable via `motion@^13.4.0` semver range. Latest 13.x published = 13.5.1 (patch only). CryptoDuels: `motion@^13.4.0` resolves to latest 13.x = 13.5.1 (or v14 if npm tag shifts). v14 is now the latest major version on npm (14.1.0).

Sources: [Upgrade Guide](https://motion.dev/docs/upgrade-guide), [React Upgrade Guide](https://motion.dev/docs/react-upgrade-guide), [Changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md), [React API Docs](https://motion.dev/docs/react-motion-component)

### Motion 13.4.5 — Layout & AnimatePresence Fixes
- **`layout` con hijo relativo salta cuando padre interrumpe animacion** (13.4.5) — Si el padre detiene la animacion de layout, el hijo relativo salta al estado final sin transicion. Evita que la moneda de CryptoDuels se quede pegada si el padre cancela su animacion durante VRF. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1345)
- **`AnimatePresence` no descarta child anadido mientras otro exit esta en curso** (13.4.5) — Protege fases bet→suspense→resultado donde se monta un child nuevo mientras otro sale. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1345)

### Motion 13.4.4 — AnimatePresence Reentry Fix
- **`AnimatePresence` — children no se quedan pegados durante reentry** (13.4.4) — Fix para re-entry de children. Evita que fases bet→suspense→resultado→feedback se queden atascadas. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1344)

### Motion 13.4.3 — Suspense Memoization Fix
- **Animaciones `<motion>` no se reproducen al revelar contenido memoizado desde `Suspense`** (13.4.3) — CryptoDuels usa Suspense para coordinacion VRF. Este fix evita animaciones duplicadas al revelar el resultado despues de suspender el suspense loop. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1343)

### Motion 13.4.2 — Easing Tolerance
- **Nombres de easing no reconocidos ya no lanzan error** (13.4.2) — Tolerancia a typos en config de easing sin crash. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1342)

### Motion 13.4.1 — CSS Variables en SVG
- **Escrituras de variables CSS en SVGs aplican al atributo `style`** (13.4.1) — Fix para SVGs con CSS variables animadas. Beneficia dados y monedas SVG de CryptoDuels. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1341)

### Motion 13.4 — AnimateView for React 19.3 (NEW)
- **`AnimateView` for React 19.3** (13.4.0) — View transitions built on React's native `ViewTransition` API. Use for game state transitions (bet panel → result reveal) as CSS-driven, compositor-only alternative to `AnimatePresence mode="wait"`. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1340)

### Motion 13.3 — Performance Boost (NEW)
- **Spring retargeting 80% faster** (13.3.0) — `springValue`/`useSpring` retargeting dramatically faster. Direct benefit for dice roll and coin flip animations.
- **`animate` 20% faster startup** (13.3.0) — Faster animation initialization.
- **`animate` 10% smaller** (13.3.0) — Smaller bundle size.
- **`animate` 10% less per-frame JS** (13.3.0) — Reduced per-frame JS overhead. Critical for mobile game animations.
- **Frame scheduling 10% faster** (13.3.0) — Faster frame scheduling.
- **Path drawing fix** (13.3.0) — Fixed path drawing calculations in `animate`.

> All 13.3.0 improvements directly benefit CryptoDuels game animations (coin flip, dice roll, spring-based transitions) on mobile devices. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1330)

### Motion 13.2 — addEffect, Spring Perf
- **`animate.addEffect()`** (13.2.0) — Register effects that let `animate` drive non-DOM subjects alongside DOM elements. Useful for canvas/WebGL game renders driven from motion timelines (e.g., syncing a Three.js coin with a motion spring). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1320)
- **`createEffect` options** (13.2.0) — `test`, `read`, `step` options; exposes motion values via `effect.get()`. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1320)
- **Spring performance improvement** (13.2.0) — Faster spring computations. Direct benefit for dice roll, coin flip, and all spring-based game animations on mobile. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1320)
- **`threeEffect`** (`motion/three`) and **`vgpuEffect`** (`motion/vgpu`) — Three.js and vgpu integration effects. Not relevant for CryptoDuels (no Three.js/vgpu usage). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1320)

### Motion 13.1.1 — Bug Fixes
- **`window` access guard** (13.1.1) — Guard animation `window` access in non-browser runtimes (edge/SSR). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1311)
- **`AnimatePresence` React 19 strict mode** (13.1.1) — Improved compat with React 19 strict mode double-mount. Directly relevant for CryptoDuels (React 19.2.8). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1311)

### Motion 13.1 — Reorder Features (NEW)
- **Multidimensional Reorder** (13.1.0) — Reorder works in both axes simultaneously.
- **Automatic axis detection** (13.1.0) — Reorder detects axis from content.
- **RTL support** (13.1.0) — Reorder works with right-to-left text direction (casino table Spanish). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1310)

### Motion 13.0 — Breaking Change, SVG Fix
- **`@emotion/is-prop-valid` removed** (13.0.0) — CSS-in-JS filtered props no longer auto-filtered. For Styled Components/Emotion: `<MotionConfig isValidProp={isPropValid}>`. **CryptoDuels unaffected** (uses Tailwind v4, not CSS-in-JS). Source: [React upgrade guide](https://motion.dev/docs/react-upgrade-guide#130)
- **SVG hardware-accelerated final style fix** (13.0.0) — SVG elements now correctly apply final style on animation complete. Previously fixed in 12.43.0 but could leave stale styles.
- **`AnimatePresence` propagate fix** (13.0.0) — Nodes with `propagate` and no `motion` children now correctly marked safe to remove.

### Motion 12.43 — Hardware Accel, AnimatePresence Fix
- **`backgroundColor` hardware acceleration** (12.43.0) — Compositor-only in supported browsers. Game UI colors (winner glow, loser shake) now GPU-accelerated. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12430)
- **SVG elements hardware acceleration** (12.43.0) — SVG transforms now GPU-accelerated. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12430)
- **`AnimatePresence` de-interleave** (12.43.0) — Exiting children no longer interleave with entering children, preventing reorder/remount. Critical for VRF suspense→result transitions. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12430)
- **Custom `motion` component ref validation** (12.43.0) — Throws error on incorrect `ref` type. Use `motion.create()` for custom components. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12430)

### Motion 12.42 — RSC, Layout, Gestures
- **`motion/react-client`** (12.42.0+) — RSC entrypoint: `import * as motion from 'motion/react-client'` for Server Components. Tree-shakes client-only code. Source: [motion/react-client docs](https://motion.dev/docs/react-motion-component#server-side-rendering)
- **`layout="position"`** — Resize elements without triggering child re-layout animations. Prevents distortion during aspect-ratio changes. Source: [layout="position" docs](https://motion.dev/docs/react-layout-animations#fixing-child-distortion-during-layout-animations)
- **`propagate={{ tap: false }}`** — Prevent gesture inheritance on child motion elements. Source: [propagate docs](https://motion.dev/docs/react-motion-component#propagate)
- **`onUpdate` callback** — Fired every animation frame during transition. Use for progress bars, debug overlays, VRF suspense sync. Source: [onUpdate docs](https://motion.dev/docs/react-motion-component#onupdate)
- **`animateView()` layer grouping** (12.42.0) — Layers auto-group by DOM hierarchy. `.group(false)` opt-out. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12420)
- **`animateView()` `.group(false)`** (12.42.0) — Opt-out of DOM-hierarchy auto-grouping when manual layer control needed.

### Motion 12.41 — animateView Main Library
- **`animateView()` core** (12.41.0) — Moved from Motion+ alpha to main library. Full View Transition API wrapper. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12410)
- **`animateView` APIs** `.add()` / `.new()` / `.old()` / `.layout()` / `.class()` / `.group(false)` / `.crop(false)` / `.enter()` / `.exit()` — granular control over new/old layer animations, group cropping, border-radius animation, CSS class hooks. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12410)
- **Next.js Windows OOM fix** (12.41.0) — Fix Windows Out-Of-Memory when importing via `motion` package.

### Motion 12.39–12.40
- **`repeatType` / `repeatDelay`** in sequences (12.39.0) — `"loop"`, `"mirror"`, `"reverse"`
- **`skipAnimations`** on `MotionConfig` (12.30.0) — globally disable animations
- **`LazyMotion` context sharing** (12.39.0) — `<m.div>` picks up features from main entry
- **`path` / `arc()`** in transition (12.40.0) — custom arc motion
- **`AnimatePresence` fixes** (12.39.0) — object-form `initial`, `mode="wait"` stuck fix, `mode` changeable at runtime, prevent stuck exit animations when children interrupt (12.41.0)
- **`dragSnapToOrigin` React 19 fix** (12.39.0)
- **`useAnimate` respects `skipAnimations`** (12.39.0)

### Motion 12.36–12.38
- **Modern color animations**: `oklch`, `oklab`, `lch`, `color-mix`, `light-dark()` animate directly
- **`skipInitialAnimation`** on `useSpring` — prevents spring firing on mount (12.36.0)
- **`layout="x"` / `layout="y"`** — single-axis transitions (12.36.0)
- **`ViewTimeline` support** in `scroll` / `useScroll` (12.35.0)
- **`layoutAnchor`** prop (12.38.0) — custom anchor on relative projection boxes
- **React 19 strict mode**: `AnimatePresence` double-mount fixed

### Motion 12.32–12.35 (NEW)
- **`transition.inherit`** (12.32.0) — When `true`, inherit transition values from less-specific transitions. Useful for layering MotionConfig defaults with specific overrides. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12320)
- **`bi-directional callbacks`** in animation sequences (12.31.0) — `animate()` sequences can call back in both directions.

### Motion 12.29–12.31 (NEW)
- **`motion.create()`** types fix (12.29.0) — Proper TypeScript types for custom component wrapping. React 19 `ref` as prop pattern. Source: [motion.create docs](https://motion.dev/docs/react-motion-component#custom-components)
- **`correctParentTransform`** / **`transformViewBoxPoint`** (12.29.0) — MotionConfig helpers for `transformPagePoint`: correct CSS parent `transform` scale/rotate/skew, and SVG `viewBox` mismatch. Source: [MotionConfig docs — transformPagePoint](https://motion.dev/docs/react-motion-config#transformpagepoint)
- **`useDragControls`** `.stop()` / `.cancel()` (12.23.0) — Programmatic drag control lifecycle. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12230)

### Motion 12.3–12.2 (NEW)
- **`usePresenceData`** (12.3.0) — Access `AnimatePresence` `custom` prop in children. Essential for passing game result direction to exit animations. Source: [AnimatePresence docs — access presence data](https://motion.dev/docs/react-animate-presence#access-presence-data)

### Motion 12.22 — Stagger API Change
- **`stagger()` with `from` / `ease` options** replaces deprecated `staggerChildren` and `staggerDirection` (12.22.0). Usage: `delayChildren: stagger(0.1, { from: 'last' })`. Source: [transition docs — delayChildren](https://motion.dev/docs/react-transitions#delaychildren)

### Motion < 12.3 (NEW)
- **`spring(visualDuration, bounce)`** shorthand syntax (11.12.0) — Easier spring config without memorizing stiffness/damping/mass. Source: [transition docs — visualDuration](https://motion.dev/docs/react-transitions#visualduration)
- **`MotionConfig.nonce`** — CSP nonce support for style blocks generated by Motion. Source: [MotionConfig docs — nonce](https://motion.dev/docs/react-motion-config#nonce)
- **AnimatePresence `anchorY`** (12.27.4) — Vertically position popped children in `popLayout` mode.
- **AnimatePresence `propagate`** (11.17.0) — Parent exit animations propagate to nested children.

## 14. GSAP Boundary Rules

**Rule 77**: GSAP ONLY for landing page (`app/(landing)/`). NEVER in domain folders.
**Rule 78**: GSAP and Framer Motion NEVER in the same component tree.

| Zone | Library |
|------|---------|
| `app/(landing)/` | GSAP |
| `games/`, `duels/`, `lobby/` | Framer Motion |
| Shared UI | CSS |

## 15. Reference Map

| Resource | Path | When |
|----------|------|------|
| Full game animation components | `references/game-sequences.md` | Copy/adapt CoinFlip, Dice, HigherLower |
| `useGameAnimation` hook | `references/game-sequences.md` § 4 | Reusable suspense→result→feedback |
| Page Visibility + Color-blind + Frame Budget | `references/animation-advanced.md` | Advanced topics |
| CSS animations | `tailwind-v4-shadcn` skill | Buttons, cards, toasts |
| Game plugin system | `frontend-web3` skill | GamePlugin integration |
