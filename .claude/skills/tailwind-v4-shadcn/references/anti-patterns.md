# Tailwind v4 + shadcn/ui — Anti-Patterns

Extended anti-pattern catalog. Load when debugging class ordering, hardcoded colors, shadow conflicts, or cn() usage.

## Anti-Pattern: Hardcoded colors in components

NEVER use hex/rgba values in Tailwind className:
- `bg-[#131316]` → `bg-background-subtle`
- `text-[#71717a]` → `text-text-muted`
- `shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]` → `shadow-[var(--shadow-inner)]`

This broke CryptoDuels light mode — hardcoded dark colors don't respond to theme changes.
Always create a CSS variable token first, then use the Tailwind class.

---

## Anti-patron: bg-white hardcoded sin variante dark

**NO usar `bg-white` en componentes** — Descubierto en audit-full 2026-02-27.
`bg-white` no responde a dark mode. Detectado en 3+ archivos de dashboard/cards.
Fix: usar `bg-background` (fondo principal), `bg-card` (surfaces), o `bg-muted` (areas secundarias). Estos tokens cambian automaticamente con el tema via CSS variables.

---

## Anti-patron: Tailwind class ordering inconsistency

Clases deben seguir la convención layout-first: `flex` → sizing (`w-full`, `h-*`) → spacing (`gap-*`, `p-*`, `m-*`) → alignment (`items-*`, `justify-*`) → visual (`bg-*`, `text-*`, `border-*`, `rounded-*`).

```tsx
// MAL: orden aleatorio
<div className="flex items-center gap-2 w-full bg-card rounded-md p-3">
// BIEN: layout → sizing → spacing → alignment → visual
<div className="flex w-full p-3 gap-2 items-center bg-card rounded-md">
```

Detectado en 5+ archivos durante Batch 3+4 review. No afecta resultado visual pero dificulta lectura y diff.

---

## Anti-patron: Dual shadow conflict (shadow utility + arbitrary property)

Usar `shadow-[var(--x)]` (utilidad) Y `[box-shadow:...]` (propiedad arbitraria) en el mismo elemento. Solo la ultima declaracion en el CSS compiled gana — la primera queda como no-op.

```tsx
// MAL: dos declaraciones de shadow — solo la ultima aplica
<div className="shadow-[var(--shadow-card)] [box-shadow:0_2px_8px_rgba(0,0,0,0.3)]">
// BIEN: una sola declaracion
<div className="shadow-[var(--shadow-card)]">
```

Preferir siempre el token CSS variable sobre el valor hardcoded.

---

## Anti-patron: Ternary string concatenation en vez de cn()

Duplicar clases base en ambas ramas del ternario es propenso a errores y difícil de mantener.

```tsx
// MAL: clases base duplicadas en ambas ramas
<div className={active ? 'flex items-center gap-2 text-primary' : 'flex items-center gap-2 text-muted'}>
// BIEN: base una vez, solo la clase condicional varía
<div className={cn('flex items-center gap-2', active ? 'text-primary' : 'text-muted')}>
// O con && para un solo estado
<div className={cn('flex items-center gap-2', active && 'text-primary')}>
```

Requiere importar `cn` desde `@/lib/utils`. Descubierto en Batch 3+4 review.

---

## Anti-patron: Raw button className duplicado en lugar de <Button>

Copiar un string largo de clases Tailwind en múltiples componentes de error en vez de usar el primitivo `<Button>` compartido. Crea drift silencioso cuando se actualiza el diseño.

```tsx
// MAL: className idéntico hardcodeado en ErrorBoundary.tsx Y RouteError.tsx
<button className="rounded-full bg-accent px-6 py-2 text-sm font-medium text-accent-foreground hover:bg-accent-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">

// BIEN: usar <Button> con className override solo para la forma
<Button className="rounded-full" onClick={reset}>Reintentar</Button>

// BIEN para not-found.tsx (Link como botón): usar asChild
<Button asChild size="sm"><Link href="/">Volver al inicio</Link></Button>
```

Descubierto en R3 Polish (enterprise-review). Afectó: `ErrorBoundary.tsx`, `RouteError.tsx`, `not-found.tsx`.
