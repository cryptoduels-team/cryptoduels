# Correction history

Registro histórico de correcciones de esta skill (2026-07 → 2026-11-16). Se conserva
íntegro por trazabilidad: cada fila dice qué afirmación se retiró y con qué fuente se
refutó. `SKILL.md` solo declara el estado actual.

| # | Cambiado | Antiguo | Nuevo | Por que |
|---|----------|---------|-------|---------|
| 1 | `theme` prop en Toaster | Se documentaba como prop de Toaster | Eliminado — no existe en API (2026-07) | Docs oficiales no listaban `theme` prop; ver [docs/api/toaster](https://sileo.aaryan.design/docs/api/toaster) |
| 2 | `theme` prop en Toaster | Eliminado (corregido 2026-07) | Reagregado a tabla de props | Sileo añadió `theme` a la API post-2026-07: `light/dark/system`; ver [docs/api/toaster](https://sileo.aaryan.design/docs/api/toaster) |
| 3 | Swipe-to-dismiss | Se menccionaba en tabla de comparacion | Eliminado de skill | No se menciona en docs oficiales de sileo (ver [sileo.aaryan.design/docs](https://sileo.aaryan.design/docs)) |
| 4 | CSS Variables | NO existia | Seccion completa nueva | Seccion "CSS Variables" existe en docs/styling (ver [sileo aaryan.design/docs/styling#css-variables](https://sileo.aaryan.design/docs/styling#css-variables)) |
| 5 | `SileoPromiseOptions.action` | No se documentaba | Campo `action` opcional documentado | Se menciona en [docs/api#sileepromiseoptions](https://sileo.aaryan.design/docs/api) como campo opcional |
| 6 | Rich description | Sin ejemplo | Se agrega ejemplo de contenido rico con JSX | Seccion "Custom Description" existe en docs/styling (ver [sileo aaryan.design/docs/styling](https://sileo.aaryan.design/docs/styling)) |
| 7 | roundness performance | Sin advertencia | Nota de rendimiento SVG blur | Documentado en [docs/styling#roundness](https://sileo.aaryan.design/docs/styling#roundness) |
| 8 | ARIA live assertive | Sin mencion en section 7 | Nota de `<Toaster aria-live="assertive">` | Mejora de accesibilidad para tx confirmaciones criticas |
| 9 | Metadata version | `0.2.0` | `0.1.5` | Package.json pinna a `^0.1.5`; skill metadata debe coincidir |
| 10 | Toaster en layout.tsx | Ejemplo simplificado sin `theme`/`options` | Ejemplo real con `theme="light"`, `fill`, `duration` | Alineado con `apps/web/app/layout.tsx` real |
| 11 | Wrapper notify (seccion 10) | Patron `notify.success()` con tipos N/NBtn | Firma real `notify(title, opts)` con stack cap MAX=3 | Alineado con `apps/web/src/shared/lib/notify.ts` real |
| 12 | Fill Color (seccion 6) | Solo ejemplos per-toast | Seccion CryptoDuels `theme="light"` + per-toast examples | Documentado patron de configuracion real del layout |
| 13 | Reglas rules.yaml | `notify.ts`, `MAX`, `src/**`, `Toaster` genérico | `notify(`, `MAX_TOASTS`, `theme="light"`, dominio especifico | Reglas verificables alineadas con implementation real |
| 14 | Dep runtime | `motion ^13.4.0` (sin fuente) | `motion ^12.34.0` → 12.43.0 | `dependencies` del paquete en [npm](https://registry.npmjs.org/sileo) + `pnpm-lock.yaml` |
| 15 | Montaje del `Toaster` | `Toaster` en `apps/web/app/layout.tsx` | `LazyToaster` (`next/dynamic`, `ssr:false`) en `apps/web/app/(interactive)/layout.tsx` | Código real + `lazy-motion-boundary.test.ts` (prohibe sileo en el layout raiz) |
| 16 | Wrapper (seccion 10) | `notify(title, opts)` en `notify.ts` | `toast.<metodo>()` en `src/shared/lib/toast.ts`, carga lazy con ids locales | Archivo real + `toast.test.ts` (TST.1–TST.11) |
| 17 | `SileoOptions.type` | Faltaba en la tabla | Documentado | Tipos publicados: `dist/index.d.mts` de 0.1.6 |
| 18 | `<Toaster aria-live="assertive">` | Recomendado como fix de a11y | Retirado: hardcodeado `polite`, sin prop | `dist/index.mjs` (`"aria-live": "polite"`) + `SileoToasterProps` |
| 19 | `roundness` como prop de Toaster | Listada en la tabla de props | Movida a `options` | `SileoToasterProps` no la declara |
| 20 | Última release en la skill | v0.1.5 / 2026-02-22 | v0.1.6 / 2026-10-13 | [release v0.1.6](https://github.com/hiaaryan/sileo/releases/tag/v0.1.6) |

> Las filas 10 y 11 quedan como historia y están **superadas** por 15 y 16: en su momento apuntaban
> a `app/layout.tsx` y `notify.ts`, que ya no son el montaje ni el wrapper reales.
