# Liquid Glass — Apple's 2025-2026 Design Material

> Verificado: 2026-11-17 (v1.5.0: realineado a HIG Materials — Liquid Glass es capa funcional y nunca content layer; variantes regular/clear; dimming layer 35% bajo clear; slider en Settings de ultra clear a fully tinted según transcripción de WWDC26 session 102. Retirados por no verificables: rename "Golden Gate", blur 24px→28px, "Apple Music web player (April 2026)", slider descrito como continuo, y la fuente Wikipedia.)

The most significant Apple design overhaul since iOS 7. Announced at WWDC 2025 (June 9, 2025), live in production across iOS 26, iPadOS 26, macOS Tahoe 26, watchOS 26, tvOS 26 throughout 2026. **Refined in the 27 releases** (announced at WWDC26 session 102; la página HIG de Materials no tiene revisión verificable posterior al 2025-09-09, así que no se afirma una revisión HIG de WWDC26).

This file documents Liquid Glass DEEPLY: what it is, what it is NOT, how to translate it to web responsibly, and where it fails.

---

## 1. What Liquid Glass Actually Is

Liquid Glass is **not glassmorphism**. Glassmorphism is a static visual style — a frosted blur and a translucent background. Liquid Glass is a **dynamic material system** with four properties working together:

1. **Translucency** — content behind the surface bleeds through with controlled opacity
2. **Refraction** — what's behind appears slightly bent/shifted at edges, like real glass
3. **Specular highlights** — real-time light reflections that respond to motion (device tilt, scroll velocity, cursor position)
4. **Adaptive saturation** — the material reads ambient color from behind and shifts its own tint to harmonize

The brain reads these four together as "this is physical glass, not a CSS layer." Drop any one and the illusion breaks — you're back in glassmorphism territory.

Apple's own framing: "crafted with a new material called Liquid Glass — a translucent material that reflects and refracts its surroundings, while dynamically transforming to help bring greater focus to content."

**The principle that matters** (HIG, verbatim): "Liquid Glass forms a distinct functional layer for controls and navigation elements — like tab bars and sidebars — that floats above the content layer" y "**Don't use Liquid Glass in the content layer.**" Para fondo de app, tarjetas o tablas se usan **standard materials** (ultra-thin / thin / regular / thick). 【[HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials)】

**Dos variantes** (misma fuente):

| Variante | Qué hace | Cuándo (HIG) |
|---|---|---|
| **regular** | Difumina y ajusta la luminosidad del fondo para mantener legibilidad; los scroll edge effects añaden blur y reducen opacidad | Casi todos los componentes del sistema: alertas, sidebars, popovers, y cualquier caso con texto significativo |
| **clear** | Muy translúcida, prioriza el contenido de debajo | Componentes que flotan sobre media (fotos/vídeo); exige **dimming layer oscuro al 35%** si el fondo es claro |

**WWDC26 (session 102, transcripción oficial)**: Liquid Glass se afinó para difundir mejor el contenido complejo por detrás, y ganó borde oscurecido + specular highlights más brillantes para dar profundidad. La transparencia es **personalizable en Settings con un slider de ultra clear a fully tinted**, y el material se adapta a reduce-transparency / increase-contrast. Para web: no asumir un único aspecto — testear siempre contra fondos de alta frecuencia y tener fallback más opaco.

---

## 2. Where Apple Uses It (and Where Apple Doesn't)

| Surface | Liquid Glass | Reason |
|---------|--------------|--------|
| Tab bars | YES | Flota sobre el contenido y deja que se vea por debajo (HIG Tab bars) |
| Toolbars | YES | Persistent controls, content is primary |
| Navigation bars | YES | Recede when content matters |
| Modals / sheets | YES | Layered depth above content |
| Dock (macOS) | YES | Always-visible, content beneath |
| Menu bar (macOS) | YES (transparent) | Maximize display area |
| Sidebars | YES (with refraction) | Preserve content focus — extends to full window edge (WWDC26) |
| Buttons | YES (small bubbles) | Tactile, lifted feel |
| App icons (multi-layer) | YES | Depth via stacked glass layers — render más definido en las 27 releases (session 102) |
| **Body text backgrounds** | NO | Legibility > aesthetic |
| **Form inputs** | NO | Need crisp boundaries |
| **Data tables** | NO | Need solid contrast |
| **Long scrolling lists** | NO | GPU cost, animation distraction |

**Key behavior (2026)**: el mismo transcript de session 102 confirma que cuando el contenido scrollea bajo barras flotantes aparece un **toolbar uniforme** arriba para mantener el texto legible y mejorar el contraste; y que las ventanas de macOS adoptan un corner radius más cerrado y consistente. La idea que nos llevamos: **el chrome se retira cuando el usuario consume y vuelve cuando navega**. Nuestra reducción de altura del tab bar al scrollear (sección 4) es una implementación web de esa idea, no una regla de HIG copiada.

**Sidebar change (session 102)**: Sidebars se expanden hasta el borde de la ventana en Mac e iPad, siguiendo la refracción del contenido por debajo, y los iconos recuperan el color de acento de la app.

---

## 3. The Web Adaptation — Apple's Own Pattern

Apple's native materials can't be reproduced in a browser: no per-frame light simulation, no real refraction, no specular response to device tilt. Faking specular with animated CSS `filter`s tanks performance and looks cheap. So the web translation is **the frosted version only**: blur + saturation lift + hairline edge. Accept the loss, never ship the fake specular.

### The web-safe Liquid Glass recipe

```css
/* Liquid Glass — web-safe approximation */
.liquid-glass {
  /* Background: very low opacity neutral, never flat color */
  background: color-mix(in oklab, var(--background) 60%, transparent);

  /* Frosted blur — keep blur radius moderate, NOT extreme */
  backdrop-filter: blur(24px) saturate(140%);
  -webkit-backdrop-filter: blur(24px) saturate(140%);

  /* Hairline border — simulates the glass edge catching light */
  border: 1px solid color-mix(in oklab, var(--foreground) 8%, transparent);

  /* Subtle inner highlight — fakes the top-edge light catch */
  box-shadow:
    inset 0 1px 0 color-mix(in oklab, var(--foreground) 10%, transparent),
    0 8px 32px color-mix(in oklab, var(--background) 80%, transparent);
}

/* Dark mode adjustment — glass becomes "smoke" instead of "frost" */
.dark .liquid-glass {
  background: color-mix(in oklab, var(--background) 50%, transparent);
  border-color: color-mix(in oklab, var(--foreground) 6%, transparent);
}
```

Notes on this recipe:
- `color-mix` with `oklab` colorspace produces perceptually uniform blends — `rgba()` looks dirty by comparison
- Saturation `140%` (not Apple's iOS `180%`) — web saturation higher than this looks like a Snapchat filter
- The `inset` shadow is doing more work than people realize — it's the "edge catch" that says "this is glass, not just a blurred box"

---

## 4. The Tab Bar Shrink Pattern (mobile-first)

The defining Liquid Glass interaction. Tab bar lives at bottom of viewport, frosted glass, floats above content. On scroll down, it **shrinks** (height reduces, padding tightens, labels may hide). On scroll up (or scroll stop), it **expands** back.

```tsx
// Shrink-on-scroll tab bar — Framer Motion + scroll position
import { motion, useScroll, useTransform } from "motion/react";

export function LiquidGlassTabBar({ children }: { children: React.ReactNode }) {
  const { scrollY } = useScroll();
  // Shrink height as user scrolls down past 100px
  const height = useTransform(scrollY, [0, 200], [72, 56]);
  const labelOpacity = useTransform(scrollY, [0, 100], [1, 0]);

  return (
    <motion.nav
      style={{ height }}
      className="liquid-glass fixed bottom-4 left-1/2 -translate-x-1/2 rounded-full px-2"
      transition={{ type: "spring", duration: 0.4, bounce: 0 }}
    >
      <motion.div style={{ opacity: labelOpacity }}>
        {children}
      </motion.div>
    </motion.nav>
  );
}
```

Why this works: the user's brain reads "the chrome is getting out of my way" — it's a respectful gesture. The chrome ASKING for less attention WHEN the user is reading creates trust.

---

## 5. The Legibility Trap (and What Apple Did About It)

iOS 26 shipped with aggressive transparency; text on glass over busy wallpapers was unreadable in sunlight. In the 27 releases Apple tuned the material to diffuse complex content behind it, added a darkened edge plus brighter specular highlights, and made the look user-adjustable with a slider from ultra clear to fully tinted. 【[WWDC26 session 102](https://developer.apple.com/videos/play/wwdc2026/102/)】

The lesson: **transparency is a design choice with an accessibility cost**. El coste se multiplica cuando:
- Background image is high-contrast (photos, video)
- Text is small (<14px)
- User is in a high-ambient-light environment
- User has low-vision or contrast-sensitivity needs

### The legibility rules (mandatory)

1. **Never put body text directly on Liquid Glass without a contrast buffer.** Use a solid backdrop OR ensure WCAG AA contrast against the WORST-CASE background (assume the user's wallpaper is white-text-on-photo).
2. **Always test against a high-frequency busy background** (e.g., a colorful product photo) — not just a plain page.
3. **Provide a `prefers-reduced-transparency` fallback** — this is the equivalent of `prefers-reduced-motion` for vestibular issues, but for transparency-induced legibility issues.
4. **WWDC26 pattern: graduated fallback** — cuando se dispara reduce-transparency, primero sube la opacidad del fondo (85%) y va a sólido solo si además `prefers-contrast: more`. Ojo: la graduación es **decisión nuestra** (web), no una receta de Apple; Apple solo garantiza que el material nativo respeta esos ajustes.

```css
/* Graduated fallback — WWDC 2026 pattern */
@media (prefers-reduced-transparency: reduce) {
  .liquid-glass {
    /* Level 1: frostier — more opaque, same blur */
    background: color-mix(in oklab, var(--background) 85%, transparent);
    backdrop-filter: blur(24px) saturate(120%);
    -webkit-backdrop-filter: blur(24px) saturate(120%);
  }
}

/* Level 2: fully solid if user also wants high contrast */
@media (prefers-reduced-transparency: reduce) and (prefers-contrast: more) {
  .liquid-glass {
    background: var(--background);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    border-color: color-mix(in oklab, var(--foreground) 20%, transparent);
  }
}
```

This is non-negotiable. Apple respects this media query natively. So should we.

---

## 6. Performance — The Real Cost

`backdrop-filter: blur()` is one of the most expensive CSS properties. It forces the browser to:
1. Snapshot everything behind the element
2. Apply a Gaussian blur (O(n²) on radius)
3. Composite the result every frame the element OR its background changes

This means `backdrop-filter` on a scrolling parent = continuous re-blur every frame = **mobile GPU goes to 100% = battery drain + jank**.

### Performance rules (mandatory)

| Pattern | Allowed? | Why |
|---------|----------|-----|
| `backdrop-filter` on `position: fixed` chrome | YES | Element doesn't scroll, repaint is bounded |
| `backdrop-filter` on `position: sticky` header | YES (with `will-change`) | Limited repaint zone |
| `backdrop-filter` on modal/sheet over static content | YES | Background isn't moving |
| `backdrop-filter` on a card inside a scroll list | NO | Repaints on every scroll frame |
| `backdrop-filter` on hover-only state | NO | Hover transitions cause continuous repaints |
| `backdrop-filter` + `transform: translate3d` animation | NO | Compositing layers conflict, causes flicker |

For long scrolling lists where you want a glass FEEL without the cost: use a **gradient-mask** (a CSS `mask-image` that fades content at the edge of the chrome) instead of true backdrop blur. Looks 80% as good, costs ~5% as much.

---

## 7. Concentricity — The Geometric Rule

A subtle but defining Liquid Glass principle: nested rounded shapes share a **concentric corner radius relationship**. The inner shape's radius equals the outer shape's radius minus the gap between them.

```
Outer container: border-radius: 24px, padding: 12px
Inner element:   border-radius: 12px  (= 24 - 12)
```

Why this matters: the curves stay PARALLEL at every point. The eye reads this as "designed", not "thrown together." Mismatched radii (a 16px button inside a 24px card with 8px padding) look amateur — the curves diverge and the brain registers something is off without knowing why.

For Tailwind: define your radii on a scale where each step accounts for typical padding gaps:
- `rounded-2xl` (24px) for outer cards with `p-3` (12px) → inner uses `rounded-xl` (12px)
- `rounded-3xl` (48px) for hero containers with `p-4` (16px) → inner uses `rounded-2xl` (32px)

Concentricity is the difference between "looks like Apple" and "actually feels like Apple."

---

## 8. Bolder Left-Aligned Typography

A WWDC25 design system shift: Apple is moving away from centered titles toward **bolder, left-aligned** headlines, especially in nav bars and hero sections. The reason: left-alignment creates a stable reading anchor; bold weight does the hierarchy work that centering used to do.

For CryptoDuels:
- Lobby titles: left-aligned bold, not centered
- Game hero sections: left-aligned bold weights with generous left padding (anchor against viewport edge)
- Modal titles: left-aligned (centered modals look dated post-2026)

This is a small visual shift with a big psychological impact — the interface feels more confident, less like a corporate webpage.

---

## 9. CryptoDuels Application Map

Where Liquid Glass earns its keep in our product:

| Surface | Use Liquid Glass? | Rationale |
|---------|-------------------|-----------|
| Mobile bottom nav | YES + shrink-on-scroll | Mobile gaming is our priority — this is THE pattern |
| Lobby filter chips | YES (subtle frost) | Floating above scrolling duel list |
| Wallet balance HUD (sticky top) | YES | Persistent, must respect content beneath |
| Active duel timer overlay | YES | Floats above game view |
| Match-found modal | YES | Layered above lobby |
| Game result reveal screen | NO | Result IS the content — full-bleed solid surfaces |
| USDC amount display | NO | Legibility on a financial number is non-negotiable |
| Game cards in lobby grid | NO | Solid surfaces, glass would compete with game art |
| Settings forms | NO | Form inputs need crisp edges |

Rule of thumb: **glass for chrome, solid for content**. If a user is reading a number, looking at game art, or filling a form — solid. If a user is navigating, scrolling past, or pausing on the way to content — glass.

---

## 10. Anti-Patterns — Don't Ship These

- **Glass on glass on glass** — three nested translucent layers = unreadable mush. Maximum two stacked glass layers, and only when one is much denser than the other.
- **Glass over animated background** — the constant repaint kills mobile. Use a static gradient backdrop.
- **Glass in dark mode without elevation contrast** — if the surface is the same lightness as what's behind, the glass disappears. Ensure 8-12% lightness delta.
- **Glass + heavy animation on the glass element itself** — the element should be the still anchor; the WORLD moves behind it.
- **Glass without an inner highlight** — flat translucent boxes look like CSS samples from 2018. The inset shadow is what makes it feel like 2026.
- **Glass without a fallback** — `backdrop-filter` is universally supported in 2026, but `prefers-reduced-transparency` is not. Always provide the solid fallback.

---

## Sources (primary only)

- [Apple HIG — Materials](https://developer.apple.com/design/human-interface-guidelines/materials) — Liquid Glass como capa funcional, variantes regular/clear, dimming layer 35%, adaptación a reduce-transparency/increase-contrast. Revisión más reciente de la tabla: 2025-09-09 "Updated guidance for Liquid Glass".
- [Apple HIG — Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) — el tab bar flota sobre el contenido con fondo Liquid Glass.
- [WWDC26 session 102 — Platforms State of the Union](https://developer.apple.com/videos/play/wwdc2026/102/) — difusión de contenido complejo, borde oscurecido + specular, slider ultra clear ↔ fully tinted, sidebars hasta el borde, toolbar uniforme, corner radius, iconos.
- [WWDC25 session 356 — Get to know the new design system](https://developer.apple.com/videos/play/wwdc2025/356/) — introducción del sistema de diseño de 2025.
