# Hardhat Network Helpers — API Reference (HH3)

En HH3, los network helpers se obtienen de `network.connect()` — NO se importan como módulo externo.

## Patrón HH3 (CryptoDuels)

```typescript
import { network } from 'hardhat';

const { viem, networkHelpers } = await network.connect();
// networkHelpers expone: mine, time, setBalance, impersonateAccount, takeSnapshot, ...
```

> **Migración HH2→HH3**: reemplazar `import { mine, time } from "@nomicfoundation/hardhat-network-helpers"` por `const { networkHelpers } = await network.connect()`.

## Funciones disponibles en networkHelpers

## Mining

### `networkHelpers.mine(blocks?, options?)`

```typescript
await networkHelpers.mine();                       // 1 bloque
await networkHelpers.mine(101);                    // CANCEL_DELAY (100) + 1
await networkHelpers.mine(10, { interval: 60 });   // 10 bloques, 60s entre cada uno
```

### `networkHelpers.mineUpTo(blockNumber)`

```typescript
const publicClient = await viem.getPublicClient();
const current = await publicClient.getBlockNumber();
await networkHelpers.mineUpTo(current + 100n);
```

## Time Manipulation

### `networkHelpers.time.increase(seconds)`

```typescript
await networkHelpers.time.increase(3600);   // +1 hora
await networkHelpers.time.increase(86400);  // +1 día
```

### `networkHelpers.time.setNextBlockTimestamp(timestamp)`

Establece timestamp del siguiente bloque SIN minar.

```typescript
await networkHelpers.time.setNextBlockTimestamp(1710000000n);
await vault.write.deposit([amount], { account: player1.account });
```

### `networkHelpers.time.latest()`

```typescript
const now = await networkHelpers.time.latest(); // bigint
```

## Account Manipulation

### `networkHelpers.setBalance(address, balance)`

```typescript
// Fondear operator con RON para VRF fees
await networkHelpers.setBalance(operator.account.address, 10n ** 18n);
```

### `networkHelpers.impersonateAccount(address)`

```typescript
await networkHelpers.impersonateAccount(vrfCoordinatorAddress);
await networkHelpers.setBalance(vrfCoordinatorAddress, 10n ** 18n);

// Llamar como VRF coordinator (usando viem wallet client impersonado)
const [vrfWallet] = await viem.getWalletClients();
// ... o usar viem.send() directamente con from: vrfCoordinatorAddress

await networkHelpers.stopImpersonatingAccount(vrfCoordinatorAddress);
```

**Uso CryptoDuels**: Simular callback VRF directamente sin MockVRFCoordinator.

### `networkHelpers.setCode(address, bytecode)` / `networkHelpers.setStorageAt(...)`

Manipulación low-level. Raro en tests CryptoDuels.

## Snapshots

### `networkHelpers.takeSnapshot()` / `snapshot.restore()`

```typescript
const snapshot = await networkHelpers.takeSnapshot();
await vault.write.deposit([amount], { account: player1.account });
await snapshot.restore(); // revert al estado pre-deposit
```

Raro en práctica — cada test llama directamente a su fixture function que crea una conexión fresca.

## Block Manipulation (Avanzado)

### `networkHelpers.setPrevRandao(value)`

```typescript
await networkHelpers.setPrevRandao(42n);
```

### `networkHelpers.setNextBlockBaseFeePerGas(baseFee)`

```typescript
import { parseUnits } from 'viem';
await networkHelpers.setNextBlockBaseFeePerGas(parseUnits('1', 'gwei')); // Ronin L2 basefee
```

## Patrones CryptoDuels (HH3 + viem + node:assert)

### Test cancelDuel tras CANCEL_DELAY

```typescript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { network } from 'hardhat';
import { withActiveDuelFixture } from './helpers/fixtures.js';

it('player can cancel after CANCEL_DELAY blocks', async () => {
  const { vault, player1, duelId, networkHelpers } = await withActiveDuelFixture();
  // (networkHelpers se puede exponer desde el fixture, o volver a obtener:)
  const { networkHelpers: nh } = await network.connect();

  // Todavía no han pasado suficientes bloques
  await assert.rejects(
    vault.write.cancelDuel([duelId], { account: player1.account }),
    (e: unknown) => {
      assert.ok((e as Error).message.includes('CancelDelayNotReached'));
      return true;
    }
  );

  await nh.mine(101);

  // Ahora sí puede cancelar
  await assert.doesNotReject(
    vault.write.cancelDuel([duelId], { account: player1.account })
  );
});
```

### Test timestamp-dependent logic

```typescript
it('tier expiry works correctly', async () => {
  const { vault, owner } = await deployFixture();
  const { networkHelpers } = await network.connect();

  const now = await networkHelpers.time.latest();
  const expiry = now + 3600n; // +1h
  await vault.write.setTierExpiry([1n, expiry], { account: owner.account });

  // Antes de expirar: funciona
  await assert.doesNotReject(
    vault.write.useTier([1n], { account: owner.account })
  );

  // Después de expirar: reverts
  await networkHelpers.time.increase(3601);
  await assert.rejects(
    vault.write.useTier([1n], { account: owner.account }),
    (e: unknown) => {
      assert.ok((e as Error).message.includes('TierExpired'));
      return true;
    }
  );
});
```
