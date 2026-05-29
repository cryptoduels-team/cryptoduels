---
title: Composable Caching with 'use cache' in Next.js 16
impact: HIGH
impactDescription: opt-in explicit caching with compiler-assisted cache keys; replaces unstable_cache
tags: nextjs, use-cache, caching, server-components, composition, ppr, redis, remote
last-verified: '2026-05-29'
---

## Caching composable con `'use cache'` (Next.js 16 estable)

> **Next.js 16+ only.** Requiere `cacheComponents: true` en `next.config.ts`.
> Reemplaza `unstable_cache`. No disponible en static exports.

`'use cache'` es una directiva que cachea el valor de retorno de funciones y
componentes async. El compilador genera la cache key automaticamente a partir
de argumentos y closures. A diferencia de las versiones anteriores del App
Router, el caching es **completamente opt-in** — todo ejecuta en request time
por defecto.

### Habilitar

```ts
// next.config.ts
const nextConfig = {
  cacheComponents: true,
}
export default nextConfig
```

---

### Patron 1: Cachear un componente Server

```tsx
// lobby/duel-list.tsx — Server Component
import { cacheLife } from 'next/cache'

export async function DuelList() {
  'use cache'
  cacheLife('seconds')  // stale: corto — los duelos cambian frecuente

  const duels = await fetchActiveDuels()
  return (
    <ul>
      {duels.map(duel => <DuelCard key={duel.id} duel={duel} />)}
    </ul>
  )
}
```

`cacheLife` built-in profiles: `'seconds'`, `'minutes'`, `'hours'`, `'days'`,
`'weeks'`, `'max'`. Cada profile define `stale` (client), `revalidate` (server),
`expire`.

---

### Patron 2: Cachear una funcion de datos

```tsx
// wallet/balance-query.ts
import { cacheLife, cacheTag } from 'next/cache'
import 'server-only'

export async function getUserBalance(playerId: string) {
  'use cache'
  cacheLife('minutes')
  cacheTag(`balance:${playerId}`)  // Para invalidacion granular

  const balance = await db.balances.findUnique({ where: { playerId } })
  return balance
}
```

---

### Patron 3: Composicion con children/slots — pass-through

Los `children` y otros slots JSX se pasan **a traves** del cache sin afectar
la cache key — el contenido dinamico convive con el wrapper cacheado.

```tsx
// app/(lobby)/page.tsx — Server Component (no cacheado)
export default async function LobbyPage() {
  const liveData = await getLiveMetrics()  // dinamico, request-time

  return (
    <CachedShell>
      <LiveMetrics data={liveData} />  {/* No cacheado, slot dinamico */}
    </CachedShell>
  )
}

// lobby/cached-shell.tsx
async function CachedShell({ children }: { children: React.ReactNode }) {
  'use cache'
  cacheLife('hours')

  const config = await fetchLobbyConfig()
  return (
    <main>
      <LobbyHeader config={config} />  {/* Cacheado */}
      {children}                        {/* Pass-through, no afecta cache key */}
    </main>
  )
}
```

**Regla clave**: no introspeccionar `children` dentro del scope cacheado.
Solo usarlo como slot de salida en el JSX retornado.

---

### Patron 4: Pasar Server Actions a traves de cache

```tsx
// app/(wallet)/page.tsx — Server Component
import CachedWithdrawForm from '@/wallet/cached-withdraw-form'

async function processWithdraw(formData: FormData) {
  'use server'
  return await workerApi.withdraw(formData.get('amount') as string)
}

export default function WithdrawPage() {
  return <CachedWithdrawForm action={processWithdraw} />
}

// wallet/cached-withdraw-form.tsx
async function CachedWithdrawForm({
  action,
}: {
  action: (fd: FormData) => Promise<WithdrawResult>
}) {
  'use cache'
  cacheLife('hours')
  // NO llamar action() aqui — solo pasar como prop
  return <WithdrawFormClient action={action} />
}
```

---

### Patron 5: Invalidacion con cacheTag + updateTag

```tsx
// wallet/balance-query.ts
export async function getUserBalance(playerId: string) {
  'use cache'
  cacheTag(`balance:${playerId}`)
  return await db.balances.findUnique({ where: { playerId } })
}
```

```tsx
// wallet/withdraw-action.ts
'use server'
import { updateTag } from 'next/cache'

export async function withdrawAction(playerId: string, amount: bigint) {
  await workerApi.withdraw(playerId, amount)
  updateTag(`balance:${playerId}`)  // Read-your-writes: el usuario ve el nuevo balance YA
}
```

`updateTag` (Server Actions only): invalida y rellee en el mismo request.
`revalidateTag(tag, 'max')`: invalida con SWR — el usuario ve el dato cacheado
hasta que el background revalida. Usar `updateTag` para casos interactivos
(el usuario acaba de hacer una accion y espera ver el resultado).

---

### Patron 6: `'use cache: remote'` para deploys multi-instancia

En Railway (donde corre CryptoDuels), cada instancia tiene su propio LRU
en memoria. Para cache compartida entre instancias, usar `'use cache: remote'`.

```ts
// next.config.ts
const nextConfig = {
  cacheComponents: true,
  cacheHandlers: {
    remote: require.resolve('./cache-handler-redis.js'),
  },
}
```

```tsx
// lobby/duel-list.tsx
export async function DuelList() {
  'use cache: remote'  // Almacena en Redis, compartido entre instancias
  cacheLife('seconds')
  cacheTag('duels:active')

  const duels = await fetchActiveDuels()
  return <ul>{duels.map(d => <DuelCard key={d.id} duel={d} />)}</ul>
}
```

Reglas de anidamiento:
- VALIDO: `remote` dentro de `remote`, `remote` dentro de `cache` regular
- INVALIDO: `remote` dentro de `private`, `private` dentro de `remote`

> En CryptoDuels con Railway: usar `'use cache: remote'` para `duels:active` y
> `balance:{playerId}` — son los datos mas compartidos entre usuarios/instancias.

---

### Gotchas criticos

| Problema | Causa | Solucion |
|---------|-------|---------|
| Build timeout (50s) | Pasar Promise de `cookies()` como prop a `use cache` | Resolver `cookies()` fuera y pasar el valor, no la Promise |
| `React.cache` aislado | `React.cache` tiene scope propio dentro de `use cache` | Pasar datos como argumentos, no via `React.cache` |
| No en static exports | `use cache` requiere servidor | No usar en proyectos con `output: 'export'` |
| Serverless: cache no persiste | Cada instancia tiene su propio LRU | Usar `'use cache: remote'` con `cacheHandlers` (Redis/KV) |
| **Edge Runtime incompatible** | `'use cache'` requiere Node.js runtime | En Edge usar `fetch()` con `cache` + `next.revalidate` |
| Soft tags (auto) | Next.js genera tags internos prefijados `_N_T_` por ruta | No mezclar con tus propios tags — no colisionan pero ayuda saberlo |

```tsx
// ❌ Incorrecto — build timeout
async function Dynamic() {
  const cookieStore = cookies()
  return <Cached promise={cookieStore} />  // Pasa Promise de runtime
}

// ✅ Correcto — resolver fuera del scope cacheado
async function Dynamic() {
  const store = await cookies()
  const sessionId = store.get('session')?.value
  return <Cached sessionId={sessionId} />  // Pasa valor serializable
}
```

### Debug

```bash
NEXT_PRIVATE_DEBUG_CACHE=1 pnpm dev
```

Los logs en dev muestran con prefijo `Cache` el resultado de funciones cacheadas.

### Contexto CryptoDuels

| Dominio | Que cachear | Profile | Tag |
|---------|------------|---------|-----|
| `lobby/` | Lista de duelos activos | `'seconds'` | `duels:active` |
| `games/` | Configuracion de juegos | `'days'` | `games:config` |
| `wallet/` | Balance de usuario | `'minutes'` | `balance:{playerId}` |
| `auth/` | NO cachear — SIWE es request-time | — | — |

### Referencias

- [use cache directive](https://nextjs.org/docs/app/api-reference/directives/use-cache) (Next.js docs, 2026-05-19)
- [Composable Caching with Next.js](https://nextjs.org/blog/composable-caching)
- [Cache Components (Next.js 16 blog)](https://nextjs.org/blog/next-16#cache-components)
- [cacheLife API](https://nextjs.org/docs/app/api-reference/functions/cacheLife)
- [cacheTag API](https://nextjs.org/docs/app/api-reference/functions/cacheTag)
