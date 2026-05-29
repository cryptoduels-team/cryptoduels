---
title: React 19 API Changes (ref, use(), Context Provider syntax)
impact: MEDIUM
impactDescription: cleaner component definitions, context usage, and provider syntax
tags: react19, refs, context, hooks, use
---

## React 19 API Changes

> **⚠️ React 19+ only.** Skip this if you're on React 18 or earlier.

React 19.x introduce tres cambios de API que afectan directamente la composicion:
1. `ref` como prop regular (sin `forwardRef`)
2. `use()` reemplaza `useContext()` con capacidad condicional
3. Context Provider como elemento directo (sin `.Provider`)

---

### 1. ref como prop regular (sin forwardRef)

**Incorrecto (forwardRef en React 19):**

```tsx
const ComposerInput = forwardRef<TextInput, Props>((props, ref) => {
  return <TextInput ref={ref} {...props} />
})
```

**Correcto (ref como prop regular):**

```tsx
function ComposerInput({ ref, ...props }: Props & { ref?: React.Ref<TextInput> }) {
  return <TextInput ref={ref} {...props} />
}
```

---

### 2. use() en lugar de useContext() — con lectura condicional

**Incorrecto (useContext en React 19):**

```tsx
const value = useContext(MyContext)
```

**Correcto (use() en lugar de useContext()):**

```tsx
const value = use(MyContext)
```

**Ventaja clave: `use()` puede llamarse condicionalmente**, algo imposible con `useContext()`:

```tsx
function DuelCard({ duel }: { duel: Duel }) {
  // Solo leer el contexto de admin si el usuario tiene rol admin
  if (duel.requiresAdminContext) {
    const adminCtx = use(AdminContext)  // ✅ Condicional OK con use()
    return <AdminDuelView duel={duel} admin={adminCtx} />
  }
  return <PublicDuelView duel={duel} />
}
```

`use()` es compatible con Suspense: si se le pasa una Promise, suspende el componente hasta que resuelve.

---

### 3. Context Provider — sintaxis simplificada en React 19

En React 19, el Context puede usarse directamente como Provider sin `.Provider`:

**React 18 (y antes):**

```tsx
<WalletContext.Provider value={{ state, actions }}>
  {children}
</WalletContext.Provider>
```

**React 19+ (forma preferida):**

```tsx
<WalletContext value={{ state, actions }}>
  {children}
</WalletContext>
```

Ambas formas funcionan en React 19, pero la forma directa es la preferida. En Next.js 16, los Context Providers siempre van en Client Components (`'use client'`).

---

### 4. `<Activity>` y `<ViewTransition>` — React 19.2 (estable en Next.js 16)

**`<Activity mode="visible|hidden">`**: Mantiene estado de UI en segundo plano
sin desmontarla. Alternativa a mount/unmount condicional cuando se quiere
preservar estado (ej: tabs, drawers).

```tsx
// games/game-tabs.tsx
'use client'
import { Activity } from 'react'

export function GameTabs({ activeTab }: { activeTab: 'lobby' | 'leaderboard' }) {
  return (
    <>
      <Activity mode={activeTab === 'lobby' ? 'visible' : 'hidden'}>
        <LobbyView />         {/* Estado preservado aunque este hidden */}
      </Activity>
      <Activity mode={activeTab === 'leaderboard' ? 'visible' : 'hidden'}>
        <LeaderboardView />
      </Activity>
    </>
  )
}
```

**`<ViewTransition>`**: Anima elementos entre estados con la View Transitions API
del browser. Solo activa con `startTransition`, Suspense, o `useDeferredValue`.

```tsx
// app/(games)/layout.tsx (Server Component)
// next.config.ts: viewTransition: true (requerido)
import { ViewTransition } from 'react'

export default function GamesLayout({ children }: { children: React.ReactNode }) {
  return <ViewTransition>{children}</ViewTransition>
}
```

Gotchas:
- `<ViewTransition>` en el root anima TODO — usar `"none"` en hijos para excluir
- Solo DOM (no React Native aun)
- Browser support: Chrome/Edge/Firefox 111+, Safari 16.4+

### 5. Promise hoisting — streaming server→client sin waterfalls

Fetch en el Server Component, pasa la Promise SIN await al Client Component,
desempaqueta con `use()` + `<Suspense>`. Las Promises del servidor son estables
entre re-renders; las del cliente se recrean en cada render.

```tsx
// app/(wallet)/page.tsx — Server Component
import { WalletBalance } from '@/wallet/wallet-balance'

// NO await — pasar Promise directamente
export default function WalletPage() {
  const balancePromise = getUserBalance(playerId)  // empieza fetch YA
  return (
    <Suspense fallback={<BalanceSkeleton />}>
      <WalletBalance promise={balancePromise} />
    </Suspense>
  )
}

// wallet/wallet-balance.tsx — Client Component
'use client'
import { use } from 'react'

export function WalletBalance({ promise }: { promise: Promise<Balance> }) {
  const balance = use(promise)  // suspende hasta que resuelve
  return <span>{formatUnits(balance.amount, 6)} USDC</span>
}
```

**Por que importa en CryptoDuels**: los balances deben mostrarse sin bloquear
el render de la pagina. Con este patron, la pagina llega al cliente de inmediato
y el balance se streama cuando esta listo — sin fetch extra desde el cliente.

**Regla**: `async/await` en Server Components para datos criticos (bloquean render);
Promise hoisting + `use()` para datos secundarios (no bloquean, streaman).

---

### Resumen de cambios React 19 en composicion

| API | React 18 | React 19+ |
|-----|----------|-----------|
| Ref forwarding | `forwardRef(...)` | `{ ref, ...props }` como prop |
| Leer contexto | `useContext(Ctx)` | `use(Ctx)` |
| Lectura condicional | ❌ no permitido | ✅ `use()` dentro de `if`/loops |
| Proveedor de contexto | `<Ctx.Provider value>` | `<Ctx value>` |
| Estado de UI oculta | mount/unmount | `<Activity mode="hidden">` |
| Animaciones de nav | manual CSS | `<ViewTransition>` |
| Datos secundarios (streaming) | `useEffect` + fetch cliente | Promise hoisting + `use()` |
