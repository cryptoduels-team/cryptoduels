---
title: Composicion con Actions, useActionState y useOptimistic
impact: HIGH
impactDescription: enables form composition with server-driven mutations, automatic pending states, and optimistic UI without manual boilerplate
tags: react19, actions, useActionState, useOptimistic, forms, server-actions
---

## Composicion con Actions de React 19

> **React 19+ only.** Skip si estas en React 18.

React 19 introduce **Actions** como primitiva de composicion: cualquier
funcion `async` pasada a `<form action={...}>` o consumida por
`useActionState`/`useOptimistic` se trata como una Action. Compone tres
piezas que antes requerian boilerplate manual:

1. **Pending state automatico** — `isPending` sin `useState` separado
2. **Optimistic UI** — `useOptimistic` para mostrar resultado antes del round-trip
3. **Server mutations** — funciones `"use server"` invocables como props sin endpoint

Estos hooks **componen** con compound components y providers — son la capa
de mutacion encima de la composicion existente.

### Patron 1: Form action con useActionState

**Incorrecto: gestion manual de pending/error**

```tsx
function DepositForm() {
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setIsPending(true)
    setError(null)
    const formData = new FormData(e.currentTarget as HTMLFormElement)
    const result = await depositUSDC(formData.get('amount'))
    if (result.error) setError(result.error)
    setIsPending(false)
  }

  return (
    <form onSubmit={handleSubmit}>
      <input name="amount" disabled={isPending} />
      <button disabled={isPending}>Depositar</button>
      {error && <p>{error}</p>}
    </form>
  )
}
```

**Correcto: useActionState compone pending + estado en una sola pieza**

```tsx
function DepositForm() {
  const [state, submitAction, isPending] = useActionState(
    async (_prev: DepositState, formData: FormData) => {
      const amount = formData.get('amount') as string
      const result = await depositUSDC(amount) // server function o async fn cliente
      return result
    },
    { error: null, txHash: null }
  )

  return (
    <form action={submitAction}>
      <input name="amount" disabled={isPending} />
      <button disabled={isPending}>Depositar</button>
      {state.error && <p>{state.error}</p>}
      {state.txHash && <p>Tx: {state.txHash}</p>}
    </form>
  )
}
```

`useActionState` reemplaza el triple `useState` (data + pending + error) por
una sola fuente de verdad. La firma `(prevState, formData) => nextState` es
un reducer asincrono.

### Patron 2: useOptimistic para feedback instantaneo

**Caso CryptoDuels: aceptar duelo en lobby**

```tsx
function DuelCard({ duel }: { duel: Duel }) {
  const [optimisticStatus, setOptimisticStatus] = useOptimistic(
    duel.status,
    (_current, newStatus: DuelStatus) => newStatus
  )

  async function handleAccept() {
    startTransition(() => {
      setOptimisticStatus('matching') // UI cambia YA
    })
    await acceptDuel(duel.id) // round-trip real
  }

  return (
    <Card>
      <Badge>{optimisticStatus}</Badge>
      <Button onClick={handleAccept} disabled={optimisticStatus !== 'open'}>
        Unirse
      </Button>
    </Card>
  )
}
```

`useOptimistic` debe usarse dentro de `startTransition` (o de una Action).
Cuando la promesa resuelve, React reconcilia automaticamente con el estado
real — no hay rollback manual.

### Patron 3: Action como prop entre Server y Client Components

Server Components pueden definir Server Functions y pasarlas como props a
Client Components. Esto compone el boundary server/client sin endpoints REST.

```tsx
// app/(lobby)/page.tsx — Server Component
import { LobbyClient } from './lobby-client'

async function joinDuelAction(duelId: string) {
  'use server'
  // Validacion server-side, mutacion DB, llamada a worker
  return await workerApi.joinDuel(duelId)
}

export default function LobbyPage() {
  return <LobbyClient onJoin={joinDuelAction} />
}
```

```tsx
// lobby-client.tsx — Client Component
'use client'

export function LobbyClient({
  onJoin,
}: {
  onJoin: (duelId: string) => Promise<JoinResult>
}) {
  const [state, submitAction, isPending] = useActionState(
    async (_prev: JoinResult | null, formData: FormData) => {
      return await onJoin(formData.get('duelId') as string)
    },
    null
  )

  return (
    <form action={submitAction}>
      <input type="hidden" name="duelId" value={duel.id} />
      <button disabled={isPending}>Unirse</button>
    </form>
  )
}
```

Notar que `LobbyClient` NO sabe que `onJoin` es una Server Function — la
trata como `async (id) => Promise<Result>`. Inversion de dependencias
clasica: el cliente depende de la firma, no de la implementacion.

### Patron 4: Componer Actions con compound components

Las Actions encajan con compound components — el provider expone la action,
los subcomponentes la consumen via context.

```tsx
const DuelFormContext = createContext<{
  state: DuelState
  submit: (fd: FormData) => void
  isPending: boolean
} | null>(null)

function DuelForm({
  action,
  children,
}: {
  action: (prev: DuelState, fd: FormData) => Promise<DuelState>
  children: ReactNode
}) {
  const [state, submit, isPending] = useActionState(action, INITIAL)

  return (
    <DuelFormContext.Provider value={{ state, submit, isPending }}>
      <form action={submit}>{children}</form>
    </DuelFormContext.Provider>
  )
}

DuelForm.Field = function Field({ name }: { name: string }) {
  const { isPending } = use(DuelFormContext)!
  return <input name={name} disabled={isPending} />
}

DuelForm.Submit = function Submit({ children }: { children: ReactNode }) {
  const { isPending } = use(DuelFormContext)!
  return <button type="submit" disabled={isPending}>{children}</button>
}

DuelForm.Error = function Error() {
  const { state } = use(DuelFormContext)!
  return state.error ? <p role="alert">{state.error}</p> : null
}
```

Uso:

```tsx
<DuelForm action={createDuelAction}>
  <DuelForm.Field name="amount" />
  <DuelForm.Field name="gameType" />
  <DuelForm.Error />
  <DuelForm.Submit>Crear duelo</DuelForm.Submit>
</DuelForm>
```

### Reglas clave

1. **Action = funcion async** pasable a `<form action>`, `useActionState`, o como prop
2. **`useActionState` reemplaza** el triple `useState(data) + useState(pending) + useState(error)`
3. **`useOptimistic` requiere** estar dentro de `startTransition` o una Action
4. **Server Functions (`"use server"`)** se pasan como props sin endpoint manual
5. **No mezclar** controlled inputs con form actions — preferir uncontrolled + FormData
6. **Reset automatico**: forms con action exitosa se resetean por defecto (escape: useActionState con state)

### Contexto CryptoDuels

Aplicacion directa en dominios:

| Dominio | Action |
| ------- | ------ |
| `wallet/` | DepositForm con useActionState (USDC approval + deposit) |
| `wallet/` | WithdrawForm con useOptimistic para balance preview |
| `duels/` | CreateDuelForm con Server Action que valida + llama al worker |
| `lobby/` | DuelCard con useOptimistic para join instantaneo |
| `auth/` | SIWE sign-in con useActionState para nonce + verify |

**Gotcha CryptoDuels**: las mutaciones on-chain (createDuel, deposit) NO
caben en una Server Action porque el worker maneja la transaccion. El
patron correcto es: la Action invoca el WS o REST del worker, NO firma
directamente. La Action es la *orquestadora*, no la ejecutora on-chain.

### Referencias

- [React 19 Actions](https://react.dev/blog/2024/12/05/react-19#actions)
- [useActionState](https://react.dev/reference/react/useActionState)
- [useOptimistic](https://react.dev/reference/react/useOptimistic)
- [Server Functions](https://react.dev/reference/rsc/server-functions)
- [Vercel: What's new in React 19](https://vercel.com/blog/whats-new-in-react-19)
