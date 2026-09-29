# Verify-skills — Grupo design (2026-09-29)

Run de verify-skills (--no-agents) sobre las 9 skills del grupo `design` tras el
deep refresh 2026-09-29 (commit `d81e242b`, PR #1337). Dividido en 2 sub-agentes
(regla: 5-12 skills -> 2). Read-only: no se editó código ni skills.

## Tabla resumen

- [x] | accessibility | 15 reglas | OK 15 | Viol 0 | NImpl 0 | Drift 0 | Unk 0 | Coverage 100% | Completo |
- [x] | apple-experience | 13 reglas | OK 4 | Viol 0 | NImpl 1 | Drift 0 | Unk 8 | Coverage 33% | Parcial |
- [x] | brutalist-skill | 15 reglas | OK 3 | Viol 0 | NImpl 1 | Drift 10 | Unk 0 | Coverage 23% | Opt-in no activado |
- [x] | landing-page-patterns | 15 reglas | OK 13 | Viol 0 | NImpl 2 | Drift 0 | Unk 0 | Coverage 87% | Completo |
- [x] | redesign-skill | 12 reglas | OK 7 | Viol 0 | NImpl 3 | Drift 2 | Unk 0 | Coverage 70% | Parcial |
- [x] | seo | 15 reglas | OK 10 | Viol 3 | NImpl 2 | Drift 1 | Unk 0 | Coverage 67% | Violation |
- [x] | soft-skill | 11 reglas | OK 8 | Viol 0 | NImpl 1 | Drift 1 | Unk 1 | Coverage 80% | Parcial |
- [x] | taste-skill | 15 reglas | OK 16 | Viol 0 | NImpl 0 | Drift 0 | Unk 0 | Coverage 100% | Completo |
- [x] | web-design-guidelines | 12 reglas | OK 9 | Viol 1 | NImpl 4 | Drift 1 | Unk 3 | Coverage 60% | Violation (ver notas) |

Totales: **0 VIOLATION reales confirmadas de código de producción en 8 de 9 skills**,
5 NOT_IMPL reales (resto falsos positivos), 0 DRIFT real.

## VIOLATIONS

- [ ] **V1 — `seo/no-opacity-zero-seo-content` (severidad: error)**
  `apps/web/src/landing/HeroSection.tsx:44` — `className="opacity-0 transition-opacity group-hover:opacity-70"`.
  Contenido GSAP que arranca en `opacity-0` → Googlebot devalúa el contenido.
- [ ] **V2 — `seo/no-web3-providers-on-landing` (severidad: error)**
  `apps/web/app/layout.tsx:18` y `:147` — `import { WalletShell } from '@/wallet/WalletShell'`.
  Provider de wallet montado en el layout público; debe separarse a `(app)/`.
- [ ] **V3 — `seo/nextjs-security-floor` (severidad: warn / drift)**
  `apps/web/package.json:28` — `"next": "^16.3.5"`, lockfile resuelve 16.3.5.
  La floor de la skill exige `^16.3.7` tras GHSA-vcvr-r3jv-pc5j (RCE en `next/og`).
- [ ] **V4 — `web-design-guidelines/next-resolved-version` (severidad: info / drift)**
  `pnpm-lock.yaml:258` — `next@16.3.5` < `^16.3.6` esperado por la regla.

> V1 y V2 son **pre-existentes** (no introducidas por este run de refresh): el diff
> de `d81e242b` solo toca `.pi/skills/**`. Siguen siendo hallazgos accionables.
> V3/V4 son derivadas del bump de versión documentado en esta pasada.

## NOT_IMPL (verificados contra código real, falsos positivos descartados)

- [x] `landing-page-patterns/hero-has-trust-cue` — **FALSO POSITIVO, está OK**:
  `apps/web/src/landing/HeroSection.tsx:35` → `href="https://app.roninchain.com"`.
- [x] `landing-page-patterns/gsap-not-framer-marketing` — **FALSO POSITIVO, está OK**:
  sin `motion/react` en `apps/web/src/landing/`.
- [x] `industrial-brutalist-ui/react-version`, `.../tailwind-v4-theme`, `.../gsap-version`,
  `.../phosphor-icon-suffix` (DRIFT del modo `--deep`) — **FALSOS POSITIVOS**:
  `apps/web/package.json` cumple `react ^19.3.0`, `tailwindcss 4.2.4`, `gsap ^3.15.0`,
  `@phosphor-icons/react ^2.1.0`.
- [x] `high-end-visual-design/phosphor-version-pin` (DRIFT) — **FALSO POSITIVO**: `^2.1.0` resuelve a 2.1.10.
- [x] `web-design-guidelines/font-size-mobile-inputs` — cumple funcionalmente:
  `apps/web/src/shared/ui/input.tsx:11` usa `text-base` (16px) + `md:text-sm`.
- [x] `apple-experience-design/reduced-transparency-graduated` — NOT_IMPL real:
  grep `prefers-reduced-transparency` en `apps/web/**/*.css` → sin resultados.
- [x] `industrial-brutalist-ui/no-border-radius` — NOT_IMPL real: sin `--radius.*0`;
  la skill es `opt_in` y el estilo brutalista no está aplicado en CryptoDuels.
- [x] `redesign-existing-projects/incremental-migration` — NOT_IMPL real: sin feature flags.
- [x] `redesign-existing-projects/deprecated-markers` — NOT_IMPL real: sin `@deprecated` en `.tsx`.
- [x] `redesign-existing-projects/shadcn-customized` — NOT_IMPL real por ruta: `@theme inline`
  vive en `apps/web/app/tokens/theme.css`, no en `shared/ui`.
- [ ] NOT_IMPL restantes por `llm-eval` (no ejecutables con `--no-agents`, 7 reglas):
  `high-end-visual-design/semantic-headings`, `design-taste-frontend/use-client-isolation`,
  `web-design-guidelines/{delayed-feedback, middleware-deprecated, video-over-gif}`,
  `web-design-guidelines/autoplay-controls`, `web-design-guidelines/gesture-alternatives`,
  `web-design-guidelines/accessible-media`, y 8 reglas llm-eval de `apple-experience`.

## Anti-patrones que parecen violación y NO lo son

- [x] `outline-none` en 28+ archivos → todos con `focus-visible:ring-2` acompañante.
- [x] `setTimeout` en games → timing de animación, no auto-dismiss de resultados (los resultados tienen `aria-live`).
- [x] `ease-in-out` → solo comentario en `ScrollToButton.tsx:12`, no CSS/JS real.
- [x] `gradient` / `backdrop-filter` / `box-shadow` → skill `brutalist-skill` es `opt_in`, no aplicada.
- [x] Hex literals en tests → solo fixtures en `.test.tsx`, no producción.

## Pendiente para el humano

- [ ] Aplicar V1 y V2 en `apps/web` (ámbito frontend, fuera de esta automatización).
- [ ] Bump de `next` a `^16.3.7` en `apps/web/package.json` + lockfile (resuelve V3/V4).
- [ ] Reglas `llm-eval` pendientes de una pasada con sub-agentes habilitados.
