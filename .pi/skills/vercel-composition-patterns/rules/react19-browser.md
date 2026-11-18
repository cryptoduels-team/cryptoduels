---
title: Optar un componente fuera del server rendering con browser()
impact: MEDIUM
impactDescription: elimina los hacks mounted/window del render y deja que Suspense gestione el fallback
tags: composition, react19, ssr, suspense
---

## browser() en lugar de mounted/window

`browser()` (react-dom, React 19.3+) devuelve un valor que solo resuelve en el
cliente. `use(browser())` suspende en el servidor y no suspende en el cliente:
el HTML inicial muestra el fallback del `<Suspense>` mas cercano y, tras
hidratar, el componente renderiza normal. Sustituye los dos hacks clasicos.

**Incorrecto:**

```tsx
function TimeZone() {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted) return null
  return <p>{new Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
}
```

**Correcto:**

```tsx
import { use, Suspense } from 'react'
import { browser } from 'react-dom'

function TimeZone() {
  use(browser())
  return <p>{new Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
}

export function DuelClock() {
  return (
    <Suspense fallback={<ClockSkeleton />}>
      <TimeZone />
    </Suspense>
  )
}
```

`use()` puede llamarse tras un early return, asi que el componente solo
suspende cuando no recibio el dato por props:

```tsx
function TimeZone({ defaultValue }: { defaultValue?: string }) {
  if (defaultValue) return <p>{defaultValue}</p>
  use(browser()) // solo suspende si no hay valor inicial
  return <p>{new Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
}
```

**CryptoDuels**: la UI que de verdad necesita APIs del browser (zona horaria del
dispositivo, cadena activa del wallet) va dentro de un `<Suspense>`; no se usa
para esconder datos que el Server Component ya puede resolver.

Reference: [React 19.3](https://react.dev/blog/2026/09/09/react-19-3)
