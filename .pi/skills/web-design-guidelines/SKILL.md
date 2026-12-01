---
name: web-design-guidelines
description: Review UI code for Web Interface Guidelines compliance. Use when asked to "review my UI", "check accessibility", "audit design", "review UX", or "check my site against best practices".
trigger: "cuando revises UI, accesibilidad, UX, o compliance con Web Interface Guidelines"
scope: frontend
auto_invoke:
  - "revisar UI/UX"
  - "auditar accesibilidad"
  - "verificar best practices de diseno"
  - "revisar compliance web guidelines"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch
metadata:
  author: vercel
  customized_by: cryptoduels-team
  argument-hint: <file-or-pattern>
last_refresh: 2026-11-17
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/component-architecture.md` — load only when reviewing or designing component architecture patterns (generic baseline — convenciones CryptoDuels en SKILL.md tienen prioridad)
> - `references/design-tokens.md` — load only when working with design tokens or theming (generic baseline — convenciones CryptoDuels en SKILL.md tienen prioridad)
> - `references/theming-architecture.md` — load only when designing or auditing the theming system (generic baseline — convenciones CryptoDuels en SKILL.md tienen prioridad)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Web Interface Guidelines

Review files for compliance con Web Interface Guidelines (Vercel WIG + WCAG 2.2 AA + WIG 2026 deltas). Las reglas core estan inlineadas abajo; para el set completo, hacer WebFetch del source URL.

## Estado de los estandares (2026-11)

| Estandar | Version vigente | Status | Que aplicar |
|----------|----------------|--------|-------------|
| **WCAG 2.2** | W3C Recommendation 5 October 2023 | Legal AA en EU/USA | OBLIGATORIO — usar como baseline. 9 criterios nuevos (uno eliminado: 4.1.1 Parsing). Certificado como ISO/IEC 40500:2025 (estandar internacional). ISO 40500:2026 esperado late 2026. |
| **WCAG 3.0** | Working Draft 2026 (174 requirements) | Borrador — final ~2028-2030 | Watch-only, no migrar |
| **WCAG 2.3** | Working Draft 2026 | Borrador temprano | Monitorear, no migrar |
| **ARIA 1.3** | Working Draft 2026-06-04 (ultimo WD) | ED — no Recommendation. **NO existe WAI-ARIA 1.4.** (fuente: https://www.w3.org/WAI/ARIA/apg/about/change-history/) | Watch-breaking + new features (nameFrom, ARIANotifyMixin, ver seccion ARIA 1.3 Delta). (fuente: https://w3c.github.io/aria/ + https://www.w3.org/standards/history/wai-aria-1.3/) |
| **Vercel WIG** | Living spec, sin numero de version ("living, non-exhaustive list") — https://vercel.com/design/guidelines | Activo | Aplicar todas las reglas. La pagina canonica no versiona: no citar "WIG 2.x", citar la fecha del refresh. El refresh Accessibility & Media 18-08-2026 anade autoplay/media/gestos y remueve el instalador curl → usar `npx skills add https://github.com/vercel-labs/agent-skills --skill web-design-guidelines`. (fuente: https://vercel.com/design/guidelines + https://github.com/vercel-labs/web-interface-guidelines/commit/51af38ae05cb72533cd591a1fd46325a8903baa0) |
| **Apple HIG / Liquid Glass** | iOS 26 (WWDC 2025) | WWDC 2026 anadira intensity slider + dev customization | Inspiracion para web, no estandar |
| **Material 3 Expressive** | May 2025 (Android 16, QPR1 Sep 2025) | Mostly rolled out Dec 2025 | Conceptos aplicables (motion physics, shape morphing) |
| **Tailwind CSS** | latest 4.3.5; proyecto: devDep `tailwindcss` 4.2.4 exacto + `@tailwindcss/postcss ^4.3.5` → el lockfile resuelve **4.3.5** por la cadena de build | Stable | Sin breaking 4.2→4.3. Las utilities 4.3+ (CSS nesting, `@container-size`, `scrollbar-*`/`zoom-*`/`tab-*`) **ya estan en el build** via el plugin de PostCSS: se pueden usar en PRs, no son "migration planning". Deprecated: start-/end- → `inset-s-*` / `inset-e-*`. (fuente: https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.5 + https://tailwindcss.com/docs/upgrade-guide; evidencia local: pnpm-lock.yaml `tailwindcss@4.3.5`) |
| **Next.js** | 16.x (App Router, PPR) — proyecto resuelve **16.4.5** (exacto en apps/web/package.json y lockfile) | Stable — breaking changes desde v15 | Ver seccion "Next.js 16 — cambios relevantes" abajo. 16.4.5 supera los fixes de la rama 16.3.x (16.3.4 AVIF, 16.3.6 RCE `next/og` GHSA-vcvr-r3jv-pc5j, 16.3.8 advisories image optimizer). Advisories vigentes de la linea 16.4: cross-ref `security-hardening-app`. (fuente: https://github.com/vercel/next.js/releases; evidencia local: pnpm-lock.yaml `next@16.4.5`) |
| **shadcn/ui** | v4 — upstream default Base UI; CryptoDuels permanece en Radix (`radix-ui ^1.8.1`, lock 1.8.1) | Stable | Ver seccion "shadcn v4 — upstream default Base UI (CryptoDuels: Radix)" abajo. |
| **motion (framer-motion)** | proyecto `motion ^14.8.0` (lock 14.8.0) — npm latest **14.14.0** | Stable | Ver seccion "framer-motion 14.x — delta" abajo. El proyecto ya esta en 14.x: los breaking de 14.0.0 (internal APIs) le afectan, no es "migracion futura". (fuente: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md; evidencia local: pnpm-lock.yaml `motion@14.8.0`) |
| **GSAP** | proyecto `^3.15.1` (lock 3.15.1) | Stable | `easeReverse` reemplaza `yoyoEase` (deprecated 3.0, eliminado 3.15). Ver seccion "GSAP 3.15.x" abajo. (fuente: https://registry.npmjs.org/gsap; evidencia local: pnpm-lock.yaml `gsap@3.15.1`) |
| **@phosphor-icons/react** | 2.1.10 (latest) | Stable | Suffix `Icon` obligatorio desde v2.1.8+. Ver seccion "Phosphor Icons v2.1.8+" abajo. (fuente: https://registry.npmjs.org/@phosphor-icons/react/latest) |
| **React** | proyecto `^19.3.1` (lock 19.3.1) | Stable | React 19.3 con Compiler activo. `form` deprecation, RSC perf improvements. (fuente: https://registry.npmjs.org/react; evidencia local: pnpm-lock.yaml `react@19.3.1`) |
| **axe-core** | 4.14.0 (latest, 2026-10-05) | Stable | Audit tool para WCAG 2.2 AA en UI review. `label-content-name-mismatch` habilitada por defecto, `target-size` ignora enlaces solapados con mismo destino, color-contrast mejorado. Performance +20-40% vs v4.13. (fuente: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0) |

## Next.js 16 — cambios relevantes (2026-08/09)

Cambios de breaking que impactan UI review y development workflow.

### Estado del proyecto: `next@16.4.5` (2026-11)

apps/web/package.json fija `next: "16.4.5"` (exacto, sin caret) y el lockfile resuelve la misma version. Las sub-secciones 16.3.x de abajo se conservan como **historial**: sus fixes ya estan incluidos y sus recomendaciones de bump estan cumplidas. Al abrir un PR no pidas bumps a 16.3.x.

- **AVIF**: disponible (llego en 16.3.4; hace falta >= 16.3.4).
- **RCE `next/og` (GHSA-vcvr-r3jv-pc5j)**: corregido en 16.3.6; 16.4.5 esta por encima.
- **Advisories de la linea 16.4**: no se listan aqui — son propiedad de `security-hardening-app`. Antes de tocar headers, `proxy.ts` o Image Optimization, consulta esa skill. (fuente: https://github.com/vercel/next.js/releases; evidencia local: pnpm-lock.yaml `next@16.4.5`)

### `next lint` ELIMINADO

El comando `next lint` fue completamente removido en Next.js 16. No ejecutar `next lint` antes de commits o PRs.

**Nuevo workflow**: ejecutar ESLint directamente (`eslint`) o Biome (`biome lint`) en las rutas necesarias. (fuente: https://nextjs.org/docs/app/guides/upgrading/version-16)

### `ESLint` option eliminado de `next.config`

La configuracion `eslint: { ... }` en `next.config` fue eliminada. Si se necesita, migrar a `.eslintrc.json` o `eslint.config.js` fuera del archivo de config de Next.js.

### `middleware` filename DEPRECATED → `proxy.ts`

El archivo `middleware.ts/js` esta deprecated. Next.js 16 migra hacia `proxy.ts/js` como nueva convencion. No soporta ni requiere el runtime `edge` explicitamente. (fuente: https://nextjs.org/docs/app/guides/upgrading/version-16)

**Impacto en UI review**: si un PR toca `middleware.ts`, alertar sobre migration path hacia `proxy.ts`.

### data-scroll-behavior attribute (Next.js 16.3)

Next.js 16 ya NO override `scroll-behavior: smooth` global durante SPA navigation. Para mantener el comportamiento anterior (scroll instant durante navigation), agregar data-scroll-behavior="smooth" al <html>:

```tsx
<html lang="es" data-scroll-behavior="smooth">
```

(fuente: https://nextjs.org/docs/app/guides/upgrading/version-16#scroll-behavior-override)

### GSAP 3.15.x — `easeReverse` reemplaza `yoyoEase` (2026-09)

GSAP 3.15 anadió `easeReverse()` como la forma estandarizada de invertir una ease. `yoyoEase` (deprecated desde 3.0, eliminado en 3.15) no debe usarse. Para animaciones que van ida y vuelta, usar `ease: "easeReverse"` en vez de `yoyo: true, yoyoEase: true`.

```tsx
// ANTES (deprecated — yoyoEase eliminado en 3.15)
gsap.to(el, { x: 100, yoyo: true, yoyoEase: true });

// DESPUÉS (correcto en 3.15+)
gsap.to(el, { x: 100, ease: "easeReverse" });
```

**Impacto en CryptoDuels**: Si algún game animation (coin flip, dice roll) usa `yoyoEase`, migrar a `easeReverse`. Cross-ref: `gsap-core`, `framer-motion-game-animations`.

### size y First Load JS metrics removidos de next build output

Estas metricas fueron removidas por ser inexactas en SSR con RSC. Para medir rendimiento de ruta, usar Chrome Lighthouse o Vercel Analytics. (fuente: https://nextjs.org/docs/app/guides/upgrading/version-16#size-and-first-load-js-metrics-removed-from-next-build)

### Next.js 16.3 - APIs de caching relevantes para UI review

- `updateTag()` - Server Actions API con read-your-writes semantics. Un usuario hace un cambio y la UI lo muestra inmediatamente (expira y refresca en la misma request). Usar para forms y settings donde el usuario espera ver cambios al instante. (fuente: https://nextjs.org/docs/app/guides/upgrading/version-16#updatetag)
- `refresh()` - refrescar el client router desde un Server Action. Usar para actualizar counts/badges tras una accion. (fuente: https://nextjs.org/docs/app/guides/upgrading/version-16#refresh)
- `revalidateTag()` requiere `cacheLife` profile - el single-argument form esta deprecated y produce TS error. Si se necesita expiracion inmediata, usar `updateTag()`. (fuente: https://nextjs.org/docs/app/guides/upgrading/version-16#revalidatetag)

### Next.js 16.3.4 — AVIF re-habilitado (31-08-2026)

v16.3.4 es follow-up de v16.3.3 y **re-habilita AVIF en Image Optimization** (PR #97949), junto con fixes backported (testmode fetch recursion, aliasing `@typescript/typescript6`, crossOrigin en manifests Turbopack). El proyecto resolvia `next@16.3.5` en ese momento; hoy resuelve **16.4.5**, asi que `next/image` sirve AVIF. **Impacto en UI review**: si un PR invoca AVIF para imagenes de landing/game art, basta con que `pnpm-lock.yaml` mantenga `next` >= 16.3.4 (hoy: si). (fuente: https://github.com/vercel/next.js/releases/tag/v16.3.4)

### Next.js 16.3.6 — RCE critico (22 Sep 2026) ⚠️

v16.3.6 corrige **GHSA-vcvr-r3jv-pc5j**: RCE (Remote Code Execution) a traves de `next/og` ImageResponse. Un atacante puede inyectar codigo arbitrario al servidor a traves de la API de redaccion/visualizacion de imagen. **Impacto critico**: si la UI usa `next/og` (vercel/og, generacion de metadesc imagen para redes sociales), este fix es obligatorio. El proyecto ya resuelve **16.4.5**: fix incluido, no hay bump pendiente. (fuente: https://github.com/vercel/next.js/releases/tag/v16.3.6)

### Next.js 16.3.7 — bugfix menor (29 Sep 2026)

v16.3.7 es un backport de bugfix para turbo-tasks-backend. No tiene impacto en UI review. (fuente: https://github.com/vercel/next.js/releases)

### framer-motion 14.x — delta (2026-10)

`motion` es el rebrand de `framer-motion` (v13.x+). El proyecto importa `motion/react` y resuelve **`motion` 14.8.0** (spec `^14.8.0`); `framer-motion@14.8.0` aparece ademas como dependencia transitiva. npm latest: **14.14.0**. (fuente: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md; evidencia local: pnpm-lock.yaml `motion@14.8.0`)

Las entradas de abajo cubren 13.4 -> 14.4. Todo eso **ya esta disponible** en 14.8.0 (no es migracion futura); lo que cambie entre 14.5 y 14.14 no se replica aqui para no inventar: consultar el CHANGELOG enlazado antes de tocar game animations o `AnimatePresence`.

Major changes en 14.x:
- **14.0.0 breaking**: removed internal APIs for framer-motion 13.0-13.4 compat
- **14.1.0**: animateLayout moved from Motion UI to core motion; Motion+ 4.0.0 Gallery
- **14.3.0**: stagger from:"edges"|"random", scaleZ support
- **14.4.0**: drag gesture vanilla JS API, animateLayout for vanilla JS

```tsx
// Motion 14: stagger con edges (para bento grid reveals)
gsap.to(items, { opacity: 1, stagger: { from: "edges", amount: 0.5 } });

// Motion 14: drag gesture en vanilla JS
drag(el, { direction: "x", constraints: { min: 0, max: 100 } });

// Motion 14: animateLayout para transiciones de layout sin React
animateLayout(container, { duration: 0.3 });
```

| Version | Fecha | Cambio | Impacto CryptoDuels |
|---------|-------|--------|---------------------|
| 13.4.0 | 14 Sep 2026 | **AnimateView** — View Transitions para React 19.3 sobre React's ViewTransition API | Si se usa transiciones de vista entre paginas (PPR + PPR/Instant Navigations), verificar compatibilidad con AnimateView. (fuente: https://motion.dev/changelog) |
| 13.4.2 | 23 Sep 2026 | Nombres de easing no reconocidos ya no lanzan error (silenciados) | Si algun game animation usa un easing custom mal escrito, ahora no alerta — verificar en `gsap-core`/`framer-motion-game-animations` |
| 13.4.3 | 24 Sep 2026 | `<motion />` replaya animaciones cuando Suspense revela contenido memoizado | Si hay animaciones que no disparan al ser desbloqueadas tras Suspense boundary, este fix aplica. Verificar en game result animations (coin flip/dice/HL) tras Suspense/React Compiler. (fuente: https://motion.dev/changelog) |
| 13.4.4 | 25 Sep 2026 | **Scroll 44% mas pequeno** (useScroll), callbacks 50% mas rapidos; **eliminado ScrollTimeline support para JS callbacks**; fix AnimatePresence children no se pegan durante reentry | Si landing usa scroll animations con GSAP ScrollTrigger, verificar que no haya interferencia. Fix de reentry en AnimatePresence es relevante para game result transitions. (fuente: https://motion.dev/changelog) |
| 14.0.0 | 2 Oct 2026 | Breaking: removed internal APIs restored in 13.5.1 for framer-motion compat | Ya aplicado: el proyecto resuelve 14.8.0 |
| 14.1.0 | 9 Oct 2026 | animateLayout moved to core; Motion+ 4.0.0 Gallery | animateLayout para vanilla JS layout animations; no aplica a CryptoDuels (React-only) |
| 14.3.0 | 15 Oct 2026 | stagger from:"edges"|"random", scaleZ support | stagger edges para bento-grid reveals en landing; scaleZ para 3D transitions |
| 14.4.0 | 18 Oct 2026 | drag gesture vanilla JS API | Podria usarse para drag-and-drop en lobby; no aplica a game animations |
| Motion+ 4.0.0 | 9 Oct 2026 | Gallery; animateLayout moved to motion core; improved tree shaking | Gallery no aplica (CryptoDuels es gaming P2P); tree shaking mejorado |
| Motion UI 4.0.0 | 9 Oct 2026 | Gallery; improved tree shaking; requiere motion@^14.1.0 | No aplica a CryptoDuels |

## shadcn v4 — upstream default Base UI (CryptoDuels: Radix, 2026-09)

shadcn/ui v4 cambio el default de Radix UI a Base UI para los componentes primitives **en proyectos nuevos** (dialog, select, dropdown, etc.). Base UI es una alternativa a Radix, con API compatible pero implementation diferente.

**Estado CryptoDuels (evidencia local, apps/web/package.json): `radix-ui ^1.8.1` (lock 1.8.1) — el proyecto usa Radix primitives, NO Base UI.** Unificado con `landing-page-patterns` ("shadcn/ui customizado con Radix primitives").

Impacto en UI review:
- Asumir comportamiento Radix (portal + focus interno) al validar `focus-visible`, focus traps y atributos ARIA en componentes shadcn customizados.
- Verificar en cada PR que anada componentes UI que el primitive importado siga siendo Radix; traer Base UI requiere decision explicita de arquitectura, no es un bump automatico.
- Si someday se migra a Base UI, los comportamientos a re-verificar son: focus management (Tabster vs focus ring interno de Radix), backdrop de dialog (CSS vs portal), filtering de select/combobox, y asignacion automatica de role/aria attributes — ejecutar `react-doctor` y `qa-visual` tras la migracion para detectar regressions de focus/ARIA.

(fuente: https://ui.shadcn.com/docs/migration/v4; evidencia local: apps/web/package.json `radix-ui ^1.8.1`)

### shadcn v4.21.0 — paquete `cn` para Tailwind v4 (2026-09-04)

shadcn/ui v4.21.0 anadio un paquete `cn` oficial para Tailwind v4 que reemplaza la utilidad `cn` custom que muchos proyectos tienen. Este paquete maneja automaticamente la fusion de clases con Tailwind v4.

**Impacto en CryptoDuels**: el proyecto ya tiene `apps/web/src/shared/lib/cn.ts` con `clsx` + `tailwind-merge`; no hay que migrar al paquete oficial `cn` de shadcn (decision implicita en rules.yaml: `shadcn-cn-package`). Si en algun momento se migra, verificar que no rompa la customizacion de temas existente.

(fuente: https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.0)

## 10 Reglas Core (priority checklist)

### 1. Anchors vs Buttons
- `<a>` navega a otra pagina/URL. `<button>` ejecuta una accion.
- Nunca usar `<div onClick>` como sustituto de ninguno de los dos.

### 2. Feedback inmediato
- Toda interaccion (click, submit, toggle) debe producir feedback visible en <100ms.
- Si la operacion tarda, mostrar spinner/skeleton inmediatamente, no despues.
- Submit: keep enabled hasta que la submission empiece; despues disable + spinner + idempotency key (evita double-submits).

### 3. Transiciones para cambios de estado
- Usar CSS transitions de 150-300ms para cambios de layout, visibilidad y color.
- Evitar transiciones >500ms (se sienten lentas) y <100ms (imperceptibles).
- **`transition: all` PROHIBIDO** — siempre especificar propiedades (`transition: opacity 150ms ease, transform 200ms ease`). `all` afecta propiedades inesperadas y rompe el presupuesto de animación. Cross-ref: `taste-skill`.
- **Animation preference order**: CSS > Web Animations API > JS libs (`motion/react` v13.2.0+, GSAP). GPU-accelerated only (`transform`, `opacity`). Cross-ref: `apple-experience` para `motion/react` rebrand.
- **Framer Motion 13.x — `skipAnimations` en `MotionConfig`**: Para `prefers-reduced-motion`, envolver la app con `<MotionConfig transition={{ duration: 0 }} skipAnimations={true}>` o usar `prefers-reduced-motion: reduce` dentro del component. Esto deshabilita toda animacion sin necesidad de verificar media query manualmente. Cross-ref: `framer-motion-game-animations`.
- Animaciones cancelables por user input (interruptible).

### 4. Respetar prefers-reduced-motion
- Envolver animaciones en `@media (prefers-reduced-motion: no-preference)`.
- Transiciones de opacidad y color son aceptables incluso con motion reducido.

### 5. Hover no es descubrimiento
- No esconder funcionalidad detras de hover — los usuarios moviles no tienen hover.
- Tooltips y menus contextuales deben tener alternativa accesible (focus, long-press).

### 6. Focus visible en todo elemento interactivo (WCAG 2.4.7 + 2.4.11)
- Usar `:focus-visible` (no `:focus`) para el outline de enfoque — evita distraer pointer users.
- Nunca `outline: none` sin reemplazo visible. Contraste minimo 3:1 para el indicador.
- **shadcn focus ring: `ring-2` mínimo** — `ring-1` (1px) falla WCAG 1.4.11 (non-text contrast 3:1). Cambiar `ring-1` → `ring-2` en todos los componentes shadcn customizados. Cross-ref: `accessibility#shadcn-focus-ring`.
- **WCAG 2.2 — 2.4.11 Focus Not Obscured**: el elemento focuseado NO puede quedar tapado por sticky headers, modals, o cookie banners.
- Manage focus: focus traps en modals, mover y devolver focus segun WAI-ARIA Patterns.

### 7. Truncar texto con ellipsis
- Texto largo → `text-overflow: ellipsis` + `overflow: hidden` + `white-space: nowrap`.
- Para multi-linea: `-webkit-line-clamp`. Nunca cortar texto a medio caracter.

### 8. Scroll containers con indicadores
- Si el contenido se desborda, mostrar sombra/gradiente o scrollbar visible.
- El usuario debe saber que hay mas contenido sin necesidad de intentar scroll.

### 9. Touch targets — 24x24 desktop / 44x44 mobile (WCAG 2.5.8 + WIG)
- **WCAG 2.5.8 (AA, 2.2)**: minimo 24x24 CSS px para targets en general.
- **WIG mobile**: minimo 44x44px en mobile (tactil). Match visual & hit targets; si visual <24px, expandir hit area con padding.
- **`<input>` font-size >= 16px en mobile** — previene auto-zoom de iOS Safari al hacer focus.

### 10. Contraste minimo 4.5:1 para texto (WCAG 1.4.3 AA)
- Texto normal (<24px): ratio 4.5:1 minimo.
- Texto grande (>=24px o >=19px bold): ratio 3:1 minimo.
- Elementos interactivos y graficos: ratio 3:1 minimo (WCAG 1.4.11).

## WCAG 2.2 nuevos criterios (verificar siempre)

WCAG 2.2 (W3C Recommendation 5 October 2023) anadio 9 criterios sobre 2.1. Uno eliminado: 4.1.1 Parsing. Los 3 mas relevantes para review de CryptoDuels estan listados primero, seguidos del set completo:

### Criterios AA (prioridad review CryptoDuels)

| Criterio | Nivel | Que verificar |
|----------|-------|---------------|
| **2.4.11 Focus Not Obscured** | AA | Sticky headers/modals/banners no tapan el elemento focuseado |
| **2.5.7 Dragging Movements** | AA | Toda accion con drag tiene alternativa single-pointer (click, tap). Aplica a sliders, drag-to-reorder, swipe gestures |
| **2.5.8 Target Size (Minimum)** | AA | Targets >= 24x24 CSS px (excepciones: inline en texto, default UA, esencial). Verificar que no se usen targets menores sin spacing adecuado. |
| **3.2.6 Consistent Help** | A | Ayuda consistente en pagina — si hay un widget de ayuda, no moverlo entre paginas |
| **3.3.7 Redundant Entry** | AA | Si un formulario corrige errores automaticamente, no re-llenar al navegar atraz (formularios de edicion) |
| **3.3.8 Accessible Authentication** | AA | NO exigir cognitively challenging tasks (puzzles, CAPTCHA). SIWE satifa este criterio (fuente: https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/#338). |
| **3.3.9 Accessible Authentication (Enhanced)** | AAA | Lo mismo que 3.3.8 pero tambien prohibe recognize objects / user-supplied images. |

### Criterios AAA (observacion, no obligatorio AA)

| Criterio | Nivel | Que verificar |
|----------|-------|---------------|
| **2.4.12 Focus Not Obscured (Enhanced)** | AAA | El elemento focuseado NO puede quedar tapado enteramente por sticky headers/modals/banners |
| **2.4.13 Focus Appearance** | AAA | El foco visible tiene al menos 2px de padding alrededor, y no se superpone a texto |

## ARIA 1.3 Delta (Editor's Draft — 2026-08-29)

ARIA 1.3 Editor's Draft (actualizado 2026-08-29; ultimo Working Draft oficial 2026-06-04) trae cambios substantivos que afectan directamente la implementacion de atributos ARIA en CryptoDuels. **No es Recommendation** — pero si ya se usa `aria-errormessage`, `aria-haspopup`, live regions, o nameFrom-dependent components, las reglas siguientes aplican. (fuente: https://w3c.github.io/aria/ + https://www.w3.org/standards/history/wai-aria-1.3/)

### Breaking changes — verificar y adaptar

| Atributo/Propiedad | Cambio ARIA 1.3 | Impacto en CryptoDuels |
|--------------------|-----------------|------------------------|
| `aria-haspopup` | `false` debe ser **ignorado** por UAs. UAs / AT SHOULD NOT expose the aria-haspopup property if it has value `false`. | Si something lee el valor expuesto, comportamiento asincronico puede cambiar. Reemplazar con `aria-expanded` donde aplique. (ARIA 1.3 ED [2030](https://github.com/w3c/aria/issues/2030) clarificaron que UAs no deben exponer `false` a AT APIs). |
| `aria-atomic` | **Sin default**. Debe declararse explicitamente. | Live regions sin `aria-atomic` pueden anunciarse parcial en AT. Declarar `aria-atomic="true"` o `false` explicitamente. |
| `aria-errormessage` | Pasa a **IDREF list** (multi-valued). Antes era IDREF simple. | Si hay codigo JS que lee el atributo expectando un solo target, adaptar para leer `aria-errormessage.split(/\s+/)`. |
| `aria-level` | Restringido a valores **solo 1–6** (alineado con heading levels HTML). | Validar que cualquier `aria-level` manual este dentro del rango. |

### nameFrom — reemplaza label/labelledby/labelas (ARIA 1.3 NEW)

ARIA 1.3 unifica la computacion del accessible name en una sola propiedad `nameFrom` con valores: `author`, `contents`, `children`, `none`. Esto reemplaza la triangulacion compleja de `aria-label` → `aria-labelledby` → `aria-labelas` → text content.

| `nameFrom` | Comportamiento | Cuando aplica |
|------------|----------------|---------------|
| `author` | Usa `aria-label` (o `title` fallback) como nombre. Equivale a `aria-label` en ARIA 1.2. | Cuando el nombre viene del autor (no del contenido). |
| `contents` | Usa el contenido de texto del elemento como nombre. Equivale a "text label" de ARIA 1.2. | Button con text children, link con text content. |
| `children` | Usa los nombres accesibles de los hijos como nombre compuesto. Nuevos en ARIA 1.3. | Composite widgets con múltiples hijos interactivos (ej. checkbox con children interactivos). |
| `none` | Ninguno de los anteriores. Equivale a `aria-label=""` o `aria-labelledby=""` sin targets validos. | Elementos decorativos con rol de widget. |

**Impacto en CryptoDuels**:
- Si se usa `nameFrom` explcitamente, verificar que el valor coincida con la intencion semantica.
- Los componentes shadcn v4 (Base UI) pueden usar `nameFrom` internamente — verificar que los botones de icono (x, menu, chevron) sigan teniendo `aria-label` adecuado.
- **Prioridad de computacion de nombre** (ARIA 1.3): `aria-label`/`aria-labelledby` > `aria-description` > `alt`/`title` > text content > children names. (ARIA 1.3 ED [297](https://github.com/w3c/aria/issues/297))

### ARIANotifyMixin (ARIA 1.3 NEW)

`ARIANotifyMixin` es un mixin de role que combina las behaviors de live region + notification. Se activa via Permissions Policy para controlar cuando los AT pueden escuchar notificaciones automaticas del browser.

| Aspecto | Detalle | Impacto CryptoDuels |
|---------|---------|---------------------|
| `role="status"` + `aria-live="polite"` | ARIANotifyMixin unifica estos patterns en una sola semantica | Toasts de resultado de duelo, balances actualizados, duel created pueden usar `role="status"` con ARIANotifyMixin en vez de `aria-live` manual. |
| Permissions Policy | `notify-events` policy controla que scripts pueden enviar notificaciones AT. Por defecto: solo user-initiated events envian. | Si se usan updates auto-plays (ej. balance real-time), verificar que no se bloqueen por Permissions Policy. (fuente: https://github.com/w3c/notifications-permissions-policy) |
| `politeness` attribute | Nuevo valor `assertive` + `polite` — controlado via `aria-live` pero con semantica de ARIANotifyMixin. | `polite` para updates de balance, `assertive` para duel resolved / error critico. |

(fuente: [ARIA 1.3 ED](https://w3c.github.io/aria/#ARIANotifyMixin), [Permissions Policy integration](https://github.com/w3c/aria/issues/2973))

### Patrones nuevos recomendados

| Patron | Descripcion | Cuando usar |
|--------|-------------|-------------|
| `role="presentation"` | Elemento sin exposicion AT. | Reemplazar `role="none"` (sinonimo, pero `presentation` es el termino normativo). |
| `role="generic"` | Mantiene en accessibility tree sin rol especial. | Contenedores estructurales sin semantica de rol (en vez de confusion entre `role="none"` y `aria-hidden`). |
| `aria-details` | Atributo IDREF list (multi-valued). | Vincular un elemento a multiples fuentes de detalle (ej. reglas + historial en resultado de juego). |
| `search` role | Role base; concept point al HTML spec. | Para elementos que cumplen la funcion de busqueda de la pagina (search form). |
| `aria-braillelabel` | Alineado con prohibiciones de `aria-label`. | Si se usa braille AT, respetar misma regla de exclusion. |
| Live region user-trigger | UAs pueden ignorar cambios dentro de live regions trigger de usuario. | Previene doble-anuncio — no es bug, es feature (ARIA 1.3, [1939]) |

### Validacion pre-commit — nuevos atributos

Anadir al Pre-Commit Checklist:
- [ ] `aria-haspopup` NO se usa con valor `false` — usar `aria-expanded` donde aplique. (ARIA 1.3 ED [2030](https://github.com/w3c/aria/issues/2030))
- [ ] `aria-atomic` declarado explicitamente en live regions. (ARIA 1.3 ED [1894](https://w3c.github.io/aria/#1894))
- [ ] `aria-errormessage` compatible con IDREF multi-valued. (ARIA 1.3 ED [1802](https://w3c.github.io/aria/#1802))
- [ ] `aria-level` entre 1 y 6 si se usa. (ARIA 1.3 ED [1873](https://w3c.github.io/aria/#1873))

## Vercel WIG — reglas adicionales (Jan 2026 agent skill; refresh Accessibility & Media 18-08-2026)

Mas alla de las 10 core, WIG enfatiza:

### Accesibilidad
- **Keyboard works everywhere**: todos los flujos operables con teclado, siguen WAI-ARIA Authoring Patterns.
- **Async updates announced**: usar `aria-live="polite"` para toasts y validacion inline.
- **Locale-aware shortcuts**: internacionalizar atajos de teclado (no QWERTY-only).
- **Icon buttons need `aria-label`**: cada boton con solo icono requiere `aria-label`.
- **Semantic HTML prioritario**: usar `<button>`, `<a>`, `<label>`, `<table>` antes que ARIA roles.
- **Heading hierarchical `<h1>`–`<h6>`**: jerarquia consecutiva de headings. Skip link obligatorio para main content.
- **Decorative icons `aria-hidden="true"`**: icons decorativos deben estar ocultos del AT.
- **`scroll-margin-top` on heading anchors**: para que no queden tapados por sticky headers al navegar a anchor.
- **Media accesible** (nuevo ago 2026): captions para speech y sonidos significativos, transcripciones para audio-only, descripciones para informacion visual esencial; controles keyboard-operable; media decorativa oculta del AT. (fuente: https://www.w3.org/WAI/media/av/ via commit https://github.com/vercel-labs/web-interface-guidelines/commit/51af38ae05cb72533cd591a1fd46325a8903baa0)
- **Gestos con alternativa** (nuevo ago 2026): todo drag/swipe/pinch/path debe funcionar tambien con tap/click + keyboard, salvo que el gesto sea esencial. (fuente: https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html via commit https://github.com/vercel-labs/web-interface-guidelines/commit/51af38ae05cb72533cd591a1fd46325a8903baa0)

### Forms
- **Enter submits**: cuando un text input esta focuseado, Enter submit si es el unico control. Si hay varios, aplica al ultimo.
- **Textarea**: Cmd/Ctrl+Enter submit; Enter inserta newline.
- **Labels everywhere**: cada control con `<label>` o asociado a uno (assistive tech).
- **Input autocomplete + name**: inputs con datos reutilizables deben tener `autocomplete`.
- **Correct input type/ inputmode**: `email`, `tel`, `url`, `number`, `inputmode`.
- **Never block paste**: nunca usar `onPaste` + `preventDefault`.
- **Labels clickable**: `htmlFor` o wrapping control.
- **Disable spellcheck**: en emails, codes, usernames (`spellCheck={false}`).
- **Checkboxes/radios**: label + control comparten hit target (no dead zones).
- **Submit enabled hasta request**: spinner durante request.
- **Errors inline**: al lado de campos, focus en primer error al submit.
- **Placeholders con `…`**: mostrar patron de ejemplo.
- **`autocomplete="off"` en non-auth**: evitar triggers de password manager.
- **Warn before unsaved**: `beforeunload` o router guard con cambios no guardados.

### Performance
- **Virtualize lists >50 items**: `virtua`, `content-visibility: auto`.
- **No layout reads in render**: prohibido `getBoundingClientRect`, `offsetHeight`, `offsetWidth`, `scrollTop` durante render.
- **Batch DOM reads/writes**: nunca intercalar.
- **Uncontrolled inputs preferidos**: controlled inputs deben ser cheap por keystroke.
- **`<link rel="preconnect">`** para CDN/asset domains.
- **Critical fonts preload**: `<link rel="preload" as="font">` con `font-display: swap`.

### Images
- **Explicit `width` + `height`** en `<img>` para prevenir CLS.
- **Below-fold: `loading="lazy"`**.
- **Above-fold: `priority` o `fetchpriority="high"`**.
- **AVIF en `next/image`**: disponible — re-habilitado en Next.js 16.3.4 y el proyecto resuelve 16.4.5. (fuente: https://github.com/vercel/next.js/releases/tag/v16.3.4)
- **Loops animados como `<video>`, no GIF** — ver seccion "Media, Autoplay y Motion" abajo.

### Media, Autoplay y Motion (WIG refresh ago 2026)

- **Autoplay solo para loops muteados no-esenciales.** Motion con autoplay >5s junto a otro contenido exige controles pause/stop/hide (base: WCAG 2.2.2 Pause, Stop, Hide). (fuente: https://github.com/vercel-labs/web-interface-guidelines/commit/51af38ae05cb72533cd591a1fd46325a8903baa0)
- **Loops decorativos muteados deben detenerse bajo `prefers-reduced-motion`.** (fuente: commit 51af38ae arriba)
- **Video > GIF animado**: preferir `<video autoplay muted loop playsinline>`; el video comprimido suele ser mucho menor que un GIF. Proveer alternativa still y respetar `prefers-reduced-motion`. (fuente: https://web.dev/articles/replace-gifs-with-videos via commit 51af38ae)
- **Patron Safari (video-as-image)**: para loops cortos no-esenciales, anadir fuente H.264 MP4 dentro de `<picture>` con still fallback — Safari renderiza el video via su image pipeline, otros browsers usan el fallback; gatear la fuente MP4 con `prefers-reduced-motion`. Usar `<video>` cuando se necesiten controles de playback o la animacion convenga informacion esencial. (fuente: https://developer.apple.com/documentation/webkit/delivering-video-content-for-safari via commit 51af38ae)

Aplicacion CryptoDuels:
- **Landing hero / GSAP scrolltelling**: un video o loop de fondo con autoplay >5s junto al copy necesita boton de pause/stop/hide (icon-only con `aria-label`, Phosphor Light); el loop mutado decorativo debe detenerse con `prefers-reduced-motion` (cross-ref: `gsap-performance`, `gsap-react`).
- **Resultado de duelo (coin flip/dice)**: la animacion es decorativa — el resultado debe comunicarse por texto + `aria-live` sin esperar al motion, y existir estado visible con `prefers-reduced-motion` activo (cross-ref: `framer-motion-game-animations`).
- **Assets de juego en landing** (demos animadas de cara o cruz, dados): MP4 `<picture>` con still fallback en vez de GIF animado. Capitalizacion es-ES RAE: "Cara o cruz".
- **Lobby**: swipe/drag sobre cards de duelo (si se anima a anadir) requiere botones tap equivalentes + operacion keyboard (refuerza WCAG 2.5.7).

### Navigation & State
- **URL refleja estado**: filtros, tabs, pagination, panels expandidos en query params (deep-linking).
- **Links usen `<a>`/`<Link>`**: Cmd/Ctrl+click, middle-click support.
- **Deep-link all stateful UI**: si usa `useState`, considerar URL sync (nuqs o similar).
- **Destructive actions require confirmation**: modal de confirmacion o undo window — nunca eliminar inmediatamente.

### Content & Copy
- **Text containers con truncacion**: `truncate`, `line-clamp-*`, o `break-words`.
- **Flex children con `min-w-0`**: permitir text truncation.
- **Empty states**: no render UI roto para strings/arrays vacios.
- **User generated content**: anticipar corto, promedio y muy largo.
- **Active voice** ("Install the CLI", no "The CLI will be installed").
- **Numerals para counts** ("8 deployments", no "eight").
- **Specific button labels** ("Save API Key", no "Continue").
- **Error messages con fix/next step**, no solo problema.
- **Segunda persona**, evitar primera persona.
- **`&` sobre "and"** cuando espacio limitado.
- **Title Case para headings/buttons** (Chicago style) — cross-ref: reglas cryptoDuels de idioma aplica para copy en español.

### Touch & Interaction
- **`touch-action: manipulation`** (prevents double-tap zoom delay).
- **`-webkit-tap-highlight-color`** set intencionalmente.
- **`overscroll-behavior: contain`** en modals/drawers/sheets.
- **During drag**: disable text selection, `inert` en elementos arrastrados.
- **`autoFocus` sparingly**: desktop only, single primary input; evitar en mobile.

### Safe Areas & Layout
- **Full-bleed needs `env(safe-area-inset-*)`** para notches.
- **Evitar scrollbars no deseados**: `overflow-x-hidden` en containers.
- **Flex/grid over JS measurement** para layout.

### Dark Mode & Theming
- **`color-scheme: dark`** en `<html>` para dark themes.
- **`<meta name="theme-color">`** coincide con page background.
- **Native `<select>` explicit colors en Windows dark mode**.

### Hydration Safety
- **Inputs con `value` necesitan `onChange`** (o `defaultValue` para uncontrolled).
- **Date/time rendering**: evitar hydration mismatch (server vs client).
- **`suppressHydrationWarning`** solo cuando sea verdaderamente necesario.

### Copywriting (WIG brand)
- Active voice ("Install the CLI", no "The CLI will be installed").
- Numerals para counts ("8 deployments", no "eight").
- Currency consistente: 0 decimales O 2 decimales en un mismo contexto, nunca mezclar.

### Anti-patterns WIG (flag these)
- **`user-scalable=no`** o `maximum-scale=1` — NO permitir.
- **Desktop overscroll no contenido** — contenedores de scroll interno sin `overscroll-contain` permiten scroll del viewport (WIG PR#29, 2026-10-05).
- **`onPaste` con `preventDefault`** — NO permitir.
- **Inline `onClick` navigation** sin `<a>` — usar `<Link>`.
- **`<div>` o `<span>` con click handlers** — usar `<button>`.
- **Imagens sin dimensiones** — siempre `width`+`height`.
- **Large arrays `.map()` sin virtualizacion** — content-visibility/virtua.
- **Form inputs sin labels**.
- **Icon buttons sin `aria-label`**.
- **Hardcoded date/number formats** — usar `Intl.*`.
- **`autoFocus` sin justificacion clara**.
- **Animated GIF when compressed video is suitable** — anti-pattern nuevo WIG (ago 2026). (fuente: https://github.com/vercel-labs/web-interface-guidelines/commit/51af38ae05cb72533cd591a1fd46325a8903baa0)
- **Motion autoplay >5s junto a contenido sin controles pause/stop/hide** (WCAG 2.2.2).
- **Gesture-only action sin alternativa tap/click + keyboard** — anti-pattern nuevo WIG (ago 2026).
- **Media con controles no operables por keyboard / media decorativa expuesta al AT** (falta `aria-hidden`).

## INP — Performance signal

INP (Interaction to Next Paint) reemplazo a FID como Core Web Vital en 2024. **Threshold**: <200ms good, >500ms poor.
Toda interaccion en CryptoDuels (click "Aceptar duelo", abrir wallet, seleccionar tier) debe responder en <200ms al primer paint.
Cross-ref: ver `core-web-vitals` skill para diagnostico y fixes.

## Reglas adicionales Q2 2026 (WIG net-new)

### Comillas tipográficas en UI (WIG PR#28, 2026-08-18)

WIG recomienda usar comillas tipográficas (curly/"smart") `"…"` `'…'` en vez de comillas rectas en copy visible al usuario en la UI. Esto aplica a labels, placeholders, tooltips y mensajes de error.

**Impacto en CryptoDuels**: El copy en español debe usar `"…"` para citas directas y `«…»** para citas dentro de citas (convención RAE es-ES). NUNCA `"texto"` o `'texto'` en el DOM visible. (fuente: https://github.com/vercel-labs/web-interface-guidelines/pull/28)

### Desktop overscroll behavior (WIG PR#29, 2026-10-05)

WIG añade guideline de desktop overscroll: en scroll containers, usar `overscroll-contain` para prevenir el overscroll de scroll nativo de desktop que se propaga al body. En mobile, este efecto es menos relevante (el scroll natural es el esperado), pero mantener consistencia.

**Impacto en CryptoDuels**: Listas de duelos, historial, modals con scroll y drawers deben tener `overscroll-contain` para prevenir overscroll visual que se propaga al body (scroll del viewport). Aplicar a contenedores de scroll interno, no al root.

- **No aplicar en root/layout** — el scroll natural del body debe funcionar.
- **Aplicar a contenedores internos** — `.scroll-container`, modals, drawers, sidebar.

(fuente: https://github.com/vercel-labs/web-interface-guidelines/pull/29)

### Grid y espaciado (8pt/4pt)
- Padding y margin SOLO en múltiplos de 4: `p-1(4px) p-2(8px) p-3(12px) p-4(16px) p-6(24px)`.
- NUNCA valores arbitrarios de espaciado (`p-[13px]`, `mt-[7px]`). Cross-ref: `taste-skill#8pt-grid`.

### Tipografía
- **Tabular numbers** para cifras comparativas (amounts, stats, timers): `font-variant-numeric: tabular-nums` o `font-geist-mono`. Evita el "baile" visual en counters.
- **`text-wrap: balance`** en headings de 1-3 líneas — evita líneas huérfanas. `text-wrap: pretty` para párrafos.
- **Comillas tipográficas** — preferir `"…"` sobre comillas rectas `"..."` en copy visible al usuario (WIG PR#28, 2026-08-18). En es-ES: usar `«…»` para citas dentro de citas.

### Rendering y dark mode
- `color-scheme: dark` en `<html>` para dark themes — alinea scrollbars, inputs nativos y UI del browser. NO solo cambiar colores del body.
- `<meta name="theme-color">` debe coincidir con el background de la página — evita barra del browser de color distinto en móvil.
- **Gradient banding**: evitar `background: linear-gradient(..., black)`. Usar máscaras CSS o `background-image` con curvas de Bezier para fundidos suaves a negro.

### Interacciones
- **`touch-action: manipulation`** en todos los elementos interactivos táctiles — elimina el delay de 300ms por double-tap zoom en iOS.
- **Optimistic updates**: actualizar UI inmediatamente si el éxito es probable, reconciliar en la respuesta del servidor. En fallo: mostrar error + rollback o ventana de Undo.
- **Restaurar scroll position** en back/forward navigation. Aplica a listas de duelos, historial, lobby.
- **Redundant status cues**: NO depender solo del color para comunicar estado (error, éxito, advertencia) — siempre acompañar con icono o texto. Cross-ref: `accessibility`.

### Locale y formatos
- Fechas, horas, números y moneda formateados según el locale del usuario. Usar `Intl.NumberFormat`, `Intl.DateTimeFormat`.
- **USDC amounts** (crítico CryptoDuels): `BigInt → string → Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })`. NUNCA `parseFloat(formatUnits(...)).toFixed(2)`.

### SEO y AI crawlers
- **`htmlLimitedBots`** (Next.js 16): considerar agregar `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended` para bloquear AI training crawlers. Disponible desde Next.js v15.2.0. (fuente: https://nextjs.org/docs/app/api-reference/config/next-config-js/htmlLimitedBots)
- **FAQPage rich results** eliminados por Google (May 2026). JSON-LD sigue util como senal de citacion para AI Overviews. (fuente: https://developers.google.com/search/blog/2025/11/update-on-our-efforts)

### AI Slop Traps (anti-patterns de generación AI)
Patrones que el AI genera por defecto y que NUNCA deben llegar a PR. Cross-ref: `soft-skill#ai-slop-traps`.

| Trap | Síntoma | Fix |
|------|---------|-----|
| shadcn vanilla | `border-neutral-200 rounded-lg bg-card` sin customizar | Customizar con tokens del proyecto |
| Font genérica | Plus Jakarta Sans, Inter como titular | Usar `font-outfit` para headings o justificar alternativa |
| Hex literals | `bg-[#131316]`, `text-[#a1a1aa]` | Token semántico (`bg-background-subtle`) |
| `next lint` | `next lint --fix` en pre-commit o CI | `eslint .` o `biome lint .` (eliminada en Next.js 16) |
| `middleware.ts` | `apps/web/src/middleware.ts` (deprecated) | `apps/web/src/proxy.ts` (nuevo en Next.js 16) |
| `transition: all` | `className="transition-all duration-200"` | Especificar propiedades |
| `ring-1` focus | shadcn default `focus-visible:ring-1` | Cambiar a `ring-2` |
| `h-screen` | Layout wrapper con `h-screen` | `min-h-[100dvh]` |
| Lucide icons | `import { X } from 'lucide-react'` | `import { X } from '@phosphor-icons/react'` |
| `aria-haspopup="false"` | Atributo con valor `false` — ARIA 1.3 UAs ignoran | Eliminar o reemplazar con `aria-expanded` |
| `nameFrom` invalido | `nameFrom="foo"` o valor no en {author,contents,children,none} | Usar solo valores normativos de ARIA 1.3 |
| `start-*` / `end-*` | `start-0`, `end-4` (deprecated Tailwind v4.2.0) | `inset-s-0`, `inset-e-4` (shorthand Tailwind v4.3, logical inset) |
| `data-scroll-behavior` missing | `smooth` scroll global sin `data-scroll-behavior="smooth"` → Next.js 16 ya no override (scroll instant en navigation perdido) | Agregar `data-scroll-behavior="smooth"` al `<html>` si se desea scroll instant SPA. (fuente: https://nextjs.org/docs/app/guides/upgrading/version-16#scroll-behavior-override) |
| GIF animado decorativo | `<img src=".../*.gif">` para demos/loops (grande, sin control motion) | `<video autoplay muted loop playsinline>` + still fallback + `prefers-reduced-motion`. (fuente: https://github.com/vercel-labs/web-interface-guidelines/commit/51af38ae05cb72533cd591a1fd46325a8903baa0) |
| Phosphor sin `Icon` suffix | `import { X } from '@phosphor-icons/react'` (deprecated v2.1.8+) | `import { XIcon } from '@phosphor-icons/react'` | (Phosphor v2.1.8+ barrel deprecation) |
| GSAP `yoyoEase` | `yoyo: true, yoyoEase: true` (deprecated 3.0, eliminado 3.15) | `ease: "easeReverse"` (3.15+) | (GSAP 3.15.x) |

## Tailwind 4.3.x — nuevas utilities y behavioral changes

Note: el devDep `tailwindcss` esta pinned en **4.2.4** (exacto, package.json) pero `@tailwindcss/postcss` es `^4.3.5` y arrastra `tailwindcss@4.3.5` en el lockfile: **el build compila con 4.3.5**. Las utilities de abajo son usables hoy, no migration planning. Sin breaking 4.2→4.3. (fuente: https://tailwindcss.com/docs/upgrade-guide)

| Utility | Que hace | Cuando verificar | Source |
|---------|----------|------------------|--------|
| **CSS nesting** | `&:hover { }` inline sin PostCSS plugin (v4.3) | Reglas hover/active/focus anidadas; no requiere `@layer` extra. v4.3.0. | [Announcement](https://tailwindcss.com/blog/css-nesting) |
| `scroll-fade` / `shimmer` | scroll fading + shimmer utilities (v4.12) | Lists de duelos con scroll infinito, skeletons. v4.12.0. | [PR #11022](https://github.com/shadcn-ui/ui/pull/11022) via [PR #19790](https://github.com/tailwindlabs/tailwindcss/pull/19790) |
| `@container-size` | `@container-size width` activa container queries inline | Componentes responsive que usen container queries en vez de media queries | [PR #18901](https://github.com/tailwindlabs/tailwindcss/pull/18901) |
| `scroll-*` | `scroll-m-*`, `scroll-p-*`, `scroll-smooth`, `scroll-px-*` | Scroll containers con padding/margin interno; verificar `scroll-smooth` en animaciones de scroll | [PR #20018](https://github.com/tailwindlabs/tailwindcss/pull/20018) |
| `scrollbar-*` | `scrollbar-width-*`, `scrollbar-thumb-*`, `scrollbar-track-*`, `scrollbar-gutter-*` | Custom scrollbars, overlay scroll vs inline. v4.3.0. | [PR #19981](https://github.com/tailwindlabs/tailwindcss/pull/19981), [PR #20019](https://github.com/tailwindlabs/tailwindcss/pull/20019), [PR #20018](https://github.com/tailwindlabs/tailwindcss/pull/20018) |
| `zoom-*` | `zoom-50` a `zoom-200` (CSS `zoom` property) | Zoom visual sin afectar layout; verificar que no reemplace `scale()` de forma incorrecta | [PR #20020](https://github.com/tailwindlabs/tailwindcss/pull/20020) |
| `tab-*` | `tab-*` para tab panel styling | Tabs accesibles — verificar `role="tablist"`, `role="tab"`, `aria-selected` | [PR #20022](https://github.com/tailwindlabs/tailwindcss/pull/20022) |
| `@variant` stacked | `@variant dark:&:hover{}` — stacked/compound variants | Reglas complejas con combinaciones de variantes | [PR #19996](https://github.com/tailwindlabs/tailwindcss/pull/19996) |
| `inline-*` / `block-*` | `inline-size`, `min-inline-*`, `max-inline-*`, `block-*`, `min-block-*`, `max-block-*` | Sizing based on inline/block direction (RTL-aware). v4.2.0. | [PR #19612](https://github.com/tailwindlabs/tailwindcss/pull/19612) |
| `font-features-*` | `font-feature-settings` utilities | Activar/desactivar ligaturas, swashes. v4.2.0. | [PR #19623](https://github.com/tailwindlabs/tailwindcss/pull/19623) |
| `mbs-*` / `mbe-*` / `pbs-*` / `pbe-*` | margin/padding-block-start/end, border-block-start/end | Sizing based on block direction (RTL-aware). v4.2.0. | [PR #19601](https://github.com/tailwindlabs/tailwindcss/pull/19601) |

### CSS nesting (v4.3.0 — NEW, ya disponible)

Tailwind 4.3 anade soporte nativo para CSS nesting sin PostCSS plugin. Esto permite escribir reglas anidadas directamente en archivos CSS:

```css
/* ANTES (PostCSS nesting plugin requerido) */
.btn {
  @apply bg-blue-500 text-white;
  &:hover { @apply bg-blue-600; }
  &:focus { @apply ring-2 ring-blue-300; }
}

/* DESPUÉS (v4.3+ — nativo) */
.btn {
  @apply bg-blue-500 text-white;
  &:hover { @apply bg-blue-600; }
  &:focus { @apply ring-2 ring-blue-300; }
}
```

**Impacto en CryptoDuels**: No requiere cambios de configuracion — si ya se anidan reglas en CSS, funcionaran sin plugin adicional. No romperia el estilo en builds existentes. (fuente: https://tailwindcss.com/blog/css-nesting)

### Behavioral changes (Tailwind v4.3.x)

| Cambio | Antes (v4.2.4) | Ahora (v4.3.x) | Impacto |
|--------|----------------|----------------|---------|
| `m-0`, `p-0`, etc. | `calc(var(--spacing) * 0)` | `0` (optimized) | `calc()` eliminado en spacing de cero. No rompe pero simplifica CSS output. |
| Achromatic en oklch | Podía producir hue shifts | No-shift in polar color spaces | Colores grises se mantienen neutros. Mejora consistencia visual. | (v4.3.x)

### Phosphor Icons v2.1.8+ — deprecations

Suffix `Icon` obligatorio. Ver `references/phosphor-icons-deprecations.md`.

### Pre-Commit Checklist

Ver `references/pre-commit-review-checklist.md`.

## axe-core 4.14.0 — delta (2026-10-05)

axe-core es la libreria de auditoria WCAG por defecto para verificar compliance de UI. Los cambios de 4.14.0 son relevantes para la review de CryptoDuels:

- **`label-content-name-mismatch` ahora habilitada por defecto**: el texto visible del elemento debe coincidir con su accessible name. Critico en CryptoDuels para icon buttons (coin flip, dice, HL) y form labels donde el label visual puede no coincidir con el `aria-label` real. (fuente: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0)
- **`target-size` ignora enlaces solapados con mismo destino**: si dos elementos solapados apuntan al mismo URL, no se reportan como violation. Importante para overlay patterns en mobile (boton overlay sobre card de duelo). (fuente: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0)
- **`color-contrast` maneja `none` y exponentes en cadenas de color**: menos falsos positivos con gradientes y colores computados. (fuente: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0)
- **Performance: 20-40% mas rapido** que v4.13. `@axe-core/playwright` ^4.14.0 recomendado en CI para integration con Playwright visual tests. (fuente: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0)

## WAI-ARIA 1.3 — nota importante

**NO existe WAI-ARIA 1.4**. La ultima version es Working Draft 2026-06-04 (4 Jun 2026). No hay roadmap publico para 1.4. Todas las features de ARIA 1.3 listadas en este documento (nameFrom, ARIANotifyMixin, etc.) son definitivas para este release — no se reemplazaran en una supuesta "1.4". (fuente: https://www.w3.org/WAI/ARIA/apg/about/change-history/)

### Patron deprecated: Collapsible Listbox

El patron "Collapsible Listbox" de ARIA APG esta **deprecated**. El reemplazo es el ejemplo **combobox select-only** de ARIA 1.2. Si se encuentra codigo usando listbox collapsible, migrar a combobox select-only. (fuente: https://www.w3.org/WAI/ARIA/apg/about/change-history/)

## Material de referencia

`references/component-architecture.md`, `references/design-tokens.md`, `references/theming-architecture.md`.
