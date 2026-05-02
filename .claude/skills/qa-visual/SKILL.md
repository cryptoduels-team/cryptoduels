---
name: qa-visual
description: Visual QA testing using agent-browser — smoke checks, responsive, a11y, Web3 UI verification
version: 1.1.0
trigger: "cuando hagas QA visual, smoke testing, o verificacion de UI antes de ship"
scope: frontend
auto_invoke:
  - "verificar UI antes de ship"
  - "smoke test de paginas"
  - "QA visual del frontend"
allowed-tools: Bash, Read, Glob, Grep, Agent, TodoWrite
metadata:
  filePattern: null
  bashPattern:
    - "agent-browser"
    - "qa-visual"
  priority: 70
cross-references:
  - enterprise-review
  - ship
  - agent-browser
  - agent-browser-verify
---

> Verificado: 2026-05-02. agent-browser 0.26.0 (npm), Rust CLI 100% nativo con dashboard embebido (rust-embed, no requiere `dashboard install`). axe-core 4.11.3 cubre WCAG 2.0/2.1/2.2 A/AA/AAA, ~57% de issues automaticamente, 0 falsos positivos. Chrome CDP `Page.captureScreenshot` con `captureBeyondViewport` requiere control explicito (gotcha 2026-01: si se hardcodea a `true` rompe captura de viewport). agent-browser sigue como herramienta preferida para QA visual en CryptoDuels (CLAUDE.md, CDP 9222).

# QA Visual

Visual QA testing skill using `agent-browser` CLI for automated browser-based verification.

## Tiers

| Tier | Scope | Duration | Trigger |
|------|-------|----------|---------|
| Quick | Smoke: page loads, console clean, key UI visible | 1-2 min | `/qa-visual quick` or auto after dev server |
| Standard | Quick + responsive + a11y + interactions | 5-10 min | `/qa-visual` (default) |
| Exhaustive | All pages + edge states + error states + full a11y | 15-20 min | `/qa-visual exhaustive` |

## Prerequisites

- Dev server running (do NOT auto-start — verify with user)
- `agent-browser` CLI available (>= 0.26.0; `pnpm add -g agent-browser`, NEVER `npm i -g`)
- Chrome corriendo en CDP 9222 (preferencia del director, ver `feedback_use_agent_browser`)
- Para Web3 checks: app debe tener mock/demo mode (wallet extensions no se pueden automatizar)
- Opcional: `agent-browser doctor` para diagnostico one-shot (env, Chrome, daemons, providers, network)

## Phase 1: Initialize

1. Confirm dev server URL with user (default: `http://localhost:3000`)
2. `agent-browser open {url}` (conecta a Chrome existente en CDP 9222 — NEVER abrir nueva ventana ni Playwright)
3. Verificar que la pagina carga sin crash
4. Opcional: `agent-browser doctor` si es la primera ejecucion del dia (valida env, daemons, providers)

## Phase 2: Orient

1. `agent-browser snapshot` — accessibility tree compacto con refs `@e1`, `@e2` (~200-400 tokens vs ~3-5k del DOM completo)
2. Para iconos/canvas/visual no capturable por a11y tree: `agent-browser screenshot --annotate` (cachea refs para interaccion inmediata)
3. Para divs interactivos (onclick, cursor:pointer) no detectables por a11y tree estandar: `agent-browser snapshot -C/--cursor`
4. Check browser console for errors/warnings
5. Identify all navigable links/routes
6. Detect framework (Next.js 16.2, React 19)
7. Note: record baseline state for comparison

### Comandos clave (agent-browser >= 0.26.0)

| Comando | Uso |
|---------|-----|
| `agent-browser snapshot` | A11y tree compacto con refs `@eN` |
| `agent-browser snapshot -C` | Incluye cursor-interactive (divs con onclick) |
| `agent-browser screenshot --annotate` | Screenshot + refs cacheadas para clicks |
| `agent-browser doctor` | Diagnostico one-shot (env, Chrome, daemons, providers) |
| `agent-browser dashboard` | Dashboard embebido en el binario (puerto 4848 por default) |
| `agent-browser tab new --label lobby` | Tab con label memorable (intercambiable con `t1`, `t2`) |
| `agent-browser --content-boundaries` | Marca delimitadores en output (defensa prompt injection) |
| `agent-browser --allowed-domains *.cryptoduels.team` | Allowlist de dominios (CryptoDuels mainnet/testnet) |

## Phase 3: Explore (per page)

For each discovered page:

### Visual Check

- Layout renders correctly (no overflow, no hidden content)
- Typography hierarchy clear (headings, body, mono for code/IDs)
- Dark mode renders correctly (if applicable)
- No broken images or missing assets

### Interactive Check

- Buttons/links respond to clicks
- Forms accept input, show validation
- Modals/sheets open and close
- Navigation works between pages

### Console Check

- No uncaught errors
- No React hydration mismatches
- No 404 resource loads
- Warnings categorized (critical vs informational)

### Responsive Check (Standard+)

- Mobile (375px): layout stacks, nav collapses
- Tablet (768px): appropriate breakpoints
- Desktop (1280px): full layout
- Check `min-h-[100dvh]` usage (not `h-screen`)

### A11y Check (Standard+)

- Semantic HTML (headings, nav, main, footer)
- ARIA roles on interactive elements
- Focus management (tab order, focus rings)
- Color contrast WCAG 2.2 AA: 4.5:1 texto normal / 3:1 texto grande / 3:1 UI components y graficos
- Skip links present
- WCAG 2.2 nuevos criterios cubiertos por axe-core 4.11.3:
  - **2.4.11 Focus Not Obscured (Min)**: el focus ring no debe quedar tapado por sticky headers/modales — critico en lobby con sticky nav
  - **2.5.7 Dragging Movements**: toda accion de drag debe tener alternativa single-pointer — relevante si hay sliders de tier o reorder
  - **2.5.8 Target Size (Min)**: 24x24 CSS px minimo — verificar botones de juego en mobile (375px)
- Inyeccion de axe-core via agent-browser:
  - `agent-browser exec "axe.run().then(r => r.violations)"` (require axe-core en window o inyectar via `--script`)
  - axe detecta automaticamente ~57% de issues WCAG, 0 falsos positivos
- Referencia normativa: WCAG 2.0/2.1/2.2 A/AA/AAA, Section 508, EN 301 549, RGAA, ADA

## Phase 4: Web3 Checks (CryptoDuels-specific)

Visual-only — no se puede interactuar con extensiones de wallet reales (MetaMask, Ronin Wallet). Para Tanto Widget/Waypoint usar mock/demo mode.

### Pantallas clave a verificar

| Pantalla | Foco visual |
|----------|-------------|
| **Landing** (`/`) | Hero con GSAP ScrollTrigger sin lag, CTAs claros, no jank en scroll |
| **Lobby** (`/lobby`) | Listado de duelos por tier, contador de activos, sticky nav no obscurece focus |
| **Duel screen** (`/duel/[id]`) | Animacion del juego (coin flip, dice, etc), prize pool, tier visible |
| **Wallet flow** | "Conectar Wallet" -> tanto-widget modal renderiza, sin layout shift |
| **Deposit/Withdraw** | Formularios de USDC, exact approval (no unlimited), 2-step visible |

### Checks visuales

| Check | What to verify |
|-------|---------------|
| Wallet button | "Conectar wallet" visible y estilado (sin title case en espanol) |
| USDC formatting | Decimales 6, formato `1.000000 USDC` o `1.00 USDC` para display |
| Tier display | Tiers (Bronze/Silver/Gold/etc) renderizan con entry fee correcto |
| Prize pool | `2 * entryAmount - fee` calculado y visible antes del duelo |
| Animations | Framer Motion 12 dispara animaciones (no stuck), GSAP solo en landing |
| Icons | Phosphor (Light) renderiza — NO Lucide, NO FontAwesome |
| Toasts | Sileo toast (spring + gooey SVG) — NO Sonner, NO react-hot-toast |
| Viewport | `min-h-[100dvh]` usado (NO `h-screen`) — fix iOS Safari |
| Mobile gaming | 375px: tap targets >= 44px (Apple HIG) o >= 24px (WCAG 2.5.8 min) |
| Language | UI en espanol RAE (sin title case), identificadores en ingles |
| Terminology | "Duelo/Desafio/Cuota de entrada/Bote" — NEVER "apuesta/casino/gamble/wager" |
| RNS display | `.ron` names en lobby/duel screens (no addresses truncadas si hay nombre) |
| Tokens CSS | Cero hex literales (`bg-[#131316]`); todo via tokens (`bg-background-subtle`) |

## Phase 5: Health Score

Calculate weighted score:

| Category | Weight | Scoring |
|----------|--------|---------|
| Console Errors | 15% | 100 = clean, -20 per error, -5 per warning |
| Broken Links | 10% | 100 = all work, -25 per broken |
| Visual Integrity | 10% | 100 = pixel-perfect, -10 per layout issue |
| Functionality | 20% | 100 = all interactions work, -15 per failure |
| UX Flow | 15% | 100 = intuitive nav, -10 per confusing path |
| Performance | 10% | 100 = instant, -5 per slow load (>2s) |
| Content | 5% | 100 = no typos/wrong text, -10 per issue |
| Accessibility | 15% | 100 = full a11y, -10 per violation |

### Score Interpretation

| Score | Status | Action |
|-------|--------|--------|
| 90-100 | EXCELLENT | Ship-ready |
| 75-89 | GOOD | Minor fixes recommended |
| 50-74 | NEEDS WORK | Fix before shipping |
| <50 | BLOCKED | Critical issues must be resolved |

## Phase 6: Fix Loop (Standard + Exhaustive only)

For each issue found:

1. **Locate** — Identify the source file and line
2. **Classify** — Use Fix-First table from `enterprise-review`:
   - AUTO-FIX: apply silently
   - ASK: report to user
3. **Fix** — Apply the fix
4. **Verify** — Wait for HMR, re-check in browser
5. **Loop** — Next issue until all AUTO-FIX items resolved

## Phase 7: Report

### Quick Tier Report

```
QA Visual: Quick Smoke — {URL}
Score: {N}/100 ({STATUS})
Console: {N errors, N warnings}
Pages checked: {list}
Issues: {count} ({count} auto-fixed)
```

### Standard/Exhaustive Report

```
+====================================================================+
|                      QA VISUAL REPORT                               |
+====================================================================+
| URL: {url}          | Tier: {tier}        | Date: {date}           |
| Score: {N}/100      | Status: {STATUS}    | Duration: {time}       |
+--------------------------------------------------------------------+
| Category          | Score | Issues                                  |
|-------------------|-------|-----------------------------------------|
| Console           | {N}   | {summary}                               |
| Links             | {N}   | {summary}                               |
| Visual            | {N}   | {summary}                               |
| Functionality     | {N}   | {summary}                               |
| UX                | {N}   | {summary}                               |
| Performance       | {N}   | {summary}                               |
| Content           | {N}   | {summary}                               |
| Accessibility     | {N}   | {summary}                               |
+--------------------------------------------------------------------+
| Web3 Checks       | {PASS/WARN}                                    |
+--------------------------------------------------------------------+
| Auto-fixed: {N}   | Reported: {N}       | Remaining: {N}          |
+====================================================================+
```

## Limitations

- **No interaccion con wallet extensions** (MetaMask, Ronin Wallet) — solo checks visuales
- **No testea conexiones WebSocket reales** — mock data o estado estatico
- **Requiere headed mode** para verificacion visual (`--headed` flag)
- **No bypassa auth walls** salvo que la app tenga demo/mock mode
- **HMR verification** depende de la responsividad del dev server

### Gotchas 2026

- **Chrome CDP `Page.captureScreenshot`**: el flag `captureBeyondViewport` NO debe estar hardcoded a `true` — sin esto, screenshots viewport-only capturan toda la pagina. agent-browser >= 0.26.0 lo maneja correctamente, pero si se usa CDP raw, ajustar segun `fullPage` flag (issue conocido enero 2026).
- **Annotated screenshots cachean refs**: las refs `@eN` solo son validas hasta el siguiente snapshot/screenshot. Si la pagina cambia (HMR, navigate, click), refrescar antes de interactuar.
- **Local file access**: para validar PDFs/HTML locales (e.g. previews offline), usar `--allow-file-access` (no aplica al MVP, util para futura PWA).
- **Domain allowlist es bare-domain inclusive**: `*.cryptoduels.team` matchea tambien `cryptoduels.team` sin subdominio (no requiere ambas reglas).

## Integration

- **enterprise-review**: QA Visual runs AFTER code review, BEFORE ship
- **ship**: Ship pipeline checks QA Visual results if available
- **Fix-First**: Shares the same classification table as enterprise-review
