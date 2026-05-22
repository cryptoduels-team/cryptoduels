---
title: Server/Client component composition in Next.js 16
impact: HIGH
impactDescription: optimal bundle size and interactivity through correct boundary placement
tags: nextjs, server-components, client-components, composition, app-router
---

## Composicion Server/Client en Next.js 16

En Next.js 16.2 con App Router, los componentes son Server Components por
defecto. Solo agregar `'use client'` cuando se necesita interactividad
(estado, efectos, browser APIs). La composicion correcta reduce el bundle
de JavaScript enviado al cliente.

**Incorrecto: marcar todo como Client Component**

```tsx
'use client' // Innecesario — hace que TODO sea client-side

import { DuelList } from '@/duels/duel-list'
import { DuelFilters } from '@/duels/duel-filters'

export default function LobbyPage() {
  return (
    <div>
      <DuelList />      {/* Solo muestra datos — deberia ser Server */}
      <DuelFilters />   {/* Tiene estado — necesita ser Client */}
    </div>
  )
}
```

**Correcto: Server Components por defecto, Client solo donde necesario**

```tsx
// app/(lobby)/page.tsx — Server Component (default)
import { DuelList } from '@/lobby/duel-list'       // Server Component
import { DuelFilters } from '@/lobby/duel-filters'  // Client Component

export default function LobbyPage() {
  return (
    <div>
      <DuelFilters />
      <DuelList />
    </div>
  )
}
```

```tsx
// lobby/duel-filters.tsx
'use client'  // Necesita useState para filtros interactivos

import { useState } from 'react'

export function DuelFilters() {
  const [tier, setTier] = useState<string>('all')
  // ...
}
```

```tsx
// lobby/duel-list.tsx — Server Component, sin 'use client'
export async function DuelList() {
  const duels = await fetchActiveDuels()
  return (
    <ul>
      {duels.map(duel => <DuelCard key={duel.id} duel={duel} />)}
    </ul>
  )
}
```

### Patron: Server Component como children de Client Component

Pasar Server Components como `children` de Client Components para mantener
contenido server-rendered dentro de wrappers interactivos:

```tsx
// app/(games)/coin-flip/page.tsx — Server Component
import { GameLayout } from '@/games/game-layout'  // Client (animaciones)
import { GameRules } from '@/games/game-rules'     // Server (estatico)

export default function CoinFlipPage() {
  return (
    <GameLayout game="coin-flip">
      <GameRules game="coin-flip" />  {/* Server-rendered dentro de Client */}
    </GameLayout>
  )
}
```

```tsx
// games/game-layout.tsx
'use client'

export function GameLayout({
  game,
  children
}: {
  game: string
  children: React.ReactNode
}) {
  // Animaciones con Framer Motion, estado del juego, etc.
  return (
    <motion.div>
      <GameHeader game={game} />
      {children}  {/* Server Components renderizados en el servidor */}
    </motion.div>
  )
}
```

### Patron: Context providers en el boundary

Los compound components con Context necesitan `'use client'` porque Context
es una API de cliente. Estructurar el provider en el boundary:

```tsx
// wallet/wallet-provider.tsx
'use client'

import { createContext, use } from 'react'

const WalletContext = createContext<WalletContextValue | null>(null)

export function WalletProvider({ children }: { children: React.ReactNode }) {
  // Estado del wallet, conexion, balances...
  return (
    <WalletContext value={{ state, actions, meta }}>
      {children}
    </WalletContext>
  )
}

export function useWallet() {
  const ctx = use(WalletContext)
  if (!ctx) throw new Error('useWallet must be used within WalletProvider')
  return ctx
}
```

### Patron: "Push clients down" — minimizar bundle JS

Marcar `'use client'` en el componente interactivo especifico, NO en el layout
padre. El layout (o pagina) permanece como Server Component.

```tsx
// app/layout.tsx — Server Component (default)
import Search from '@/lobby/search'    // 'use client' internamente
import Logo from '@/lobby/logo'        // Server Component

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <nav>
        <Logo />       {/* Server — no JS enviado */}
        <Search />     {/* Client — solo este componente */}
      </nav>
      <main>{children}</main>
    </>
  )
}
```

### Patron: Proteger modulos server-only

Usar el package `server-only` para evitar que codigo con secrets o logica
sensible se importe accidentalmente en Client Components:

```bash
pnpm add server-only
```

```ts
// lib/worker-api.ts — solo puede usarse en Server Components
import 'server-only'

export async function getWorkerSecret() {
  return process.env.WORKER_SECRET  // No se expone al cliente
}
```

Si se importa en un Client Component, **Next.js lanza un error en build time** —
no en runtime. El package `client-only` hace lo inverso para codigo browser.

### Patron: Envolver third-party components sin `'use client'`

Si una libreria (ej: `acme-carousel`) usa `useState` pero no tiene `'use client'`,
crear un wrapper minimo:

```tsx
// lobby/carousel-wrapper.tsx
'use client'
import { Carousel } from 'acme-carousel'
export default Carousel
```

Esto permite usar el carousel en Server Components sin errors.

### Reglas clave para CryptoDuels

1. **Server Components por defecto** — no agregar `'use client'` sin razon
2. **`'use client'` solo para**: useState, useEffect, event handlers, browser APIs,
   Framer Motion, Wagmi hooks, Context providers
3. **Composicion via children**: pasar Server Components como children de Client
   Components — el RSC payload contiene referencias, no codigo
4. **Dominio-first**: cada dominio (`games/`, `wallet/`, `lobby/`) decide sus
   propios boundaries — no hay regla global
5. **shadcn/ui**: los componentes shadcn son Client Components (usan Radix que
   necesita DOM) — importarlos dentro de Client Components o como hojas
6. **`server-only`**: usar en cualquier modulo que accede a `WORKER_SECRET`,
   `RPC_URL`, o llama directamente al worker interno
7. **Push clients down**: `'use client'` en el componente interactivo especifico,
   nunca en el layout o pagina padre

### Referencias

- [Next.js Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) (actualizado 2026-05-19)
- [Composition Patterns](https://nextjs.org/docs/app/building-your-application/rendering/composition-patterns)
- [use client directive](https://nextjs.org/docs/app/api-reference/directives/use-client)
