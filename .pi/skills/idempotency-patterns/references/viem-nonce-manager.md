# Operator Nonce Queue (Transaction Idempotency)

El operator envia transacciones on-chain. Para evitar nonce collisions y duplicados:

## Opcion A: viem 2.x `nonceManager` nativo (recomendado, viem >= 2.16)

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
