# web-design-guidelines — material de referencia

## Pre-Commit Review Checklist

Ejecutar antes de cada PR que toque UI. Si algún item falla → NO mergear sin fix. Anti-pattern: enviar PR sin pasar este checklist. Recomendar `react-doctor` skill (score floor 100).

- [ ] No hay `transition: all` — las transiciones especifican propiedades
- [ ] No hay `h-screen` — layouts usan `min-h-[100dvh]`
- [ ] No hay hex literals (`bg-[#...]`, `text-[#...]`) — solo tokens semánticos
- [ ] No hay `ring-1` en focus rings de shadcn — debe ser `ring-2`
- [ ] No hay imports de `lucide-react` o FontAwesome — solo `@phosphor-icons/react` (Light)
- [ ] No hay barrel imports (`from '@/components'`) — import directo desde archivo fuente
- [ ] Inputs en mobile tienen `font-size >= 16px` (previene auto-zoom iOS)
- [ ] Touch targets: 44×44px en mobile, 24×24px mínimo en desktop
- [ ] Amounts de USDC usan `BigInt + Intl.NumberFormat` (NUNCA `parseFloat` + `toFixed`)
- [ ] Lenguaje P2P verificado: cero usos de "bet", "gamble", "wager", "casino"
- [ ] Colores en modo oscuro verificados (no solo en light) — paridad dark mode
- [ ] Elementos interactivos tienen label accesible (`aria-label` o `<label>`)
- [ ] Formularios: Enter submits, labels en cada input, idempotency key en TXs
- [ ] Animaciones respetan `prefers-reduced-motion`
- [ ] INP estimado <200ms para las interacciones más frecuentes del flow
- [ ] `aria-haspopup` sin valor `false` — usar `aria-expanded` donde aplique (ARIA 1.3 ED)
- [ ] `aria-atomic` declarado explicitamente en live regions (ARIA 1.3 ED)
- [ ] `aria-errormessage` compatible con IDREF multi-valued (ARIA 1.3 ED)
- [ ] Inputs tienen `autocomplete` y `inputmode` donde aplique (emails, tel, etc.)
- [ ] No hay `onPaste` con `preventDefault` — WIG anti-pattern
- [ ] No hay `user-scalable=no` ni `maximum-scale=1` — WIG anti-pattern
- [ ] No hay `getBoundingClientRect`, `offsetHeight`, `offsetWidth` en render — WIG performance
- [ ] Listas >50 items usan virtualizacion o `content-visibility: auto` — WIG performance
- [ ] `<img>` tienen `width` y `height` explicitos — CLS prevention
- [ ] Placeholder de inputs termina con `…` y muestran patron de ejemplo
- [ ] `translate="no"` en brand names, code tokens, identifiers
- [ ] `spellCheck={false}` en emails, codes, usernames
- [ ] Deep-linking de stateful UI en query params (filters, tabs, pagination)
- [ ] No se usa `next lint` (comando eliminado en Next.js 16) — usar `eslint` o `biome lint` directamente
- [ ] `middleware.ts` no se usa para logica nueva — preferir `proxy.ts` (Next.js 16 deprecated)
- [ ] `nameFrom` usa solo valores {author,contents,children,none} si se usa (ARIA 1.3 ED)
- [ ] Live regions con `role="status"` + `aria-live` no violan Permissions Policy (ARIA 1.3 ARIANotifyMixin)
- [ ] Autoplay: solo loops muteados no-esenciales; motion >5s junto a contenido tiene control pause/stop/hide (WIG ago 2026)
- [ ] Loops decorativos muteados se detienen bajo `prefers-reduced-motion`; sin GIFs animados donde video comprimido basta (WIG ago 2026)
- [ ] Drag/swipe/pinch/path tienen alternativa tap/click + keyboard salvo gesto esencial (WIG ago 2026)
- [ ] Media informative con captions/transcripcion/descripcion; controles keyboard-operable; media decorativa `aria-hidden` (WIG ago 2026)

## Guidelines Source (set completo, fresh)

WIG es living spec — fetch antes de cada review serio:

```
https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md
```

```bash
# Instalable como agent skill — forma oficial actual (el curl installer fue removido del README el 18-08-2026)
npx skills add https://github.com/vercel-labs/agent-skills --skill web-design-guidelines
```

(fuente: https://github.com/vercel-labs/web-interface-guidelines/commit/51af38ae05cb72533cd591a1fd46325a8903baa0)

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
| **Landing media / hero** (video, loops GSAP) | Autoplay solo muted no-esencial; >5s requiere pause/stop/hide; `prefers-reduced-motion` detiene loops; MP4 `<picture>` con still fallback en vez de GIF; decorativa `aria-hidden` |
| **Modals** (Tanto, confirmation) | Focus trap, focus return on close, no obscured focus, escape key cierra |

## Cross-References

| Skill | Relacion | Cuando leer |
|-------|----------|-------------|
| `accessibility` | WCAG 2.2 deep-dive, `ring-2` fix, shadcn v4 Base UI changes, Radix Select bug #10074, screen-reader testing | Auditoria a11y completa |
| `taste-skill` | 8pt/4pt grid, `transition: all` ban, 4-surface dark elevation, motion token system | Review de motion y spacing |
| `soft-skill` | AI Slop traps tabla, Plus Jakarta Sans anti-pattern, shadcn vanilla detection | Review de code generado por AI |
| `apple-experience` | `motion/react` v12 rebrand (antes Framer Motion), physics-based animations | Review de animaciones |
| `core-web-vitals` | INP diagnostico y optimizacion para Next.js 16 | Review con problemas de interactividad |
| `tailwind-v4-shadcn` | Design tokens, variantes CVA, componentes shadcn | Implementar los fixes del review |
| `framer-motion-game-animations` | `prefers-reduced-motion`, animaciones interruptibles en juegos | Review de componentes animados |
| `gsap-react` | GSAP en landing — animation preference order WIG | Review landing animations |
| `sileo-toast-notifications` | Toast con `aria-live="polite"` | Reemplazar Sonner/otros toasts |
| `landing-page-patterns` | Patrones visuales especificos de la landing | Review de marketing pages |
| `frontend-web3` | Componentes Web3: wallet, USDC BigInt, aprobaciones exact | Review de componentes de wallet/duel |
| `react-doctor` | Score floor 100 — ejecutar antes de PR como gate de calidad | Pre-merge quality gate |
| `qa-visual` | Visual QA con agent-browser para verificar fixes | Tras aplicar correcciones |
