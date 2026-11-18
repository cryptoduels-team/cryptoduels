# Customization & CSS variables (sileo 0.1.6)

Detalle de estilado de la skill. `SKILL.md` conserva la regla de negocio (un solo hex
permitido, map a tokens `@theme`); aquí vive el resto.

## Fill Color

The `fill` prop sets the SVG background. Use `"#171717"` or `"black"` for dark toasts:

CryptoDuels uses dark fill with light text via `theme="light"` at the Toaster level:
```tsx
<Toaster
  position="bottom-right"
  theme="light"            // light text on dark background
  options={{
    fill: "#171717",        // dark toast background
    roundness: 16,
    duration: 5000,
  }}
/>
```

Per-toast override examples:
```ts
sileo.success({ title: "Duel won", fill: "#1a1a2e", styles: { badge: "bg-white/20!" } });
sileo.warning({ title: "Maintenance", duration: null }); // sticky
sileo.info({ title: "VRF pending", icon: <SpinnerIcon /> });
sileo.info({ title: "Matchmaking", duration: null, autopilot: false });
sileo.show({ title: "Loading VRF proof", type: "loading" });
sileo.clear("bottom-right");
sileo.success({ title: "Custom radius", roundness: 24 });
```

**CryptoDuels: `fill` es el único hex permitido aquí.** El repo prohíbe hex literals en
estilos, pero `fill` alimenta un `<rect fill>` SVG — no acepta `var(--token)` de Tailwind
con `@theme`. Por eso vive como constante `TOASTER_FILL = '#18181b'` en el layout, y todo
lo demás (colores de estado) va por tokens CSS (ver abajo). No agregues más hex.

## Style Overrides

Use the `styles` prop to override classes on individual sub-elements. Tailwind's `!` modifier ensures specificity:

```ts
sileo.success({
  title: "Dark toast",
  fill: "black",
  styles: {
    title: "text-white!",
    description: "text-white/75!",
    badge: "bg-white/20!",
    button: "bg-white/10!",
  },
});
```

Available style keys: `title` ([data-sileo-title]), `description` ([data-sileo-description]), `badge` ([data-sileo-badge]), `button` ([data-sileo-button]).
Source: [sileo aaryan.design/docs/styling](https://sileo.aaryan.design/docs/styling)

## CSS Variables (defaults de la librería)

Sileo exposes CSS custom properties configurable globally (defaults read from
`dist/styles.css` of 0.1.6):

```css
:root {
  /* Spring easing (linear() easing with ~30 stops — drives the gooey morph) */
  --sileo-spring-easing: linear(0, 0.002 0.6%, /* … */ 1);

  /* State colors (oklch) */
  --sileo-state-success: oklch(0.723 0.219 142.136);
  --sileo-state-loading: oklch(0.556 0 0);
  --sileo-state-error: oklch(0.637 0.237 25.331);
  --sileo-state-warning: oklch(0.795 0.184 86.047);
  --sileo-state-info: oklch(0.685 0.169 237.323);
  --sileo-state-action: oklch(0.623 0.214 259.815);

  /* Dimensions */
  --sileo-width: 350px;   /* CryptoDuels: 360px */
  --sileo-height: 40px;

  /* Animation */
  --sileo-duration: 600ms;
}
```

Source: [sileo aaryan.design/docs/styling#css-variables](https://sileo.aaryan.design/docs/styling#css-variables)

## Global Defaults

```tsx
<Toaster
  position="bottom-right"
  theme="light"
  options={{
    fill: "#171717",
    roundness: 16,
    duration: 5000,
    styles: {
      title: "text-white!",
      description: "text-white/75!",
    },
  }}
/>
```

## Autopilot

- `autopilot: false` — disables auto expand/collapse (hover to expand)
- `autopilot: { expand: ms, collapse: ms }` — custom timing per phase

## Roundness Performance

`roundness` (default `16`) multiplica el `stdDeviation` del filtro blur (`blur = roundness * BLUR_RATIO`
en el código de la librería): más roundness, más área filtrada por frame. Mantener `16`.

**v0.1.6 lo mejoró** ([release notes](https://github.com/hiaaryan/sileo/releases/tag/v0.1.6)): el
filtro pasó de `-20% / 140%` del bounding box a `filterUnits="userSpaceOnUse"` con margen 2σ, o
sea que ya no crece con el contenido — ~40% menos área filtrada en un toast con descripción, y
el filtro se movió de un `filter: url()` CSS (que rasterizaba el subtree a una textura) a los dos
`<rect>` del SVG. Verificado pixel-idéntico por el autor.
