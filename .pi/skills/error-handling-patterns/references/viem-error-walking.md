# viem error walking — BaseError.walk + ContractFunctionRevertedError

Detalle completo del patron en Contract Interactions con viem 2.x.

## Patron en Contract Interactions (viem 2.x — preferido)

Usar `BaseError.walk()` + `ContractFunctionRevertedError` para capturar custom errors. Es idiomatico viem 2.x: navega la cadena de errores envueltos (transport → contract → revert) hasta el revert real, sin decodificar manualmente con `decodeErrorResult`.

```typescript
import { BaseError, ContractFunctionRevertedError } from 'viem'

async function createDuel(player1: Address, player2: Address, tierId: bigint) {
    try {
        // Pre-validate via simulateContract — devuelve revert antes de gastar gas
        await publicClient.simulateContract({
            address: vaultAddress,
            abi: vaultAbi,
            functionName: 'createDuel',
            args: [player1, player2, tierId],
            account: operatorAccount,
        })
        return await vaultContract.write.createDuel([player1, player2, tierId])
    } catch (error) {
        if (error instanceof BaseError) {
            const revert = error.walk(e => e instanceof ContractFunctionRevertedError)
            if (revert instanceof ContractFunctionRevertedError) {
                const errorName = revert.data?.errorName ?? ''
                const args = revert.data?.args ?? []
                // Mapear custom errors del contrato a errores tipados del worker,
                // preservando el revert original como cause (ES2022)
                if (errorName === 'InsufficientBalance') {
                    throw new InsufficientBalanceError(
                        `Player balance too low for tier ${tierId}`,
                        { cause: revert },
                    )
                }
                if (errorName === 'PlayerAlreadyInDuel') {
                    throw new AlreadyInDuelError(`Player already in active duel`, { cause: revert })
                }
            }
        }
        throw error // Re-throw inesperados con su stack original
    }
}
```

**Por que `walk()` y no `decodeErrorResult`**: viem envuelve el revert en multiples capas (`TransactionExecutionError` → `ContractFunctionExecutionError` → `ContractFunctionRevertedError`). `walk()` recorre la cadena y devuelve la primera capa que matchea el predicado. `decodeErrorResult` es bajo nivel — solo decodifica calldata raw — y no maneja la jerarquia de errores. Reservalo para cuando recibis hex data fuera de un try/catch (logs, traces).

**Reglas viem error handling**:

- Comprobar siempre `error instanceof BaseError` antes de `walk()` — proteccion frente a errores no-viem (red caida, JSON parse, etc).
- Verificar el revert match con `instanceof ContractFunctionRevertedError` (no solo truthy).
- Incluir el custom error en el ABI (sino `errorName` queda vacio).
- Para `simulateContract` errors: misma logica — ahorra gas porque el revert se detecta antes de firmar.

## Error.cause walking — flattenErrorChain

`Error.cause` es el estandar para encadenar errores preservando el original. Reemplaza patrones legacy como `error.originalError` o `error.inner`.

```typescript
// Capa baja: viem revert
try {
    await vault.write.createDuel([...args])
} catch (revert) {
    // Capa media: worker domain error con contexto del revert
    throw new Error('createDuel failed for tier ' + tierId, { cause: revert })
}
```

**Walking the chain** (Node 17.3+ ya log a `cause` recursivamente, pero para error tracking y log drains conviene formatearlo):

```typescript
function flattenErrorChain(err: unknown, depth = 0, max = 5): Array<{ name: string; message: string }> {
    const out: Array<{ name: string; message: string }> = []
    let current: unknown = err
    while (current && depth < max) {
        if (current instanceof Error) {
            out.push({ name: current.name, message: current.message })
            current = current.cause
        } else {
            out.push({ name: 'NonError', message: String(current) })
            break
        }
        depth++
    }
    return out
}

logger.error('duel_create_failed', { chain: flattenErrorChain(err), duelId, tierId })
```
