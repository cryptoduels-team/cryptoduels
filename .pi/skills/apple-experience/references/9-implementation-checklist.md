# apple-experience — material de referencia

## 9. IMPLEMENTATION CHECKLIST

- [ ] Springs for all interactive motion (not `ease-in-out`, not `linear`)
- [ ] `from "motion"` imports for most animations (NOT `"motion/react"`)
- [ ] `MotionConfig reducedMotion="user"` at app root (`apps/web/src/app/layout.tsx`)
- [ ] `MotionConfig` with `isValidProp={isPropValid}` for custom props (Motion 13)
- [ ] `whileTap` press feedback: scale 0.97, spring
- [ ] Hover EXIT slower than ENTER (landing GSAP: `easeReverse` en un solo tween, no dos reglas)
- [ ] Weight-based hierarchy (font-weight, not color)
- [ ] ONE accent color for ALL interactivity
- [ ] Section padding min `py-16`
- [ ] Layered dark mode surfaces (not flat black)
- [ ] `prefers-reduced-motion` + `prefers-reduced-transparency` graduated fallbacks
- [ ] 8 design principles audit before shipping (Purpose, Agency, Responsibility, Familiarity, Flexibility, Simplicity, Craft, Delight)
- [ ] Background-scale for overlays (0.95-0.97) + 44x44pt touch targets
- [ ] `backdrop-filter` only on fixed/sticky (never scroll-list cards)
- [ ] Text on solid layer, never directly on glass
- [ ] Glass solo en capa funcional: bottom nav, sticky HUD, toolbar, sheet — nunca en tarjetas/superficies de contenido (HIG Materials); variante clear + dimming 35% si el fondo es claro
- [ ] Icons use `currentColor` inheritance (not hardcoded color)
- [ ] Phosphor imports con sufijo `*Icon` (sin sufijo = deprecado desde v2.1.8)
- [ ] Interactive elements ≥ 44px on mobile
- [ ] Non-color-only state indicators (icons + text + color)
- [ ] Transiciones de ruta vía `transitionTypes` nativo de Next; `layoutId` solo in-page
- [ ] Hero del landing servido como AVIF por `next/image` (Next ≥ 16.3.4) para LCP
