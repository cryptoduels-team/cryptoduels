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
  argument-hint: <file-or-pattern>
---

> Verificado: 2026-05-02 (Vercel WIG instalable como agent skill desde 2026-01-12; WCAG 3.0 March 2026 Working Draft — todavia anos de WCAG 2.2 AA legal)

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/component-architecture.md` — load only when reviewing or designing component architecture patterns
> - `references/design-tokens.md` — load only when working with design tokens or theming
> - `references/theming-architecture.md` — load only when designing or auditing the theming system
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Web Interface Guidelines

Review files for compliance con Web Interface Guidelines (Vercel WIG + WCAG 2.2 AA + WIG 2026 deltas). Las reglas core estan inlineadas abajo; para el set completo, hacer WebFetch del source URL.

## Estado de los estandares (2026-05)

| Estandar | Version vigente | Status | Que aplicar |
|----------|----------------|--------|-------------|
| **WCAG 2.2** | Recommendation (Oct 2023) | Legal AA en EU/USA | OBLIGATORIO — usar como baseline |
| **WCAG 3.0** | Working Draft (Mar 2026, 174 requirements) | Borrador — final ~2028-2030 | Watch-only, no migrar |
| **Vercel WIG** | Living spec, agent skill (Jan 2026) | Activo | Aplicar todas las reglas |
| **Apple HIG / Liquid Glass** | iOS 26 (WWDC 2025) | WWDC 2026 anadira intensity slider + dev customization | Inspiracion para web, no estandar |
| **Material 3 Expressive** | May 2025 (Android 16, QPR1 Sep 2025) | Mostly rolled out Dec 2025 | Conceptos aplicables (motion physics, shape morphing) |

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
- **Animation preference order**: CSS > Web Animations API > JS libs (Framer Motion, GSAP). GPU-accelerated only (`transform`, `opacity`).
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

WCAG 2.2 (Recommendation Oct 2023) anadio 9 criterios sobre 2.1. Los 3 mas relevantes para review:

| Criterio | Nivel | Que verificar |
|----------|-------|---------------|
| **2.4.11 Focus Not Obscured** | AA | Sticky headers/modals/banners no tapan el elemento focuseado |
| **2.5.7 Dragging Movements** | AA | Toda accion con drag tiene alternativa single-pointer (click, tap). Aplica a sliders, drag-to-reorder, swipe gestures |
| **2.5.8 Target Size (Minimum)** | AA | Targets >= 24x24 CSS px (excepciones: inline en texto, default UA, esencial) |

## Vercel WIG — reglas adicionales (Jan 2026 agent skill)

Mas alla de las 10 core, WIG enfatiza:

### Accesibilidad
- **Keyboard works everywhere**: todos los flujos operables con teclado, siguen WAI-ARIA Authoring Patterns.
- **Async updates announced**: usar `aria-live="polite"` para toasts y validacion inline.
- **Locale-aware shortcuts**: internacionalizar atajos de teclado (no QWERTY-only).

### Forms
- **Enter submits**: cuando un text input esta focuseado, Enter submit si es el unico control. Si hay varios, aplica al ultimo.
- **Textarea**: Cmd/Ctrl+Enter submit; Enter inserta newline.
- **Labels everywhere**: cada control con `<label>` o asociado a uno (assistive tech).

### Copywriting (WIG brand)
- Active voice ("Install the CLI", no "The CLI will be installed").
- Numerals para counts ("8 deployments", no "eight").
- Currency consistente: 0 decimales O 2 decimales en un mismo contexto, nunca mezclar.

## INP — Performance signal

INP (Interaction to Next Paint) reemplazo a FID como Core Web Vital en 2024. **Threshold**: <200ms good, >500ms poor.
Toda interaccion en CryptoDuels (click "Apostar"... NO, "Aceptar duelo", abrir wallet, seleccionar tier) debe responder en <200ms al primer paint.
Cross-ref: ver `core-web-vitals` skill para diagnostico y fixes.

## Guidelines Source (set completo, fresh)

WIG es living spec — fetch antes de cada review serio:

```
https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md
```

```bash
# Instalable como agent skill (oficial Vercel, desde Jan 2026)
curl -fsSL https://vercel.com/design/guidelines/install | bash
```

Use WebFetch para obtener las reglas mas recientes.

## How It Works

1. Aplicar las 10 reglas core + WCAG 2.2 nuevos + WIG adicionales como checklist
2. Opcionalmente, fetch del source URL para reglas adicionales
3. Read the specified files (or prompt user for files/pattern)
4. Check against all rules + INP impact
5. Output findings en formato terse `file:line` con criterio violado (ej. `WCAG 2.5.8`, `WIG-focus-visible`)

## Usage

When a user provides a file or pattern argument:
1. Read the specified files
2. Apply rules above + fetched WIG if available
3. Output findings using terse `file:line:rule` format

If no files specified, ask the user which files to review.

## CryptoDuels Convention Checklist

Adicional a las reglas core, verificar en cada review:

| Convencion | Correcto | Incorrecto |
|------------|----------|------------|
| Icons | `@phosphor-icons/react` (Light) | `lucide-react`, FontAwesome, Material |
| Toasts | `sileo` / Sileo (con `aria-live="polite"`) | `sonner`, `react-toastify`, `react-hot-toast` |
| Layout height | `min-h-[100dvh]` | `h-screen` (iOS Safari bug) |
| Input mobile | `font-size >= 16px` | <16px (causa auto-zoom iOS) |
| Touch targets | 44x44 mobile / 24x24 min desktop | <24px sin padding hit-area |
| Fonts | `font-outfit` (headings), `font-geist-sans` (body), `font-geist-mono` (code) | Otros fonts sin justificacion |
| Imports | Importar desde archivo fuente directo | Barrel imports (`from '@/components'`) |
| USDC | `BigInt`, `formatUnits`/`parseUnits` de viem, 6 decimales | `parseFloat`, `toFixed`, `Number()` |
| Lenguaje P2P | "duel/challenge/entry fee/prize pool" | "bet/gamble/wager/casino" |
| Colors | Tokens (`bg-background-subtle`) | Hex literales (`bg-[#131316]`) |
| Submit buttons | Idempotency key + spinner durante in-flight | Disable instantaneo sin idempotency |

## Contexto CryptoDuels — areas criticas de review

| Area | Reglas que pesan mas |
|------|---------------------|
| **Lobby** (lista de duelos) | Touch targets 44px (mobile gaming), `aria-live` para nuevos duelos, scroll indicators, focus visible en cards |
| **Duel** (durante partida) | Feedback <100ms en cada accion, animations interruptibles, prefers-reduced-motion para coin flip/dice, INP <200ms |
| **Wallet** (deposit/withdraw) | Form: Enter submit, idempotency key en tx, labels en cada input, USDC formato correcto |
| **Landing** | Hover NO es descubrimiento (CTAs visibles), copy active voice, numerals para stats, contraste 4.5:1 en hero text |
| **Modals** (Tanto, confirmation) | Focus trap, focus return on close, no obscured focus, escape key cierra |

## Cross-References

| Skill | Relacion | Cuando leer |
|-------|----------|-------------|
| `accessibility` | WCAG 2.2 deep-dive (criterios completos, fixes, screen-reader testing) | Auditoria a11y completa |
| `core-web-vitals` | INP diagnostico y optimizacion para Next.js 16 | Review con problemas de interactividad |
| `tailwind-v4-shadcn` | Design tokens, variantes CVA, componentes shadcn | Implementar los fixes del review |
| `framer-motion-game-animations` | Animaciones — `prefers-reduced-motion`, interruptible | Review de componentes animados |
| `gsap-react` | GSAP en landing — animation preference order WIG | Review landing animations |
| `sileo-toast-notifications` | Toast con `aria-live` polite | Reemplazar Sonner/otros toasts |
| `landing-page-patterns` | Patrones visuales especificos de la landing | Review de marketing pages |
| `frontend-web3` | Componentes Web3: wallet, USDC, aprobaciones | Review de componentes de wallet/duel |
| `qa-visual` | Visual QA con agent-browser para verificar fixes | Tras aplicar correcciones |
