# Network helpers → `testClient` de viem

> Verificado: 2026-11-17. `contracts/test/**` **no** importa
> `@nomicfoundation/hardhat-network-helpers` ni usa `networkHelpers` de `network.create()`:
> cero ocurrencias en la suite. Bloques y tiempo se manipulan con el `TestClient` de viem, y los
> asserts van con `node:assert/strict` (no chai).

## Import

```typescript
import { network } from 'hardhat';
import assert from 'node:assert/strict';

const { viem } = await network.create();
const testClient = await viem.getTestClient();
```

`networkHelpers` **existe** en la API de HH3 (`await network.create()` lo expone), pero adoptarlo no es
un requisito: es una optimización de snapshots. Si se adopta, moverlo dentro del fixture y comprobar que
la conexión no se cierra antes del test.

## Mining

### `testClient.mine({ blocks })`

```typescript
await testClient.mine({ blocks: 1 });     // 1 bloque
await testClient.mine({ blocks: 301 });   // ventana de reveal / CANCEL_DELAY
```

**CryptoDuels**: cada `write` mina su propio bloque. Para que una tx caiga en el bloque `deadline - 1`
se mina a `deadline - 2`. Contar un bloque de más rompe el test (ver `test/duel-expiration.test.ts`).

### `Number()` antes de pasar el delta

```typescript
// correcto
await testClient.mine({ blocks: Number(revealAt - BigInt(receipt.blockNumber)) + 2 });
// mal: BigInt no entra en el parámetro `blocks`
```

## Time

### `evm_increaseTime` no mina

```typescript
import { toHex } from 'viem';

await testClient.request({ method: 'evm_increaseTime', params: [toHex(65n)] });
await testClient.mine({ blocks: 1 }); // sin esto, el timestamp aún no avanzó para la próxima tx
```

Ejemplo real: `test/duel-join.test.ts` (join fuera de ventana).

### Timestamp exacto del siguiente bloque

```typescript
await testClient.request({
  method: 'evm_setNextBlockTimestamp',
  params: [toHex(1_710_000_000n)],
});
```

### Timestamp actual

```typescript
const block = await publicClient.getBlock();
const now = block.timestamp; // bigint
```

## Cuentas

### Fondear una address

```typescript
await testClient.setBalance({ address: operator.account.address, value: 10n ** 18n });
```

### Impersonar

```typescript
await testClient.impersonateAccount({ address: vrfCoordinatorAddress });
// ... escribir como esa address
await testClient.stopImpersonatingAccount({ address: vrfCoordinatorAddress });
```

**CryptoDuels**: el callback VRF en los tests TS se provoca con `MockVRFCoordinator`
(`fulfillRandomSeed`), no impersonando el coordinador. Impersonar queda para casos donde el mock no
puede reproducir el path.

## Storage y código

```typescript
const code = await publicClient.getCode({ address: real });
await testClient.setCode({ address: mock, bytecode: code! });
await testClient.setStorageAt({ address, index: slot, value });
```

Raro en esta suite: si un test necesita tocar storage a mano, probablemente falte un getter público.

## Snapshots

`takeSnapshot` / `restore` existen (`testClient.snapshot()` en viem) pero **no se usan**: los fixtures
re-despliegan por test y el aislamiento viene del nodo EDR en memoria.

## Patrón: `cancelDuel` tras `CANCEL_DELAY`

Dos hechos del contrato que el test debe respetar (`contracts/contracts/CryptoDuelsVault.sol`):

1. `CANCEL_DELAY = 300` bloques y el guard es `block.number > createdBlock + CANCEL_DELAY`, si no
   revierte con `CancelTooEarly(duelId, blockNumber, requiredBlock)`.
2. Los duelos **instantáneos (VRF) ya no se pueden cancelar por jugador**: revert `PlayerCancelUnavailable`.
   Solo los skill duels (`setSkillGameType(type, true)`) admiten cancelación de participante.

```typescript
it('cancelDuel revierte antes del delay y devuelve el escrow después', async () => {
  const { vault, operator, owner, player1, player2, testClient, publicClient } =
    await withDepositsFixture();

  await vault.write.setSkillGameType([5, true], { account: owner.account });
  const hash = await vault.write.createDuel(
    [player1.account.address, player2.account.address, 5, 1],
    { account: operator.account, value: parseUnits('0', 18) },
  );
  const { blockNumber } = await publicClient.waitForTransactionReceipt({ hash });

  await assert.rejects(vault.write.cancelDuel([1n], { account: player1.account }), (err: unknown) => {
    assert.ok((err as Error).message.includes('CancelTooEarly'));
    return true;
  });

  await testClient.mine({ blocks: Number(blockNumber + 301n - (await publicClient.getBlockNumber())) });
  await vault.write.cancelDuel([1n], { account: player1.account });
  assert.equal(await vault.read.inDuel([player1.account.address]), false);
});
```

## Patrón: deadline de expiración (real)

```typescript
it('revierte un bloque antes del deadline y expira en el bloque exacto', async () => {
  const { vault, duelId, testClient, publicClient } = await withActiveDuelFixture();

  const duel = await vault.read.duels([duelId]);
  const deadline =
    duel[DUEL_FIELD.createdBlock] + (await vault.read.duelExpirationBlocks());
  const current = await publicClient.getBlockNumber();

  // cada write mina su propio bloque: para ejecutar en deadline - 1, minar a deadline - 2
  await testClient.mine({ blocks: Number(deadline - 2n - current) });

  await assert.rejects(vault.write.expireDuel([duelId], {}), (err: unknown) => {
    assert.ok((err as Error).message.includes('DuelExpiredTooEarly'));
    return true;
  });
});
```

Getters reales: `vault.read.duels([id])` (struct `Duel`, indexar con `DUEL_FIELD` de
`test/helpers/constants.ts`), `duelExpirationBlocks()`, y `fallbackRevealAt([id])` para el anuncio de
fallback. **No** existe `revealDeadline()`.

## Anti-patterns que este repo ya pagó

| Anti-pattern | Correcto |
|---|---|
| `import { mine, time } from '@nomicfoundation/hardhat-network-helpers'` | `testClient.mine` / `testClient.request` |
| `await time.increase(n)` y escribir sin minar | `evm_increaseTime` + `mine({ blocks: 1 })` |
| `diff = deadline - blockNumber` en BigInt pasado a `blocks` | `Number(...)` explícito |
| `.to.be.revertedWithCustomError(...)` (chai) | `assert.rejects(tx, e => e.message.includes('ErrorName'))` |
| `await time.latest()` | `(await publicClient.getBlock()).timestamp` |
| `ethers.provider.getBlockNumber()` | `publicClient.getBlockNumber()` (bigint) |
