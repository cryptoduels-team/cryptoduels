# CryptoDuels Domain State Machines — Operator, Wallet & Commit-Reveal

> Continuación de [`cryptoduels-machines.md`](cryptoduels-machines.md).
> Máquinas 4 (Operator Transaction), 5 (Wallet UI) y apéndice Commit-Reveal.
> Resumen + invariants en el SKILL.md padre.

---

## 4. Operator Transaction

### States & Transitions

```typescript
// packages/shared/src/operator-tx.ts

export const OPERATOR_TX_STATES = [
  'PENDING_NONCE',  // esperando nonce de la queue
  'SIGNED',         // tx firmada, lista para broadcast
  'BROADCAST',      // enviada a la red
  'MINING',         // en mempool, esperando inclusión
  'CONFIRMED',      // receipt con status==1, N confirmaciones
  'FAILED',         // revert on-chain o timeout de mining
] as const

export type OperatorTxState = typeof OPERATOR_TX_STATES[number]

export const OPERATOR_TX_TRANSITIONS: Record<OperatorTxState, OperatorTxState[]> = {
  PENDING_NONCE: ['SIGNED'],
  SIGNED:        ['BROADCAST'],
  BROADCAST:     ['MINING'],
  MINING:        ['CONFIRMED', 'FAILED'],
  CONFIRMED:     [],  // terminal
  FAILED:        [],  // terminal — retry logic externa a la machine
}
```

### Guards

```typescript
export const operatorTxGuards = {
  nonceAcquired(ctx: { nonce: number | null }): boolean {
    return ctx.nonce !== null
  },
  txBroadcast(ctx: { txHash: string | null }): boolean {
    return ctx.txHash !== null
  },
  receiptSuccess(ctx: { receiptStatus: number | null }): boolean {
    return ctx.receiptStatus === 1
  },
  receiptFailed(ctx: { receiptStatus: number | null }): boolean {
    return ctx.receiptStatus === 0
  },
  miningTimedOut(ctx: { broadcastAtMs: number; miningTimeoutMs: number }): boolean {
    return Date.now() - ctx.broadcastAtMs > ctx.miningTimeoutMs
  },
  sufficientConfirmations(ctx: { confirmations: number; minConfirmations: number }): boolean {
    return ctx.confirmations >= ctx.minConfirmations
  },
} as const
```

### Anti-Patrones

| Anti-patrón | Correcto |
|---|---|
| Reutilizar nonce sin reset explícito | Cola de nonces serializada; 1 tx por nonce |
| Retry en revert de negocio | Solo retry en timeout de red o gas. Revert = bug a investigar |
| Ignorar `receipt.status == 0` | Siempre verificar status del receipt; no asumir éxito por txHash |
| `FAILED → SIGNED` sin incrementar gas | Si fue timeout de mining, retry con gas bump + mismo nonce |
| Múltiples workers enviando txs en paralelo | Un operador por chain; mutex o queue serializada |

---

## 5. Wallet UI

### States & Transitions (useReducer)

```typescript
// apps/web/src/wallet/use-wallet-machine.ts

type WalletState =
  | 'DISCONNECTED'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'APPROVING'
  | 'APPROVE_CONFIRMED'
  | 'DEPOSITING'
  | 'DEPOSITED'

type WalletEvent =
  | { type: 'CONNECT_REQUESTED' }
  | { type: 'CONNECTED'; address: string; balance: bigint }
  | { type: 'CONNECT_FAILED' }
  | { type: 'APPROVE_SUBMITTED' }
  | { type: 'APPROVE_CONFIRMED' }
  | { type: 'APPROVE_FAILED' }
  | { type: 'DEPOSIT_SUBMITTED' }
  | { type: 'DEPOSIT_CONFIRMED' }
  | { type: 'DEPOSIT_FAILED' }
  | { type: 'DISCONNECT' }

type WalletContext = { address: string | null; balance: bigint; error: string | null }
type WalletMachineState = { state: WalletState; context: WalletContext }

const WALLET_TRANSITIONS: Record<WalletState, WalletState[]> = {
  DISCONNECTED:      ['CONNECTING'],
  CONNECTING:        ['CONNECTED', 'DISCONNECTED'],
  CONNECTED:         ['APPROVING', 'DISCONNECTED'],
  APPROVING:         ['APPROVE_CONFIRMED', 'CONNECTED'],  // CONNECTED en caso de fallo
  APPROVE_CONFIRMED: ['DEPOSITING'],
  DEPOSITING:        ['DEPOSITED', 'APPROVE_CONFIRMED'],  // APPROVE_CONFIRMED en caso de fallo
  DEPOSITED:         ['DISCONNECTED'],
}

function walletReducer(state: WalletMachineState, event: WalletEvent): WalletMachineState {
  const { state: current, context } = state
  const allowed = WALLET_TRANSITIONS[current]

  switch (event.type) {
    case 'CONNECT_REQUESTED':
      if (!allowed.includes('CONNECTING')) return state
      return { state: 'CONNECTING', context: { ...context, error: null } }

    case 'CONNECTED':
      if (!allowed.includes('CONNECTED')) return state
      return { state: 'CONNECTED', context: { ...context, address: event.address, balance: event.balance } }

    case 'CONNECT_FAILED':
      return { state: 'DISCONNECTED', context: { ...context, error: 'Connection failed' } }

    case 'APPROVE_SUBMITTED':
      if (!allowed.includes('APPROVING')) return state
      return { state: 'APPROVING', context: { ...context, error: null } }

    case 'APPROVE_CONFIRMED':
      if (!allowed.includes('APPROVE_CONFIRMED')) return state
      return { state: 'APPROVE_CONFIRMED', context }

    case 'APPROVE_FAILED':
      return { state: 'CONNECTED', context: { ...context, error: 'Approval failed' } }

    case 'DEPOSIT_SUBMITTED':
      if (!allowed.includes('DEPOSITING')) return state
      return { state: 'DEPOSITING', context: { ...context, error: null } }

    case 'DEPOSIT_CONFIRMED':
      if (!allowed.includes('DEPOSITED')) return state
      return { state: 'DEPOSITED', context }

    case 'DEPOSIT_FAILED':
      return { state: 'APPROVE_CONFIRMED', context: { ...context, error: 'Deposit failed' } }

    case 'DISCONNECT':
      return { state: 'DISCONNECTED', context: { address: null, balance: 0n, error: null } }

    default:
      return state
  }
}

// Hook
export function useWalletMachine() {
  const [{ state, context }, dispatch] = useReducer(walletReducer, {
    state: 'DISCONNECTED',
    context: { address: null, balance: 0n, error: null },
  })
  return { state, context, dispatch }
}
```

### Guards específicos

```typescript
export const walletGuards = {
  // APPROVE_CONFIRMED es prerequisito para DEPOSITING — invariante wallet
  canDeposit(state: WalletState): boolean {
    return state === 'APPROVE_CONFIRMED'
  },
  // Exact approval (no unlimited) — USDC requirement
  exactApprovalAmount(ctx: { approvalAmount: bigint; tierAmount: bigint }): boolean {
    return ctx.approvalAmount === ctx.tierAmount
  },
} as const
```

### Mermaid

```mermaid
stateDiagram-v2
  [*] --> DISCONNECTED
  DISCONNECTED --> CONNECTING : connect wallet
  CONNECTING --> CONNECTED : wallet connected
  CONNECTING --> DISCONNECTED : connect failed
  CONNECTED --> APPROVING : submit USDC approve
  CONNECTED --> DISCONNECTED : disconnect
  APPROVING --> APPROVE_CONFIRMED : approve tx confirmed
  APPROVING --> CONNECTED : approve failed
  APPROVE_CONFIRMED --> DEPOSITING : submit deposit
  DEPOSITING --> DEPOSITED : deposit tx confirmed
  DEPOSITING --> APPROVE_CONFIRMED : deposit failed
  DEPOSITED --> DISCONNECTED : disconnect
```

---

## Commit-Reveal (Post-MVP)

> Game-specific, no es una machine de sesión/infraestructura. Documentado aquí como apéndice para no perder el detalle previo.

Máquina de 2 fases on-chain para juegos tipo RPS. Ver estado completo en [`references/domain-state-machines.md`](domain-state-machines.md) (archivo legacy, preservado para referencia histórica).

Estados principales: `idle → selecting → committing → committed → waiting-opponent → revealing → revealed → resolving → resolved` (+ timeouts: `commit-timeout`, `reveal-timeout`, `salt-lost`).

**Recordatorio crítico**: salt vía `crypto.getRandomValues(32 bytes)`, NUNCA `Math.random()`. Sin `duelId` en el commitment hash = replay attack.
