---
title: Renderizar Context directamente desde un Server Component
impact: HIGH
impactDescription: elimina el wrapper Provider que solo reenvia una prop del servidor
tags: composition, context, rsc, nextjs
---

## `<Context value>` en RSC, sin Provider wrapper

React 19.3 permite que un Server Component importe y **renderice** un Context
definido en un modulo `'use client'`, sin exportar un componente wrapper que
solo reenvia la prop. El Server Component sigue sin poder **crear** el Context:
`createContext` vive en el modulo cliente.

**Incorrecto (wrapper que solo pasa la prop):**

```tsx
// wallet/context/WalletContext.tsx
'use client'
export const WalletContext = createContext<WalletContextValue | null>(null)
export function WalletProvider({ value, children }) {
  return <WalletContext value={value}>{children}</WalletContext>
}

// app/layout.tsx (server)
export default async function Layout({ children }) {
  const session = await getSession()
  return <WalletProvider value={session}>{children}</WalletProvider>
}
```

**Correcto (19.3+):**

```tsx
// wallet/context/WalletContext.tsx
'use client'
export const WalletContext = createContext<WalletContextValue | null>(null)

// app/layout.tsx (server)
import { WalletContext } from '@/wallet/context/WalletContext'

export default async function Layout({ children }) {
  const session = await getSession()
  return <WalletContext value={session}>{children}</WalletContext>
}
```

Mantener el wrapper solo cuando aporte algo mas que reenviar la prop
(estado propio, efectos, composicion de varios contextos).

**CryptoDuels**: util para inyectar la sesion SIWE ya resuelta en el servidor
en contextos que hoy envuelven el arbol sin ninguna logica extra. Los
consumidores siguen leyendo con `useContext` (incondicional) o `use`
(condicional).

Reference: [React 19.3](https://react.dev/blog/2026/09/09/react-19-3)
