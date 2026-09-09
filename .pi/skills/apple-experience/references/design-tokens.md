# Design Tokens Reference

Complete CSS/design-token code blocks for shadows, Liquid Glass, and reduced-transparency fallbacks.

## Layered Shadows

Apple's shadows use LAYERED shadows — multiple offsets/blurs to simulate realistic light diffusion:

```css
/* Elevation level 1 */
--shadow-sm: 0 1px 2px rgba(0,0,0,0.04), 0 1px 3px rgba(0,0,0,0.06);
/* Elevation level 2 */
--shadow-md: 0 2px 4px rgba(0,0,0,0.03), 0 4px 8px rgba(0,0,0,0.04), 0 8px 16px rgba(0,0,0,0.05);
/* Elevation level 3 */
--shadow-lg: 0 4px 8px rgba(0,0,0,0.03), 0 8px 16px rgba(0,0,0,0.04), 0 16px 32px rgba(0,0,0,0.05), 0 32px 64px rgba(0,0,0,0.06);
```

Dark mode: shadows are less visible — use surface color elevation instead.

## Liquid Glass — Web-Safe Baseline

```css
.liquid-glass {
  background: color-mix(in oklab, var(--background) 60%, transparent);
  backdrop-filter: blur(24px) saturate(140%);
  -webkit-backdrop-filter: blur(24px) saturate(140%);
  border: 1px solid color-mix(in oklab, var(--foreground) 8%, transparent);
  box-shadow: inset 0 1px 0 color-mix(in oklab, var(--foreground) 10%, transparent);
}
```

## Graduated Reduced-Transparency Fallback

```css
@media (prefers-reduced-transparency: reduce) {
  .liquid-glass {
    background: color-mix(in oklab, var(--background) 85%, transparent);
    backdrop-filter: blur(24px) saturate(120%);
  }
}
@media (prefers-reduced-transparency: reduce) and (prefers-contrast: more) {
  .liquid-glass {
    background: var(--background);
    backdrop-filter: none;
    border-color: color-mix(in oklab, var(--foreground) 20%, transparent);
  }
}
```

## Reduced Motion (Decorative Only)

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```