# Stack-specific foundations


### React 19/19.2: useId, Activity y useEffectEvent para a11y

**useId**: Siempre usar para conectar atributos ARIA. Nunca hardcodear IDs. Ver [A11Y-PATTERNS.md#form-labels](references/A11Y-PATTERNS.md#form-labels) para ejemplo completo con Label + Input + error handling.

**Activity (React 19.2)**: Renderiza "background activity" con `display: none` manteniendo estado y limpiando Effects. Para a11y: `display: none` ESPOSE elementos al accessibility tree de forma diferente a `aria-hidden="true"` — los elementos ocultos con Activity SÍ permanecen en el DOM (y por tanto en el accessibility tree) pero NO son percebibles visualmente. Esto es adecuado para:
- Juegos que guardan estado de turno mientras el jugador navega a otra página
- Live regions en background que NO deben anunciar hasta que vuelvan a foreground

NO usar Activity para:
- Elementos que deberían estar completamente del DOM (ej: modales cerrados completamente)
- Contenido que AT needs para anunciar (usar `aria-hidden="true"` + remover del DOM en su lugar)

Source: https://react.dev/reference/react/Activity

**useEffectEvent (React 19.2)**: Extrae lógica no-reactive de Effects en funciones reutilizables. Para a11y: útil cuando se necesita ejecutar limpieza de foco a11y (`focus()` en elementos, eliminar `aria-live` temporales) como reacción a eventos de UI sin recrear effects. Ver [React useEffectEvent docs](https://react.dev/reference/react/useEffectEvent).

**View Transition (React 19.2)**: Anima elementos actualizados dentro de un Transition. Para a11y: **respetar `prefers-reduced-motion`** — las view transitions pueden causar motion sickness. Envolver en:
```tsx
if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
// aplicar view transition
```
Source: https://react.dev/reference/react/ViewTransition

### Next.js 16 — estado de seguridad del pin (16.4.5)

**Pin del repo: `"next": "16.4.5"` en `apps/web/package.json`.** Sin advisory abierto que lo
alcance: los dos más recientes parchean exactamente en `>= 16.4.5`.

| Advisory | Afecta | Estado |
|----------|--------|--------|
| GHSA-vc7v-qv4w-wrv8 (CVE-2026-119351) — cache leak entre root params en `use cache` anidado | `>= 16.2.0, <= 16.4.4` | Cerrado por el pin |
| GHSA-mfr8-8qww-v76h (CVE-2026-119790) — information disclosure con `unstable_cache()` | `>= 16.3.0, <= 16.4.4` | Cerrado por el pin |

16.4.6 es la latest en npm; el bump no es requisito de a11y. Sources:
https://github.com/advisories/GHSA-vc7v-qv4w-wrv8 · https://github.com/advisories/GHSA-mfr8-8qww-v76h

Histórico: **2026-09-22, GHSA-vcvr-r3jv-pc5j — RCE en `next/og ImageResponse`**, vulnerable
`>= 16.0.0 < 16.3.6` (deserialización en parámetros de URL). Ya cerrado por el pin actual.
Source: https://github.com/vercel/next.js/releases/tag/v16.3.6

**Acción a11y**: si se generan OG images (`og:image`), que el texto alternativo de la imagen o el
`og:description` describan el contenido — una imagen OG sin texto equivalente deja el enlace social
sin nombre accesible útil.

### Next.js 16: metadata, lang, viewport

```tsx
// app/layout.tsx
export const metadata = { title: 'CryptoDuels — Duelos P2P en Ronin' }
export const viewport = { width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{/* iOS Safari: SIEMPRE min-h-[100dvh], NUNCA h-screen */}{children}</body>
    </html>
  )
}
```

**Gotcha iOS Safari — `min-h-[100dvh]` obligatorio**: `h-screen` usa `100vh` que en iOS Safari
incluye la barra de navegación del browser → el contenido queda cortado y las zonas de tap/focus
quedan inaccesibles bajo la barra. Esto viola WCAG 2.1.1 (Keyboard) y 2.5.8 (Target Size) en móvil.
Usar siempre `min-h-[100dvh]` para layouts full-height.

### Next.js 16 — cambios relevantes para a11y

**`cacheComponents` (PPR)**: Al habilitar PPR con `cacheComponents: true`, los componentes cacheados se reutilizan entre navegación. **Gotcha a11y**: si un componente tiene `aria-live` dinámico, las transiciones entre páginas deben preservar el anuncio de estado. Los `role="status"` en componentes cacheados deben tener `aria-live` definido en el layout, no en el componente cacheado, para que los voice readers no pierdan anuncios durante Navegación SPA.

**`proxy.ts` reemplaza `middleware.ts`**: La migración de `middleware.ts` a `proxy.ts` no cambia a11y, pero CSP nonce debe generarse por-request en `proxy.ts` tal como estaba documentado. Source: [Next.js 16 upgrade guide](https://nextjs.org/docs/app/building-your-application/upgrading/version-16).

**`next lint` eliminado**: Next.js 16 ya no incluye `next lint` — usar Biome (`biome check --only=a11y`) u ESLint flat config directamente como primary lint tool para reglas a11y. Source: [Next.js 16 removals](https://nextjs.org/docs/app/building-your-application/upgrading/version-16#next-lint-command).

**`scrollBehavior` override removed**: Next.js 16 ya no overridea `scroll-behavior` durante SPA navigation — si se tiene `scroll-behavior: smooth` global, la navegación entre páginas usa smooth scroll por defecto. Para usuarios de screen reader que navegan con atajos de teclado, esto puede causar scroll lento entre páginas. Si se prioriza teclado/sr y se quiere el comportamiento previo (auto scroll instantáneo en navigation), usar `<html data-scroll-behavior="smooth">` para re-activar el override de Next.js que hace scroll instantáneo durante navegación. Source: [Next.js 16 scroll behavior](https://nextjs.org/docs/app/building-your-application/upgrading/version-16#scroll-behavior-override).

### Tailwind v4 accessibility utilities

| Utility | Propósito | Uso en CryptoDuels |
|---------|----------|--------------------|
| `sr-only` | Visualmente oculto, accesible a AT | Botones icon-only (Phosphor) |
| `focus:not-sr-only` | Restaura visibilidad en focus | Skip links |
| `focus-visible:ring-2` | Focus ring solo con teclado | Todos los interactivos |
| `outline-hidden` | Oculta outline, preserva forced-colors (v4) | Estilos focus custom |
| `motion-reduce:*` | Respeta `prefers-reduced-motion` | Animaciones de duelo |
| `forced-colors:*` | Windows High Contrast | Tokens, bordes |
| `forced-color-adjust` | Control forced-colors (v4.2+) | Auto-adjust de backgrounds en HC Mode |
| `0` / `0.0` | Zero spacing (v4.3.3+) | Elimina `px-0` → `px-0` iguala a `px-0.0` en tokens |

**Tailwind v4 breaking change**: `outline-none` ya NO preserva outline en forced-colors.
Usar `outline-hidden` para ocultar el outline de forma accesible.

### Tailwind v4.3.3 — features nuevas (set 2026)

| Feature | Detalle | Impacto a11y |
|---------|---------|-------------|
| CSS nesting sin Lightning CSS | `@layer` puede contener CSS nesting nativo | Estilos focus/custom más legibles, menos CSS inline |
| `0` spacing value | `m-0`, `p-0`, `gap-0` equivalentes sin `.0` | No afecta a11y directamente |
| Achromatic OKLCH fix | OKLCH achromatic colors ahora bienamente renderizados | Mejora contraste perceptual en tokens |
| **`@container-size` / `@container-type`** | `size-*` utilities (width/height) + `container-type-*` | Layout a11y: contenedores de resize no bloquean scroll |
| **`scrollbar-*`** | `scrollbar-w-*`, `scrollbar-track-*`, `scrollbar-thumb-*` | Scrollbar accesible: no ocultar con `scrollbar-hide` en contenido largo |
| **`zoom-*`** | `zoom-100`, `zoom-out`, `zoom-in`, `zoom-reset` | **No usar** para cambiar tamaño de texto — usar `text-*` para respetar `prefers-reduced-motion` y zoom del UA |
| **`tab-*`** | `tab-auto`, `tab-1`, `tab-2`, `tab-4` | Control de tabulacion — útil para forms a11y con order lógico |

### Tailwind v4 — logical properties (start-/end-* deprecated)

Tailwind v4.3.3+ deprecates `start-*`, `end-*`, `ms-*`, `me-*`, `ps-*`, `pe-*` shorthands.
Migrate to directional (LTR/RTL-aware) equivalents:

| Deprecated | Migrate to | Impacto a11y |
|------------|------------|-------------|
| `start-*` | `inset-s-*` | `top`/`left` logical — required para RTL |
| `end-*` | `inset-e-*` | `bottom`/`right` logical — required para RTL |
| `ms-*` / `me-*` | `pbs-*` / `pbe-*` | padding start/end — required para RTL |
| `ps-*` / `pe-*` | `pbs-*` / `pbe-*` | padding start/end — required para RTL |
| `inline-*` | `inline-*` | inline margin/padding — logical, RTL-safe |
| `block-*` | `block-*` | block margin/padding — logical, RTL-safe |

**Importancia para a11y**: RTL locales (ar, fa, he, ps, ur) — CryptoDuels tiene `lang="ar"` en
layouts arabs. Propiedades `start-*`/`end-*` NO se invierten automaticamente en RTL. El focus
indicator, skip link, y modal positioning pueden quedar invertidos y fuera del viewport.

**Ejemplo**: `start-4 me-2` debe reemplazarse por `inset-s-4 pbe-2`.

> **Nota**: GSAP 3.15.0 introduce `easeReverse` como reemplazo oficial del deprecated
> `yoyoEase`. Ver sección Framer Motion/GSAP abajo.

### GSAP 3.15.0 — yoyoEase → easeReverse

GSAP 3.15.0 deprecates `yoyoEase` timeline option. Usar `easeReverse` como funcion alternativa:

```ts
// BEFORE (deprecated)
gsap.timeline({ yoyoEase: true })

// AFTER (3.15.0+)
gsap.timeline({ ease: "power1.inOut" }).to(...)
// o para animaciones GSAP en React:
useGSAP(() => {
  const tl = gsap.timeline()
  tl.to(el, { duration: 1, x: 100, ease: "power2.inOut" })
    .to(el, { duration: 1, x: 0, ease: "power2.out" }) // easeReverse equiv
}, [])
```

Para landing page GSAP en CryptoDuels, usar `gsap.matchMedia()` con `prefers-reduced-motion`
(ya documentado arriba en la tabla de animaciones).
