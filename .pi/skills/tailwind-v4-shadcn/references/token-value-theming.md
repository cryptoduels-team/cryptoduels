> Source: GoogleChrome/modern-web-guidance — css/design-token-reactivity
> Verified: 2026-11-12 against @mdn/browser-compat-data

# Tematizar por valor de token: `@container style()`

Verificado 2026-11-12 (BCD): Chrome 111, **Safari 18**, Firefox 151. Es la forma
de que un componente cambie según el *valor* de una custom property, sin clases
duplicadas ni condicionales en JS:

```css
.card   { container-type: inline-size; --variant: default; }
.card--danger { --variant: danger; }

@container style(--variant: danger) {
  .card__title { color: var(--destructive); }
}
```

Guarda obligatoria, porque Safari 18 es el suelo real:

```css
@supports (container-type: inline-size) { /* style queries */ }
```

Y un fallback por atributo (`[data-variant="danger"]`) para navegadores por
debajo. Sin esa pareja, en Safari antiguo la variante no se aplica y el
componente se ve plano — no roto, que es peor de detectar.

Lo que **no** se puede usar aún: `@container scroll-state()` (Safari y Firefox en
`false`). Ver `gsap-scrolltrigger`.
