# accessibility — material de referencia

## Testing

### Automatizado

```bash
# Lighthouse (smoke test rápido)
npx lighthouse https://localhost:3000 --only-categories=accessibility

# axe-core CLI
npx @axe-core/cli https://localhost:3000

# vitest-axe (unit tests — React 19 compatible)
# NOTA: @axe-core/react NO soporta React 18+. Usar vitest-axe.
# NOTA: NO usar happy-dom (bug Node.prototype.isConnected) — usar jsdom o browser mode
pnpm add -D vitest-axe

# Biome 2.5 a11y lint
pnpm exec biome check apps/web --only=a11y
```

**vitest-axe** (patrón recomendado para unit tests):
```ts
import { render } from '@testing-library/react'
import { axe } from 'vitest-axe'
import { DepositDialog } from './DepositDialog'

it('DepositDialog is accessible', async () => {
  const { container } = render(<DepositDialog open onOpenChange={() => {}} />)
  expect(await axe(container)).toHaveNoViolations()
})
```

**axe-core 4.14.1 (2026-11-16) — version de referencia del repo** (`@axe-core/playwright ^4.14.0` en
`apps/web`, rango `~4.14.0` que resuelve 4.14.1 al reinstalar):
- Gate actual en CI: `apps/web/e2e/accessibility.spec.ts` — landing + lobby con tags
  `wcag2a/wcag2aa/wcag21a/wcag21aa` y `page.emulateMedia({ reducedMotion: 'reduce' })` (los
  entrance tweens de GSAP/motion se congelarían a mitad de escaneo sin esto). Extender el gate a
  game/duel/wallet flows (requiere auth SIWE en e2e) es el follow-up natural.
- 4.14.1: solo bug fixes. `meta-viewport-scale` ahora reporta `user-scalable`/`maximum-scale`
  inválidos; los elementos `position: absolute`/`fixed` se colocan bien al calcular qué tapa qué,
  así que `color-contrast` y `target-size` pueden moverse **en cualquier dirección**; menos falsos
  positivos en `empty-table-header`, `link-in-text-block`, `target-size` y `aria-valid-attr-value`
  (`aria-controls`). Source: https://github.com/dequelabs/axe-core/releases/tag/v4.14.1
- 4.14.0: mejor manejo de `none`/exponentes en cadenas de color, `label-content-name-mismatch`.
  Source: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0
- 4.13.0: **Element Internals** habilitado por defecto, `aria-actions` permitido, roles
  `sectionheader`/`sectionfooter`, 10 falsos positivos cerrados. La release advierte que los
  **números de issue van a cambiar** — no referenciar números de issue de axe en docs propias.
  Source: https://github.com/dequelabs/axe-core/releases/tag/v4.13.0
- 4.12.0: regla `landmark-complementary-is-top-level` deprecada + nueva regla `aria-tab-name`;
  4.13.0 deprecia la API interna `fromPrimative`.
  Source: https://github.com/dequelabs/axe-core/releases
- Desde 4.11.1 el cálculo de contraste cambió (umbral 0.04045 + fix oklch/oklab) — ver gotcha en
  Color contrast. Source: https://github.com/dequelabs/axe-core/releases/tag/v4.11.1

### Playwright 1.65.0 — accessible names y aria snapshots

El texto que el navegador no renderiza (no asignado a un slot, texto directo dentro de un `<details>`
cerrado) ya no forma parte del accessible name ni de los aria snapshots: cambia
`getByRole(..., { name })`, `locator.ariaSnapshot()` y `toMatchAriaSnapshot()`.
Source: https://github.com/microsoft/playwright/releases/tag/v1.65.0

Checklist al migrar un spec a 1.65: (1) acordeones `<details>` — nombrar el `<summary>` con texto
propio; (2) `webgl`/canvas del game canvas — el fallback text no suma al nombre accesible;
(3) re-correr `accessibility.spec.ts` completo: los fallos de `getByRole` con `name` son el síntoma,
no regresiones de a11y del producto.

Para más patrones de Playwright ver `playwright-best-practices` y `qa-visual` skills.

### Manual checklist

- [ ] **Keyboard**: Tab por flujo completo (connect → deposit → matchmake → play → withdraw)
- [ ] **NVDA + Firefox**: anuncios matchmaking, resultado duelo, estado transacción
- [ ] **VoiceOver iOS 26**: gesture flow, Accessibility Reader en resultados, Liquid Glass contrast
- [ ] **VoiceOver macOS Tahoe**: Rotor — landmarks, headings, links
- [ ] **Zoom**: usable al 200%, sin scroll horizontal a 320px
- [ ] **High Contrast**: Windows HC Mode + iOS Increase Contrast, forced-colors tokens
- [ ] **min-h-[100dvh]**: layouts full-height visibles sin corte en iOS Safari
- [ ] **Reduced motion**: coin flip/dice fade en vez de transform
- [ ] **Focus order**: lógico en duel UI, focus return a trigger tras dialog close
- [ ] **Target size**: ≥ 44px en móvil, ≥ 24px en desktop
- [ ] **Dragging alt (2.5.7)**: drag tiene alternativa tap/click
- [ ] **Focus not obscured (2.4.11)**: sticky header/nav no oculta el elemento enfocado
- [ ] **Focus appearance (2.4.13)**: foco ≥ 2px grosor, contraste ≥ 3:1
- [ ] **Color independence**: win/loss distinguibles sin color (icono + texto)
- [ ] **Combobox ARIA**: trigger tiene `aria-haspopup`, `aria-expanded`, `aria-controls`
- [ ] **shadcn focus ring**: ring-2 con contraste ≥ 3:1
- [ ] **Bump de axe-core**: re-ejecutar `accessibility.spec.ts` y revisar diffs de `color-contrast`/`target-size`
  en tokens oklch (4.14.1 reordena stacking de `absolute`/`fixed`)
- [ ] **Viewport**: sin `maximum-scale` ni `user-scalable=no` (`meta-viewport-scale`, axe 4.14.1)
- [ ] **Live regions SC 4.1.3**: todo mensaje de estado sin foco tiene `role`/`aria-live` (evitar F103)

---

## Common issues por impacto

| Severity | Issue | Fix |
|----------|-------|-----|
| Critical | Inputs de depósito/retirada sin label | `<label htmlFor>` + `useId` |
| Critical | Resultado de duelo no anunciado a AT | `role="status"` + `aria-live="polite"` |
| Critical | Contraste insuficiente en tema oscuro | Fix token en `apps/web/app/tokens/base.css` |
| Critical | Focus ring shadcn < 3:1 | Override `:focus-visible` en globals |
| Critical | Keyboard trap en modal wallet connect | Usar Radix Dialog (auto-managed) |
| Serious | Sin `lang="es"` en `<html>` | `<html lang="es">` en layout.tsx |
| Serious | Botones sin texto descriptivo | `aria-label` o `sr-only` text |
| Serious | Animaciones sin reduced-motion | `MotionConfig reducedMotion="user"` |
| Serious | Sin skip link | Ver patrón en sección Operable |
| Moderate | Combobox sin aria-haspopup/expanded | Añadir manualmente los 3 atributos |
| Moderate | Select portaled (Radix bug #10074) | Usar DropdownMenu con modal={false} |
| Moderate | h-screen en layouts iOS | Cambiar a min-h-[100dvh] |
| Moderate | Focus not obscured (2.4.11) | scroll-margin + z-index en :focus |
| Moderate | Focus appearance (2.4.13) | ring-2 con ≥ 2px grosor |
| Moderate | Veredicto `color-contrast` cambia al bump de axe (tokens oklch, umbral ≥ 4.11.1) | Re-verificar CTAs/acentos AA contra la nueva versión |
| Moderate | Mensaje de estado sin `role`/`aria-live` (F103, SC 4.1.3) | `role="status"` o live region en todo cambio sin foco |

---

## References

- [WCAG 2.2 Quick Reference](https://www.w3.org/WAI/WCAG22/quickref/)
- [WCAG 2.2 Errata (W3C)](https://www.w3.org/WAI/WCAG22/errata/)
- [WCAG overview WAI (2.0/2.1/2.2 + WCAG 3)](https://www.w3.org/WAI/standards-guidelines/wcag/)
- [WCAG 3.0 drafts + Explainer September 2026 (conformance approach: nivel único + tags, Reporting Tiers 1–6)](https://www.w3.org/WAI/standards-guidelines/wcag/wcag3-intro/)
- [WCAG 3 intro](https://www.w3.org/WAI/standards-guidelines/wcag/wcag3-intro/)
- [WAI-ARIA 1.3 Working Draft (4 Jun 2026)](https://www.w3.org/TR/wai-aria-1.3/)
- [Understanding SC 4.1.3 Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)
- [axe-core releases](https://github.com/dequelabs/axe-core/releases)
- [@axe-core/playwright releases](https://github.com/dequelabs/axe-core-npm/releases)
- [WAI-ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/)
- [EN 301 549 (EAA technical standard)](https://www.etsi.org/deliver/etsi_en/301500_302000/301549/)
- [European Accessibility Act — EU Commission](https://commission.europa.eu/strategy-and-policy/policies/justice-and-fundamental-rights/disability/european-accessibility-act-eaa_en)
- [Radix UI Accessibility Overview](https://www.radix-ui.com/primitives/docs/overview/accessibility)
- [shadcn/ui a11y audit 2026](https://thefrontkit.com/blogs/shadcn-ui-accessibility-audit-2026)
- [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/)
- [Framer Motion Accessibility](https://motion.dev/docs/react-accessibility)
- [React 19.2 Activity](https://react.dev/reference/react/Activity)
- [React useEffectEvent](https://react.dev/reference/react/useEffectEvent)
- [React ViewTransition](https://react.dev/reference/react/ViewTransition)
- [Next.js 16 scroll behavior override](https://nextjs.org/docs/app/building-your-application/upgrading/version-16#scroll-behavior-override)
- [vitest-axe](https://github.com/chaance/vitest-axe)
- [Apple iOS 26 / macOS Tahoe Accessibility](https://www.apple.com/macos/feature-availability/)
- [WCAG criteria reference](references/WCAG.md)
- [Accessibility code patterns](references/A11Y-PATTERNS.md)
- [ARIA 1.3 §5.2.8 Name From (característica del role model, no un atributo)](https://www.w3.org/TR/wai-aria-1.3/#namefrom)
- [ARIA 1.3 ARIANotifyMixin (§10.2)](https://w3c.github.io/aria/#ARIANotifyMixin)
- [shadcn/ui Questionnaire (v4.19.0)](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.19.0)
- Cross-ref: `taste-skill` (design tokens), `apple-experience` (motion + reduced-motion)
