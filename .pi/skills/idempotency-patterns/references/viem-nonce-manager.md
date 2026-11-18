# Operator Nonce Queue (Transaction Idempotency)

El operator envia transacciones on-chain. Para evitar nonce collisions y duplicados.

> Versiones de referencia: repo pin `viem@2.57.16` (`apps/worker`, `apps/web`, root), estable `2.58.0` (2026-11-17). Fuente: https://github.com/wevm/viem/releases

## Opcion A: viem `nonceManager` nativo (es lo que el worker usa, viem >= 2.16)

Desde viem 2.16, `viem/accounts` exporta un `nonceManager` que maneja la asignacion automatica de nonces a nivel de account. Mas simple que `async-mutex` manual.

```typescript
// apps/worker/src/lib/operator-account.ts
import { privateKeyToAccount, nonceManager } from 'viem/accounts'

// Account con nonceManager: viem incrementa automaticamente entre tx concurrentes
export const operatorAccount = privateKeyToAccount(
  process.env.OPERATOR_PRIVATE_KEY as `0x${string}`,
  { nonceManager },
)

// Uso: tx concurrentes obtienen nonces secuenciales sin race conditions
const [hash1, hash2] = await Promise.all([
  walletClient.writeContract({ account: operatorAccount, ...tx1 }),
  walletClient.writeContract({ account: operatorAccount, ...tx2 }),
])
```

En el repo el import vive en `apps/worker/src/operator/clients.ts`:
`privateKeyToAccount(cfg.operatorPrivateKey, { nonceManager })`.

## Los tres fixes de viem que tocan esta seccion

| Version | Cambio | Efecto en el operator |
|---|---|---|
| 2.57.15 | `sendTransactionSync`/`writeContractSync` ya no fallan ni liberan el nonce cuando el nodo acepto la tx pero corto la espera del receipt (`eth_sendRawTransactionSync`, error code 4), incluso sin hash en el error; y `fallback` deja de reenviar esa tx al siguiente nodo | Un code 4 devolvia fallo con la tx ya aceptada: el retry creaba una **segunda tx** y el nonce liberado se reusaba |
| 2.57.15 | `NonceManager.reset` acepta `nonce`, y `sendTransaction`/`sendTransactionSync` lo setean al nonce consumido cuando el send falla despues de `consume` | Antes un fallo de red dejaba un hueco en la secuencia y todas las tx siguientes quedaban atascadas detras |
| 2.57.18 | `waitForTransactionReceipt` acepta `signal` (AbortSignal): corta la espera y rechaza con la razon del signal | Cierra el step de la saga por deadline sin dejar la espera colgada |

Fuente: https://github.com/wevm/viem/releases/tag/viem%402.57.15 · https://github.com/wevm/viem/releases/tag/viem%402.57.18

```typescript
// Espera acotada: el step no queda colgado si el RPC deja de responder
const receipt = await publicClient.waitForTransactionReceipt({
  hash,
  signal: AbortSignal.timeout(90_000),
})
```

**Carga**: todas las resoluciones de duelo comparten un operator y una unica secuencia de nonces. Un nonce filtrado congela la cola completa — no es un detalle de estilo.

**Tradeoff**: viem nativo es in-memory. Si necesitas persistencia entre restarts del worker (multi-instance), combinar con Redis INCR — ver skill `operator-wallet-management`.

## Opcion B: Mutex manual (cuando necesitas control total)

```typescript
// apps/worker/src/lib/nonce-queue.ts
import { Mutex } from 'async-mutex'

const nonceMutex = new Mutex()
let currentNonce: number | null = null

/**
 * Send a transaction with managed nonce.
 * Mutex ensures sequential nonce assignment — no gaps, no duplicates.
 */
export async function sendTransaction(
  fn: (nonce: number) => Promise<`0x${string}`>,
): Promise<`0x${string}`> {
  return nonceMutex.runExclusive(async () => {
    if (currentNonce === null) {
      currentNonce = await publicClient.getTransactionCount({ address: operatorAddress })
    }

    const nonce = currentNonce
    currentNonce++

    try {
      return await fn(nonce)
    } catch (error) {
      // Reset nonce on failure to re-sync
      currentNonce = null
      throw error
    }
  })
}
```
