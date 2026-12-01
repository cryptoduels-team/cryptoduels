---
name: apple-experience-design
description: "Deep Apple design philosophy applied to web development. Covers motion physics, typography hierarchy, information density, micro-interactions, color/material, Liquid Glass (HIG materials: functional layer only, regular/clear variants, dimming layer), the 8 HIG design principles (reintroduced 2026-06-08), spatial computing, psychological UX, SF Symbols 7 / icon dynamic properties, Apple Accessibility 2026 (5 domains), native route transitions (Next transitionTypes / ViewTransition), GSAP 3.15.1 easeReverse, AnimateView (React 19.3 + ViewTransition), Motion 14.14 (pinch multitouch, press count/hold, layout spring velocity + mass auto, LazyMotion hydration fix, drag headless, animateLayout core, scaleZ), and Phosphor *Icon convention."
trigger: "cuando diseñes UI premium, animaciones con física o spring, micro-interacciones satisfactorias, o componentes que necesiten sentirse satisfactorios al usar"
scope: frontend
auto_invoke:
  - "diseño premium o tipo Apple"
  - "animaciones con física o spring"
  - "micro-interacciones satisfactorias"
  - "componentes que se sientan vivos"
  - "experiencia de usuario adictiva"
  - "principios de diseño Apple"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  author: cryptoduels
  version: 2.8.1
  sources:
    - 'WWDC26 session 250 "Principles of great design" — 8 design principles, Delight incluido (fuente: https://developer.apple.com/videos/play/wwdc2026/250/)'
    - 'Apple HIG — Design principles: reintroducidos 2026-06-08; 8 principios Purpose, Agency, Responsibility, Familiarity, Flexibility, Simplicity, Craft, Delight (fuente: https://developer.apple.com/design/human-interface-guidelines/design-principles)'
    - 'Apple HIG — Materials: Liquid Glass es capa funcional, nunca content layer; variantes regular/clear; dimming layer 35% bajo clear; revisión más reciente 2025-09-09 (fuente: https://developer.apple.com/design/human-interface-guidelines/materials)'
    - 'WWDC26 session 102 "Platforms State of the Union": Liquid Glass difunde contenido complejo, borde oscurecido + specular más brillante, slider en Settings de ultra clear a fully tinted, sidebars hasta el borde con refracción e iconos con acento, toolbar uniforme al scrollear, corner radius más cerrado, iconos más definidos (fuente: https://developer.apple.com/videos/play/wwdc2026/102/)'
    - 'Apple HIG — Tab bars: el tab bar flota sobre el contenido con fondo Liquid Glass a través del cual se ve el contenido (fuente: https://developer.apple.com/design/human-interface-guidelines/tab-bars)'
    - 'Motion 14.14.0 latest; el lockfile resuelve **14.8.0** (pin ^14.8.0) — las APIs 14.9–14.14 (pinch, spring velocity, mass auto, LazyMotion fix) NO están en el bundle instalado hasta un bump del lockfile — pinch multitouch/rotate §14.11, spring visualDuration/bounce honran velocity §14.12, layout preserva spring velocity + mass:"auto" §14.13, LazyMotion hydration blink §14.14, press con count/hold/repeat §14.10, drag headless §14.10, Reorder keyboard a11y §14.9, transition.out §14.7, useScroll scrollXLength §14.7, scopeMotion §14.5, stagger from:"edges"/"random"/grid §14.3, animateLayout core §14.1, scaleZ §14.3, transforms independientes §14.2, isValidProp (breaking), motion.create(), Reorder multidimensional+RTL (fuente: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)'
    - 'Motion 14.0.0 BREAKING: removed internal APIs restored in 13.5.1 for framer-motion compat 13.0–13.4; pinning internal framer-motion/motion-dom/motion-utils deps (fuente: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md, release 2026-10-02)'
    - 'Tailwind CSS 4.3.5 latest (2026-11-06); repo pin core 4.2.4 + @tailwindcss/postcss ^4.3.5 — achromatic oklch color model, @theme inline, CSS-first config (fuente: https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.5)'
    - 'Tailwind CSS v4.3.0 (2026-05-08) — @container-size, scrollbar-*/zoom-*/tab-*, @variant apiladas y compuestas, --default(...); v4.3.3 fix de hue en achromatic oklch; v4.3.4 @tailwindcss/turbopack (fuente: https://github.com/tailwindlabs/tailwindcss/blob/main/CHANGELOG.md)'
    - VisionOS 27 session 287 — Spatial Preview, Web Environments in Safari 27
    - iOS 26.1 Motion Design Guide
    - WWDC26 "Make your game great with touch" session 358
    - Apple SF Symbols 7 — dynamic icon properties, Icon Composer beta, unified design tokens
    - Apple Accessibility 2026 — 5 domains (Vision, Speech, Mobility, Cognitive, Hearing), Assistive Access, enhanced Voice Control
    - 'GSAP 3.15.1 latest = repo pin (^3.15.1); 4.0.0-beta.5 es prerelease, no adoptar — easeReverse (adaptive directional easing), yoyoEase deprecated (fuente: https://registry.npmjs.org/gsap)'
    - Motion+ 2.12.0 (2026-06-09) — curtains / useCurtains reveal transitions (paid motion-plus package)
    - Motion+ 4.0.0 (2026-10-09) — Gallery component, requires motion@^14.1.0, animateLayout moved from Motion+ to motion core
    - Motion UI 4.0.0 (2026-10-09) — Gallery component, requires motion@^14.1.0, improved tree shaking
    - Motion UI 0.0.2 (2026-08-13) — Toast stack (spring compartido escalado), shadcn registry @motion/*
    - Next.js Link transitionTypes (desde v16.2.0) + React ViewTransition — transiciones de ruta nativas
    - 'Next.js v16.4.6 (npm latest); repo pin 16.4.5; v16.3.x end-of-line (fuente: https://github.com/vercel/next.js/releases/tag/v16.4.6)'
    - 'Next.js v16.5.0 canary — Partial Prefetching, Cached Navigation (fuente: v16.5.0-canary.19)'
    - Next.js v16.3.6 (2026-09-22) — security fix GHSA-vcvr-r3jv-pc5j RCE en next/og ImageResponse
    - Next.js v16.3.4 (2026-08-31) — AVIF re-habilitado en Image Optimization (#97949)
    - 'shadcn/ui v4.23.0 (npm latest) — posterior a los fixes --all/component picker de 4.22.1; los 4.22.x siguen vigentes en el repo (fuente: https://registry.npmjs.org/shadcn)'
    - 'shadcn/ui v4.22.0 — Zod 4 export breaking (fuente: GitHub releases)'
    - shadcn/ui v4.21.0 (2026-09-04) — migración del paquete `cn` (antes dev de `@radix-ui/react-slot`, ahora paquete independiente)
    - "@phosphor-icons/react v2.1.10 — exports sin sufijo Icon deprecados"
    - 'Tailwind CSS v4.3.0 — logical props start-/end-* deprecadas → inset-s-*/inset-e-* (también inset-bs-*/inset-be-*) (fuente: https://github.com/tailwindlabs/tailwindcss/blob/main/CHANGELOG.md)'
---

> Verificado: 2026-12-01 (v2.8.1: pitfall top-level + View Transition classes de React <ViewTransition> en §1.16; presets Draw y Variable Rendering de SF Symbols 7 en §0.5; fuente de versiones GSAP = npm registry + blog oficial, no GitHub releases; mini-drift beta.4→beta.5.)

## Context Economy

> Lazy-load: `references/liquid-glass.md` para glass/frosted. `references/adaptation-cryptoduels.md` para CryptoDuels. `references/motion-values.md` para spring presets. `references/rules.yaml` para validacion.

---

# Apple Experience Design for Web

Real Apple = physics that feel real, hierarchy that guides, space that communicates respect, feedback that creates dopamine, restraint that makes every element intentional. NOT white backgrounds + glassmorphism + rounded corners (AI slop).

---

## 0. THE 8 DESIGN PRINCIPLES

[Source: WWDC26 session 250](https://developer.apple.com/videos/play/wwdc2026/250/) · [HIG — Design principles (reintroducidos 2026-06-08)](https://developer.apple.com/design/human-interface-guidelines/design-principles)

Son **ocho**: la página de HIG lista Delight como principio, no como premio de consolación.

| Principle | Core idea | CryptoDuels application |
|-----------|-----------|------------------------|
| **Purpose** | Every feature asks for time, attention, trust | One clear winning condition per game. No feature bloat — instant vs skill serve specific preferences. |
| **Agency** | People in control. Forgiveness: easy undo, confirm destructive | Players choose their duels. Cancel before match confirmation. Never lock USDC mid-decision. |
| **Responsibility** | Privacy as human right. Protect well-being. Anticipate harm | Never expose opponent's full address pre-match (CWE-359). No result claims without on-chain verification. |
| **Familiarity** | Use existing knowledge. Metaphors, consistency | Reuse Web3 standards (SiWE login, wallet connect, USDC approve). Don't reinvent onboarding. |
| **Flexibility** | Design for every context: device, ability, situation | Responsive + reduced motion + reduced transparency. Wallet + Waypoint + hardware wallet support. |
| **Simplicity** | Frictionless. Concise language, strong hierarchy | One primary action per screen in game flows. Progress: approve → confirm → resolve → collect. |
| **Craft** | Uncompromising attention to detail. Longevity, iterate | Spring-animated results. Consistent border-radius. Iterative polish on every screen. |
| **Delight** | Make it human. People remember how it feels | Win: spring celebration. Loss: soft settle, no red flash, no punishing sound. Feel comes from the whole flow, not from particles. |

**Delight is NOT confetti.** HIG: "Delight isn't confetti: it's the natural result of getting everything else right." ([session 250](https://developer.apple.com/videos/play/wwdc2026/250/)) Confetti shipped *instead of* a fixed flow is the tell of a design that skipped principles 1-7.

---

## 1. MOTION & PHYSICS

### 1.1 Springs vs Bezier Curves

Springs model real-world physics: **continuous position and velocity**. Bezier curves have sharp velocity changes at start/end = mechanical. Springs feel natural (mass, stiffness, damping → our evolved expectation of physical objects).

**Rule**: Every movement has WEIGHT — inertia, momentum, and friction.

### 1.2 Spring Types

| Type | Physics | Bounce | Use |
|------|---------|--------|-----|
| **Bouncy** | Underdamped | `> 0` | Playful confirmations, celebrations |
| **Smooth** | Critically damped | `= 0` | Most UI transitions — panels, modals, navigation |
| **Flattened** | Overdamped | `< 0` | Subtle backgrounds, non-interactive |

### 1.3 Presets (Apple v4 → Motion physics)

| Preset | duration | bounce | stiffness | damping | Use |
|--------|----------|--------|-----------|---------|-----|
| `snappy` | 0.35 | 0.15 | 322 | 30.5 | Quick interactive feedback |
| `smooth` | 0.5 | 0 | 158 | 25.1 | Default UI transitions |
| `gentle` | 0.7 | 0 | 80.6 | 17.9 | Panel reveals, modals |
| `bouncy` | 0.6 | 0.3 | 109.7 | 14.7 | Celebrations, attention |
| `playful` | 0.5 | 0.4 | 158 | 15.1 | Game results, achievements |
| `interactive` | 0.15 | 0 | 1755 | 83.8 | Gesture-driven, ultra-responsive |
| `crisp` | 0.3 | 0 | 322 | 35.9 | Sharp, fast UI |

> Full code examples: [references/motion-values.md](references/motion-values.md)

### 1.4 Five Motion Principles

1. **Function, not decoration.** If "nothing, looks cool" — remove it.
2. **Preserve spatial continuity.** Shared element transitions (`layoutId`) — no popping into existence.
3. **Respect physical laws.** Slides down → dismissible by sliding back.
4. **Communicate hierarchy.** Primary content: slower spring. Secondary: faster, less bounce.
5. **Interruptible always.** Tap mid-transition → redirect from current position.

### 1.5 Gesture-Driven Motion

Spring physics on **RELEASE** (not drag). Use `drag` + `dragElastic` + `dragTransition` (`power`/`timeConstant`/`bounceStiffness`/`bounceDamping`).

### 1.6 iOS 27 Background-Scale (Overlay Depth)

When a modal/sheet opens, the **background screen scales down** (`scale: 0.96`) and darkens.

**CryptoDuels**: match-found modals, game result sheets, deposit/withdraw flows.

Rules: scale `0.95-0.97`, darken with `opacity: 0.7` (NOT black overlay div), spring `smooth` preset, same spring for both elements.

### 1.7 Deceleration & Momentum

Flick scroll: exponential decay. At boundaries: **rubber banding**. Web: `overscroll-behavior: contain`, custom rubber-banding with springs.

### 1.8 When NOT to Animate

- Toggle ON/OFF: near-instant (100-150ms)
- Repeated actions: don't make user wait 10x for 10 clicks
- Content-critical: loading states appear immediately
- `prefers-reduced-motion`: decorative animations only

### 1.9 Site-Wide Reduced Motion

```tsx
import { motion, MotionConfig } from "motion/react";

function AppProvider({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMode="user">
      {children}
    </MotionConfig>
  );
}
```

Options: `"user"` (respect OS), `"always"` (debug), `"never"` (default).

#### 1.9.1 Scroll Performance (Motion v13.4.4)

Scroll callbacks 50% más rápidos, `useScroll` 33% más pequeño, scroll 44% más pequeño en bundle. **Eliminado ScrollTimeline support para JS callbacks** (no afectaba a CryptoDuels, ya usábamos `useScroll`). Fuente: [Motion changelog](https://motion.dev/changelog).

**CryptoDuels application**: landing page con GSAP ScrollTrigger no se ve afectada (GSAP, no Motion); in-game UI usa `useAnimate`/`AnimatePresence`. El bundle gana ~30-50 KB. No requiere cambios de código.

#### 1.9.2 CSS Variable Writes on SVGs (Motion v13.4.1)

`animate` — CSS variable writes on SVGs now apply to the style attribute instead of custom attributes.

**CryptoDuels application**: si se usa CSS variables dentro de SVGs animados (`style={{ '--custom-var': value }}`), ahora funcionan correctamente sin attributes residuales.

#### 1.9.3 Reorder dragConstraints Fix (Motion v13.4.2)

Reorder no escala en origen 0 con `dragConstraints`. Los nombres de easing no reconocidos ya no lanzan error (mejor DX).

**CryptoDuels application**: si se usa `Reorder` con `dragConstraints` y posiciones relativas, el efecto no escala incorrectamente al origen 0.

#### 1.9.4 Suspense Animation Replay (Motion v13.4.3)

`<motion />` replaya animaciones cuando Suspense revela contenido memoizado.

**CryptoDuels application**: si un componente de juego se carga en Suspense y luego se revela, las animaciones se reproducen correctamente en vez de quedarse mudas.

#### 1.9.5 Custom Props — `isValidProp` (Motion v13.0.0 BREAKING)

Motion 13 removed `@emotion/is-prop-valid`. Must configure explicitly in MotionConfig:

```tsx
import { MotionConfig } from "motion/react";
import { isPropValid } from "@emotion/is-prop-valid";

<MotionConfig reducedMotion="user" isValidProp={isPropValid}
  transition={{ type: "spring", stiffness: 200, damping: 20 }}>
  {children}
</MotionConfig>
```

Without this, custom CSS-in-JS props (`rotateY`, `perspective`) leak to DOM → React warnings.

### 1.10 Liquid Glass Refinements (WWDC26 — verificado en transcripción)

Lo que Apple anunció en el segmento de diseño de [session 102](https://developer.apple.com/videos/play/wwdc2026/102/) (transcripción oficial):

1. **Difusión**: Liquid Glass se ajustó para difuminar mejor contenido complejo por detrás → legibilidad.
2. **Profundidad**: borde oscurecido + specular highlights más brillantes.
3. **Preferencia del usuario**: nuevo slider en Settings que va de **ultra clear a fully tinted**. El material se adapta; no se puede asumir un único aspecto.
4. **Accesibilidad**: se adapta a reducir transparencia e incrementar contraste; macOS 27 también honra "show borders".
5. **Chrome**: cuando el contenido scrollea bajo barras flotantes aparece un toolbar uniforme arriba (legibilidad y contraste); las ventanas de macOS adoptan un corner radius más cerrado y consistente.
6. **Sidebars** (Mac/iPad): se expanden hasta el borde y siguen refractando el contenido; los iconos recuperan el color de acento.
7. **Iconos**: render más definido para todos los app icons, refracción selectiva, Icon Composer compone iconos a partir de múltiples capas de Liquid Glass.

Nada de esto es un cambio de API web: son propiedades del material nativo. Nuestra aproximación CSS (§5.3, [references/liquid-glass.md](references/liquid-glass.md)) no cambia; **sí cambia la regla de dónde se aplica** (HIG lo dice explícito: nunca en la content layer).

Web rules: NEVER glass on glass (max 2 stacked), text always on solid layer, Liquid Glass solo en capas de controles/navegación.

> Full CSS: [references/liquid-glass.md](references/liquid-glass.md)

### 1.11 animateView() — Scroll-Driven (Motion v13.4.0+)

```tsx
import { animateView } from "motion"; // NOT "motion/react"

animateView(view => {
  view.enter("img.product")          // New layers
      .layout({ duration: 0.3 })
      .new({ opacity: 0, scale: 0.9 });

  view.exit("p.description")         // Old layers
      .old({ opacity: 0 });

  view.group(false)                  // Disable auto-crop (v12.42.0)
});
```

`animateView` se importa de `"motion"` (NO `"motion/react"`) — construido sobre **React 19.3 ViewTransition API** para transiciones scroll-driven entre secciones. Fuente: [Motion changelog](https://motion.dev/changelog).

For landing-page scrolltellings and game-list reveals. In-game UI: stick to `useAnimate`/`AnimatePresence`.

**Hero LCP (landing)**: Next.js v16.3.4 (2026-08-31) re-habilitó AVIF en Image Optimization — servir la imagen hero del landing vía `next/image` con AVIF para mejorar LCP. Fuente: [Next.js v16.3.4 release](https://github.com/vercel/next.js/releases/tag/v16.3.4) (#97949).

**Next.js security**: v16.3.6 (2026-09-22) incluye un fix crítico de RCE en `next/og ImageResponse` (GHSA-vcvr-r3jv-pc5j). Actualizar inmediatamente si se usa `ImageResponse` para generar imágenes OG. Fuente: [Next.js v16.3.6 release](https://github.com/vercel/next.js/releases/tag/v16.3.6).

Latest: Next.js 16.4.6 (npm latest); repo pin 16.4.5. v16.3.x is end-of-line. Fuente: [Next.js v16.4.6 release](https://github.com/vercel/next.js/releases/tag/v16.4.6).

**Next.js 16.5.0 canary** introduces Partial Prefetching and Cached Navigation. Fuente: [v16.5.0-canary.19](https://github.com/vercel/next.js/releases/tag/v16.5.0-canary.19).

### 1.12 motion.create() — React 19 Component Wrapper (v13.x)

```tsx
import { motion } from "motion/react";

// Wrap custom components with motion capabilities (module level ONLY!)
const MotionButton = motion.create(Button, { forwardMotionProps: true });
const MotionBadge = motion.create("span"); // Custom DOM element
```

### 1.13 Reorder — Multidimensional + RTL (Motion v13.1.0)

```tsx
import { Reorder } from "motion/react";

<Reorder.Group axis="y" values={items} onReorder={setItems}>
  {items.map(item => (
    <Reorder.Item key={item.id} value={item}>{item.name}</Reorder.Item>
  ))}
</Reorder.Group>
```

New in 13.1.0: multidimensional reordering, auto-axis-detection, RTL support.

### 1.14 AnimatePresence — React 19 Strict Mode (Motion v13.1.1 / v13.4.x)

Fixed: exiting children no longer interleave with entering children. `propagate` mode works correctly. Nodes are marked safe to remove properly. **v13.4.x**: reentry behavior fixed — children no longer get stuck on reentry (v13.4.4 changelog).

### 1.15 SSR Safety — Window Guard (Motion v13.1.1)

Guarded `window` access in non-browser runtimes. `useScroll` and `window`-dependent features now safe to hydrate on the server.

### 1.16 Native Route Transitions — Next `<Link transitionTypes>` + React `<ViewTransition>`

Desde Next.js v16.2.0, `<Link>` acepta `transitionTypes` para transiciones de ruta nativas del navegador (View Transitions API), combinable con `<ViewTransition>` de React:

```tsx
import Link from "next/link";

// Route-level continuity: lobby → duel, sin animación JS en el bundle
<Link href="/duels/duel-42" transitionTypes={["slide-in"]}>
  Entrar al duelo
</Link>
```

Fuente: [Next.js `<Link>` API reference](https://nextjs.org/docs/app/api-reference/components/link).

**CryptoDuels application**:
- Navegación entre páginas (lobby → duelo → wallet): usar `transitionTypes` nativo primero — implementa "preserve spatial continuity" (§1.4.2) con coste cero de bundle.
- `layoutId` de Motion queda reservado para shared-element in-page (tarjeta de juego → detalle), no para rutas.
- Preset de timing para transiciones de página: 300-500ms (§7.3) — el navegador aplica el suyo; si se necesita control fino, `<ViewTransition>` envuelve el segmento.
- **Pitfall documentado por React**: solo los ViewTransitions **top-level** animan enter/exit; los `<ViewTransition>` anidados dentro de otros no. En App Router, envolver el segmento que cambia de ruta en la frontera de la página (p. ej. el `children` de la página o el wrapper de layout que contiene el cambio) y no dentro de componentes hijos. Fuente: [react.dev — ViewTransition](https://react.dev/reference/react/ViewTransition).
- **Clases de transición** (CSS, sin JS): el navegador añade `enter`/`exit`/`update`/`share`/`default` a los nodos durante la transición, y los callbacks `onEnter`/`onExit`/`onUpdate`/`onShare` (con cleanup) permiten hooks imperativos. Para el preset 300-500ms de §7.3 basta CSS sobre `.enter`/`.exit`; los callbacks son para efectos que no se pueden declarar en CSS. Fuente: [react.dev — ViewTransition](https://react.dev/reference/react/ViewTransition).

### 1.17 Curtains — Reveal/Cover Transitions (Motion+ 2.12.0, 2026-06-09)

`curtains` / `useCurtains` en **Motion+** (paquete de pago `motion-plus`): transiciones coreografiadas de revelado y cobertura. Fuente: [Motion changelog](https://motion.dev/changelog).

**CryptoDuels application**: encaja con el reveal de resultado de duelo (Act 2, cobertura → revelado) y el despliegue de la ficha de juego en el lobby. **No es dependencia actual del proyecto**: antes de usarlo pasar por `evaluate-dependency` (licencia de pago contra la política de admisión de deps del repo). En motion gratuito, el equivalente aproximado es `AnimatePresence` con capas de máscara; no comprar una licencia para un solo reveal.

### 1.18 Motion 14.x — Breaking & New Features (npm latest 14.14.0; el lockfile resuelve 14.8.0 con pin `^14.8.0` — features 14.9+ requieren bump de lockfile)

Motion 14 is a major release with breaking changes and significant new features.

**Breaking (v14.0.0, 2026-10-02):**
Removed internal APIs restored in 13.5.1 for framer-motion 13.0–13.4 compatibility. Future removed internal APIs won't cause cross-compatibility issues since pinning internal `framer-motion`, `motion-dom` and `motion-utils` dependencies.

**CryptoDuels application**: si el proyecto migra de `motion@13.x` a `14.x`, verificar que no dependa de APIs internas expuestas en 13.5.1 para compatibilidad con framer-motion. El paquete ya usa `motion/react` (no `framer-motion`), así que **no debería haber impacto directo**. La migración es segura.

**No breaking changes** since 14.0.0 — all 14.x releases (14.1.0 – 14.14.0) are additive only. Fuente: [Motion CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md).

**New features (chronological):**

| Feature | Version | Description | CryptoDuels application |
|---------|---------|-------------|------------------------|
| **animateLayout (core)** | 14.1.0 | Layout animations for vanilla JS; moved from Motion+ to motion core | Reorder de tarjetas de juego sin paquete pago; `animateLayout` ahora nativo. Aplica a `apps/web/src/` al reordenar game cards |
| **hardware-accelerated independent transforms** | 14.2.0 | x, y, scaleX, etc. hardware-accelerated independently | Mejor rendimiento en animaciones independientes — ganar en mobile gaming (320px+). Aplica a in-game UI (`apps/web/src/games/`) |
| **scaleZ** | 14.3.0 | 3D scale on Z axis | Profundidad en modales o celebraciones de resultado. Aplica a `apps/web/src/components/` modals |
| **stagger from:"edges"/"random"/"grid"** | 14.3.0 | New stagger positioning options | Animaciones de lista de jugadores en lobby (`apps/web/src/lobby/`) o historial de duelos con stagger desde bordes o aleatorio |
| **scopeMotion / useScopeMotion** | 14.5.0 | Scope animations, gestures and default transitions to a container | Acotar animaciones y gestures a un scope específico (ej: game container, no toda la página). Ideal para in-game UI que no debe interferir con landing page. Aplica a `apps/web/src/games/` |
| **Reorder: onReorder moved arg** | 14.5.0 | `moved` passed as second argument to `onReorder` | Mejora DX al detectar qué item se movió. Aplica si se implementa drag-to-reorder en lobby o settings |
| **Reorder: grab-and-move keyboard** | 14.6.0 | Keyboard reordering for Reorder | Accesibilidad: reordenar con teclado. Aplica a `apps/web/src/` si hay componentes arrastrables |
| **processFrame / stepFrames** | 14.6.0 | Manual frameloop processing for tests | Testing de animaciones sincrónicas. Aplica a `apps/web/**/*.test.tsx` |
| **transition.out** | 14.7.0 | Separate exit transition from enter state transition | Diferenciar la animación de salida de la de entrada para un mismo estado. Aplica a wallet UI (toggle on/off), game result sheets (enter vs dismiss), modals. `transition={{ whileTap: { scale: 0.97, transition: { type: "spring" } }, transition: { out: { duration: 0.3 } } }}` |
| **spring: overdamped fix** | 14.7.0 | Fix overdamped springs snapping to target | Springs con bounce < 0 ya no hacen snap. Aplica a `references/motion-values.md` presets |
| **useScroll: scrollXLength / scrollYLength** | 14.7.0 | Scroll track length returned | Para calculos proporcionales (ej: progress bar en landing). Aplica a `apps/web/src/landing/` con GSAP ScrollTrigger combinado |
| **useScroll: horizontal containers** | 14.7.0 | Fix tracking in horizontal containers | Fix de tracking en contenedores con scroll horizontal. Aplica si hay carousels en landing |
| **Mutable timeline sequences** | 14.7.0 | Mutable timeline sequences + relative label offsets | Secuencias de timeline mutables para coreografiar animaciones complejas (ej: resultado de duelo: flip → reveal → celebration). Aplica a `apps/web/src/games/` |
| **transition: mixer option** | 14.8.0 | Custom mixer functions for transition interpolation | Pasar funciones mixer custom para interpolaciones no estándar. Aplica a animaciones custom de juego |
| **Reorder: keyboard a11y** | 14.9.0 | Focus first item, arrows move focus, arrows relative to on-screen presentation | Accesibilidad nativa para Reorder. Aplica a `apps/web/src/` si hay componentes con Reorder. Internos: `keepValuesOnRemount` en PresenceContext |
| **drag: getProps / x / y** | 14.10.0 | `getProps` on dragConstraints context; `x`/`y` props for headless gesture tracking | Headless gesture tracking sin wrapper React. Útil si se necesita drag nativo para game mechanics. `getProps` expone la función de restricciones |
| **press gesture** | 14.10.0 | `press` prop with `count`, `hold`, `repeat` for double/triple press, long press, multipress gestures | Doble click, long press, multipress gestures sin librería externa. Aplica a `apps/web/src/` para botones de acción rápida en game UI. Nueva prop genérica `tap` para configurar press |
| **pinch multitouch** | 14.11.0 | Pinch + rotate multitouch; 14.11.1 añade snap por predicción de velocidad y origen de transform elemento-vs-puntero | No aplica a duel screens (tap-only). Si algún día hay zoom sobre tablero o arte de juego, ya viene en core: no añadir librería de gestos |
| **spring: velocity en visualDuration/bounce** | 14.12.0 | Los presets por duración respetan la velocidad actual en el instante de la interrupción | Refuerza §1.4.5 (interrumpible): si el jugador tapea "revelar" a mitad del reveal, el spring arranca desde la velocidad real. Permite seguir usando presets de duración (`shared/lib/motion.ts`) sin perder la física |
| **layout: spring velocity + mass:"auto"** | 14.13.0 | Las capas de layout preservan la velocidad del spring; masa relativa al tamaño del elemento | `layoutId` tarjeta de juego → detalle deja de sentirse "reset" al empezar; `mass: "auto"` evita que un panel grande se mueva con la masa de uno pequeño. Fix de pinch: drag durante snap ya no rompe la animación |
| **LazyMotion hydration blink** | 14.14.0 | Fix del parpadeo en hidratación async de `LazyMotion`; exports internos para Motion UI | Si se parte el bundle con `LazyMotion` + `domAnimation` para recortar JS en mobile, el primer paint deja de parpadear. En App Router importa: el blink se lee como FOUC |

**Motion+ 4.0.0 (2026-10-09):** Requires `motion@^14.1.0`. Added Gallery component. `animateLayout` moved from Motion+ to motion core.

**Motion UI 4.0.0 (2026-10-09):** Requires `motion@^14.1.0`. Added Gallery component. Improved tree shaking.

**Motion UI 0.0.2 (2026-08-13):** Toast stack (spring compartido escalado), shadcn registry @motion/*. (Ya documentado en §4.5)

Fuente: [Motion changelog](https://motion.dev/changelog)

---

## 0.5 SF SYMBOLS 7 & ICON DYNAMIC PROPERTIES

[Source: Apple Developer — SF Symbols 7](https://developer.apple.com/sf-symbols/) · [phosphor-icons v2.1.10](https://github.com/phosphor-icons/react/releases)

SF Symbols 7 introduces **dynamic icon properties** (Icon Composer beta): icons that adapt color, weight, and style to their context. For web development:

- **Color adaptivity**: icons inherit `currentColor` — automatically match accent or neutral
- **Weight scaling**: system icons adjust weight to match surrounding text hierarchy
- **Unified token system**: SF Symbols aligns with Apple's design tokens → consistent sizing, stroke-width, visual weight

**CryptoDuels application** (icon set real del proyecto: `@phosphor-icons/react`, peso Light por convención de repo):
- Game icons (CoinFlip, Dice, HigherLower): use icons that adapt to dark/light mode automatically
- Never hardcode icon color — use CSS `color` inheritance so they follow accent rules
- Icon sizing: match to typographic scale (16px body, 20px section, 24px hero)
- Prefer outline/variable-weight icons over solid for flexibility
- **BREAKING (v2.1.8+)**: exports sin sufijo están deprecados — importar siempre con sufijo `Icon` (`import { TrophyIcon, ArrowRightIcon } from "@phosphor-icons/react"`). Lockfile resuelve `@phosphor-icons/react v2.1.10`. Fuente: [phosphor-icons/react v2.1.8 release](https://github.com/phosphor-icons/react/releases/tag/v2.1.8) · [v2.1.10](https://registry.npmjs.org/@phosphor-icons/react/latest)
- **Draw animation presets** (SF Symbols 7): presets de animación de trazo — Draw On/Off, Whole Symbol, By Layer, Individually. El equivalente web: para el reveal de resultado de duelo (§7.2 Reveal), un trazo animado por capas (CSS `stroke-dashoffset` o SVG animate) siguiendo el orden *by layer* se siente más nativo que un fade de icono completo. **Variable Rendering** (Variable Color / Variable Draw): el peso y el color del icono son variables animables → micro-interacción de estado (hover/press del botón de acción primaria) sin cambiar de asset. Es un patrón a replicar, no una API de `@phosphor-icons/react`. Fuente: [Apple Developer — SF Symbols](https://developer.apple.com/sf-symbols/).

---

## 0.6 APPLE ACCESSIBILITY 2026

[Source: Apple Accessibility 2026](https://developer.apple.com/accessibility/)

Apple's accessibility framework now spans **5 domains**:

| Domain | Key features | Web equivalent |
|--------|-------------|----------------|
| **Vision** | VoiceOver, Dynamic Type, Assistive Access | `aria-*`, `prefers-reduced-motion`, large text |
| **Speech** | Voice Control, Switch Control | Keyboard navigation, voice input |
| **Mobility** | Head tracking, Eye tracking | Focus management, large hit targets (44px+) |
| **Cognitive** | Assistive Access (simplified mode), Reading Writing Tools | Progressive disclosure, clear language, predictable UI |
| **Hearing** | Hearing Device support, Audio Transparency | Visual alternatives to audio cues, captions |

**Assistive Access** (cognitive domain): simplified interface with reduced complexity, larger targets, no animations. For web: consider a "simplified mode" toggle that reduces motion, increases target sizes, and simplifies navigation.

**Voice Control enhanced**: system-wide voice commands. For web: ensure all interactive elements have `aria-label` and are keyboard-accessible.

**CryptoDuels application**:
- Game UI: all interactive elements ≥ 44px touch targets (mobile)
- Game results: visual + haptic + audio feedback (not visual-only)
- Wallet flows: clear error states with non-color-only indicators
- Never rely on color alone to convey state (use icons + text too)
- `prefers-reduced-transparency` fallback for glass surfaces

---

### 0.7 Tailwind Logical Props — start-/end-* Deprecadas (v4.3.0)

Tailwind v4.3.0 (2026-05-08) deprecó `start-*`/`end-*` utilities (e.g. `start-4`, `end-full`) en favor de **logical inset properties**:

| Deprecated | Replacement | Intent |
|------------|-------------|--------|
| `start-*` | `inset-s-*` | start (left in LTR, right in RTL) |
| `end-*` | `inset-e-*` | end (right in LTR, left in RTL) |

Además de `inset-s-*`/`inset-e-*`, v4.3.0 añadió `inset-bs-*`/`inset-be-*` (block start/end). Fuente: [Tailwind CHANGELOG v4.3.0](https://github.com/tailwindlabs/tailwindcss/blob/main/CHANGELOG.md).

**CryptoDuels application**: audit every `start-`/`end-` usage for absolute/positioned elements. Update to `inset-s-`/`inset-e-` for correct RTL support.

---

## 2. TYPOGRAPHY & HIERARCHY

### 2.0 Tailwind v4 — CSS-first Config, Achromatic y utilidades nuevas

**v4.3.0 (2026-05-08) new utilities**: `@container-size`, `scrollbar-*` (`auto`/`thin`/`none`, `scrollbar-thumb-*`, `scrollbar-track-*`, `scrollbar-gutter-*`), `zoom-*`, `tab-*`, `@variant` con variantes apiladas y compuestas, `--default(...)` en `@utility`. **v4.3.4 (2026-11-02)**: nuevo loader `@tailwindcss/turbopack` para Next.js. **v4.3.5 (2026-11-06)**: solo fixes (perf de canonicalization, crash en `color-mix()` sin método de interpolación, `oxide-wasm32-wasi`). Sin breaking changes 4.2 → 4.3: la upgrade guide solo cubre v3 → v4.

Repo: `tailwindcss` pin 4.2.4 + `@tailwindcss/postcss` `^4.3.5` (resuelve 4.3.5) — el compilador es 4.3.x aunque el paquete core esté en 4.2.4; las utilidades nuevas de 4.3.x están disponibles. Fuentes: [v4.3 blog](https://tailwindcss.com/blog/tailwindcss-v4-3) · [v4.3.5 release](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.5).

Achromatic fix (v4.3.3, 2026-07-16): **prevents achromatic theme colors from shifting hue when mixed in polar color spaces** like oklch — colors stay neutral instead of drifting tinted.

Achromatic colors use true oklch (chroma=0) → perceptually uniform steps. `bg-gray-50` is lighter, `bg-gray-900` darker. **CryptoDuels**: audit dark mode surface tokens against oklch values. If surface-to-text contrast dropped below 4.5:1 or 3:1, adjust surface lightness 2-3 oklch points.

> Full docs: [Tailwind CSS v4 docs](https://tailwindcss.com/docs)

### 2.1 Typography Philosophy

- **Headlines (Outfit)**: `tracking-tighter leading-none` — natural proportions
- **Body (Geist Sans)**: `leading-relaxed max-w-[65ch]` — comfortable rhythm
- **Data (Geist Mono)**: `tabular-nums` — vertical number alignment

### 2.2 Weight > Color for Hierarchy

Same color, different weight. Color reserved for ONE thing: interactive accent.

### 2.3 Negative Space Makes Text "Expensive"

Section padding: `py-16 md:py-24`. Heading → body: `mt-4 md:mt-6` (not `mt-2`). Premium = MORE space than necessary.

---

## 3. INFORMATION DENSITY

### 3.1 One Goal Per Screen

Everything else is noise — remove or hide behind progressive disclosure (spring-animated expand, contextual menus).

### 3.2 One Primary Action Per Screen

**Visually prominent** (larger, bolder, accent-colored), **spatially isolated** (more whitespace), **positionally consistent** (bottom-mobile, top-right-desktop).

### 3.3 Whitespace Hierarchy

Gap BETWEEN groups = 3-4x gap WITHIN groups.

```
Cards: p-6 md:p-8      | Group gaps: space-y-8 md:space-y-12
Related items: space-y-2 md:space-y-3
```

---

## 4. MICRO-INTERACTIONS & FEEDBACK

### 4.1 Physical Press

Button scales to `0.97` then bounces back with spring.

```tsx
import { motion } from "motion/react";
<motion.button whileTap={{ scale: 0.97 }} transition={{ type: "spring", stiffness: 400, damping: 17 }} />
```

Rules: scale `0.97-0.98`, spring (not duration), press INSTANT (high stiffness), release slightly slower.

### 4.2 State Transitions

| Transition | Animation | Timing |
|-----------|-----------|--------|
| Loading → Content | Fade in + slide up (y: 8→0) | 300ms spring |
| Content → Error | Shake (x: [0,-8,8,-4,4,0]) | 400ms bounce: 0.3 |
| Empty → First item | Scale 0.95→1 + fade | 350ms spring |
| Hover enter | Shadow + background lift | 150ms spring |
| Hover exit | Return to base | 200ms spring — **slower than enter** |

**Key insight**: hover EXIT slower than ENTER. Fast push, slow settle.

**Desde GSAP 3.15.0 (2026-04-13), esto es una propiedad nativa, no dos reglas**: `easeReverse` define un ease distinto cuando el playhead va hacia atrás en el MISMO tween — easing direccional adaptativo que recalcula desde el punto exacto de inversión (funciona incluso interrumpiendo a mitad). `yoyoEase` queda deprecado (GSAP lo reemplaza internamente por `easeReverse`, retrocompatible).

```ts
// apps/web landing (GSAP) — hover-in rápido, hover-out lento: un solo tween
gsap.to(card, {
  y: -4,
  duration: 0.15,
  ease: "power2.out",
  easeReverse: "power1.inOut", // ease propio al reproducir en reversa (hover-out)
});
```

Es un **property a nivel de tween**; en timelines cascadea vía `defaults: { easeReverse: ... }`. Ideal también para toggleable UI (modales, drawers, tooltips) según la propia documentación de GSAP. Fuentes: [npm registry GSAP](https://registry.npmjs.org/gsap) (última estable 3.15.1) · [GSAP 3.15 blog](https://gsap.com/blog/3-15). Nota: la página de releases de GitHub (greensock/GSAP) no publica releases ("There aren't any releases here") — el npm registry es la fuente primaria de versiones.

En Motion (in-game UI, donde no hay `easeReverse`): seguir con la regla de dos transiciones (enter/exit separados en `whileHover`). La división de herramientas no cambia: GSAP solo en landing, Motion in-game.

### 4.3 Shadows & Depth

- Dark mode: use **surface color elevation** (lighter = higher), not shadows
- Shadow: ONLY on `position: fixed`/`sticky` chrome — never on scroll-list cards

### 4.4 Focus/Hover States

- **Focus**: `2px ring`, accent, `focus-visible` only
- **Hover**: background + shadow lift — never text color change
- **Active**: scale 0.97 + shadow decrease
- **Selected**: accent at 10-20% opacity + accent border

### 4.5 Toast Stack — Feedback en Capa sobre Spring Compartido (Motion UI 0.0.2, 2026-08-13)

Motion UI 0.0.2 añadió "Toast stack": toasts apilados en cascada animados sobre **un único spring compartido** (la pila entera se reacomoda como un cuerpo físico, no toast por toast). Disponible vía registry `@motion/*` de shadcn. Fuente: [Motion changelog](https://motion.dev/changelog).

**CryptoDuels application**: el proyecto notifica con **Sileo** (toasts con spring), no con Motion UI — NO añadir una segunda librería de toasts (YAGNI). El patrón a importar es el comportamiento: cuando se apilan notificaciones de un duelo (tx aprobada → depositada → matchmaking → resultado), que la reacomodación de la pila siga un spring común en la config de Sileo, no animaciones independientes por toast.

---

## 5. COLOR & MATERIAL

### 5.1 Dark Mode ≠ #000000

| Surface | Apple | CryptoDuels Token |
|---------|-------|-------------------|
| Base bg | `#000000` (OLED) | `--background` |
| Primary elevated | `#1C1C1E` | `--background-subtle` |
| Secondary elevated | `#2C2C2E` | `--card` |
| Tertiary elevated | `#3A3A3C` | `--muted` |

Lighter surfaces = "closer". Z-axis hierarchy without shadows.

### 5.2 One Accent, Everything Neutral

ONE accent across entire interface. Marks INTERACTIVE only: buttons, links, toggles, active states. Static content NEVER uses accent.

### 5.3 Liquid Glass — Four Critical Rules

[Full CSS: references/liquid-glass.md](references/liquid-glass.md) · [HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials)

0. **Solo capa funcional.** HIG: "Don't use Liquid Glass in the content layer." Controles y navegación (bottom nav, sticky HUD, toolbar, sheet) usan Liquid Glass; fondo, tarjetas de juego, tablas y formularios usan **standard materials** (superficies sólidas o blur de contenido). Aplicarlo a contenido = jerarquía confusa, no estética superior.
1. **Performance**: `backdrop-filter` ONLY on fixed/sticky chrome. NEVER on scroll-list cards.
2. **Legibility**: text on solid layer, never directly on glass over busy backgrounds. Si se usa la variante *clear* (muy translúcida, para fondos ricos en media), hay que añadir **dimming layer oscuro al 35%** cuando el fondo es claro; la variante *regular* (la que usan casi todos los componentes del sistema) ya difumina y ajusta luminosidad.
3. **Graduated `prefers-reduced-transparency`**: fallback propio del proyecto (no es una receta de Apple): primero más opaco, sólido solo si además `prefers-contrast: more`. Apple respeta el ajuste de sistema; nosotros lo replicamos.

### 5.4 Color Temperature

Dark mode: slight COOL bias. Blues/purples recede, warm colors pop. CryptoDuels emerald on cool-neutral follows this.

---

## 6. SPATIAL COMPUTING

### 6.1 Layered Depth

- Pages = **Windows** (2D, flat, familiar)
- Modals = **Volumes** (layered depth + background-scale, section 1.6)
- Result celebrations = **Immersive** (full-viewport animations)

---

## 7. PSYCHOLOGY — What Makes It Addictive

### 7.1 Dopamine on Anticipation

- **Loading**: build excitement — pulse, shimmer, accelerating
- **Success**: celebrate — checkmark spring bounce
- **Failure**: soft — gentle shake, neutral colors, no red flash

### 7.2 Anticipation → Reveal → Settle

```
Anticipation:  2-3s tension (pulse, shimmer, narrowing)
Reveal:        200-300ms dramatic (scale up, spring bounce 0.3-0.4)
Settle:        500ms gentle (return to rest, context appears)
```

### 7.3 Timing Table

| Type | Too Fast | Just Right | Too Slow |
|------|----------|------------|----------|
| Button press | < 50ms | 100-150ms | > 250ms |
| Panel slide | < 150ms | 250-350ms | > 500ms |
| Page transition | < 200ms | 300-500ms | > 700ms |
| Shimmer cycle | < 500ms | 1-2s cycle | > 3s cycle |
| Success celebration | < 200ms | 400-600ms | > 1000ms |

---


---

## Material de referencia

Anti-patterns en [`references/apple-anti-patterns.md`](references/apple-anti-patterns.md). Profundidad de implementacion en [`references/9-implementation-checklist.md`](references/9-implementation-checklist.md).
