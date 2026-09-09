# Hardhat Network Helpers — API Reference

Paquete: `@nomicfoundation/hardhat-network-helpers` (incluido en `hardhat-toolbox`).

## Import

```typescript
import {
  mine, mineUpTo, time, loadFixture,
  setBalance, setCode, setNonce, setStorageAt,
  impersonateAccount, stopImpersonatingAccount,
  takeSnapshot, getStorageAt, dropTransaction,
  setBlockGasLimit, setCoinbase, setNextBlockBaseFeePerGas, setPrevRandao,
} from "@nomicfoundation/hardhat-network-helpers";
```

## Mining

### `mine(blocks?, options?)`

Mina N bloques. Default: 1 bloque.

```typescript
await mine();           // 1 bloque
await mine(100);        // 100 bloques (para CANCEL_DELAY)
await mine(10, { interval: 60 }); // 10 bloques, 60s entre cada uno
```

**CryptoDuels**: `CANCEL_DELAY = 100 bloques` → `await mine(101)` antes de `cancelDuel`.

### `mineUpTo(blockNumber)`

Mina hasta alcanzar un block number específico.

```typescript
const targetBlock = (await ethers.provider.getBlockNumber()) + 100;
await mineUpTo(targetBlock);
```

## Time Manipulation

### `time.increase(seconds)`

Avanza el reloj y mina un bloque.

```typescript
await time.increase(3600);  // +1 hora
await time.increase(86400); // +1 día
await time.increase(time.duration.days(7)); // +7 días (con helper)
```

### `time.increaseTo(timestamp)`

Avanza a un timestamp absoluto y mina un bloque.

```typescript
const futureTimestamp = (await time.latest()) + 3600;
await time.increaseTo(futureTimestamp);
```

### `time.setNextBlockTimestamp(timestamp)`

Establece timestamp del siguiente bloque SIN minar. Útil para controlar exactamente cuándo se ejecuta una transacción.

```typescript
const exactTime = 1710000000;
await time.setNextBlockTimestamp(exactTime);
await vault.connect(player1).deposit(amount); // ejecuta en exactTime
```

### `time.latest()`

Retorna timestamp del último bloque minado.

```typescript
const now = await time.latest();
```

### `time.latestBlock()`

Retorna número del último bloque.

```typescript
const blockNum = await time.latestBlock();
```

### Duration Helpers

```typescript
time.duration.years(1)    // 31536000
time.duration.weeks(1)    // 604800
time.duration.days(1)     // 86400
time.duration.hours(1)    // 3600
time.duration.minutes(1)  // 60
time.duration.millis(500) // 0 (rounds down to seconds)
```

## Account Manipulation

### `setBalance(address, balance)`

```typescript
// Fondear operator con ETH para VRF fees
await setBalance(operator.address, ethers.parseEther("100"));
```

### `impersonateAccount(address)` / `stopImpersonatingAccount(address)`

Simular transacciones desde cualquier address sin private key.

```typescript
await impersonateAccount(vrfCoordinatorAddress);
await setBalance(vrfCoordinatorAddress, ethers.parseEther("1")); // necesita gas

const vrfSigner = await ethers.getSigner(vrfCoordinatorAddress);
await vault.connect(vrfSigner).rawFulfillRandomSeed(reqHash, seed);

await stopImpersonatingAccount(vrfCoordinatorAddress);
```

**Uso CryptoDuels**: Simular callback VRF directamente sin MockVRFCoordinator.

### `setCode(address, code)`

Inyectar bytecode en una address. Útil para simular contratos desplegados.

```typescript
const code = await ethers.provider.getCode(realContractAddress);
await setCode(mockAddress, code);
```

### `setNonce(address, nonce)` / `setStorageAt(address, slot, value)`

Manipulación low-level. Raro en tests CryptoDuels.

## Snapshots

### `takeSnapshot()` / `snapshot.restore()`

Snapshot manual del estado completo de la blockchain.

```typescript
const snapshot = await takeSnapshot();

// ... hacer operaciones
await vault.connect(player1).deposit(amount);

await snapshot.restore(); // revert al estado pre-deposit
```

**Nota**: `loadFixture` usa snapshots internamente — rara vez necesitas `takeSnapshot` manualmente. Útil para tests donde necesitas explorar múltiples caminos desde un mismo estado.

## Block Manipulation (Avanzado)

### `setPrevRandao(value)`

Establece el `prevrandao` del siguiente bloque. Relevante para contratos que usan `block.prevrandao`.

```typescript
await setPrevRandao(42n);
```

### `setNextBlockBaseFeePerGas(baseFee)`

Controlar base fee para tests de gas.

```typescript
await setNextBlockBaseFeePerGas(ethers.parseUnits("20", "gwei")); // Ronin floor
```

### `dropTransaction(txHash)`

Eliminar transacción pendiente del mempool.

### `setBlockGasLimit(limit)` / `setCoinbase(address)`

Configuración de bloque. Raro fuera de tests muy específicos.

## Patrones CryptoDuels

### Test cancelDuel tras CANCEL_DELAY

```typescript
it("player can cancel after CANCEL_DELAY blocks", async () => {
  const { vault, player1, duelId } = await loadFixture(withActiveDuelFixture);

  // Todavía no han pasado suficientes bloques
  await expect(vault.connect(player1).cancelDuel(duelId))
    .to.be.revertedWithCustomError(vault, "CancelDelayNotReached");

  // Avanzar bloques
  await mine(101);

  // Ahora sí puede cancelar
  await expect(vault.connect(player1).cancelDuel(duelId))
    .to.emit(vault, "DuelCancelled")
    .withArgs(duelId);
});
```

### Test timestamp-dependent logic

```typescript
it("tier expiry works correctly", async () => {
  const { vault, owner } = await loadFixture(deployFixture);

  // Configurar tier con expiración
  const expiry = (await time.latest()) + 3600; // +1h
  await vault.connect(owner).setTierExpiry(1, expiry);

  // Antes de expirar: funciona
  await expect(vault.connect(owner).useTier(1)).to.not.be.reverted;

  // Después de expirar: reverts
  await time.increase(3601);
  await expect(vault.connect(owner).useTier(1))
    .to.be.revertedWithCustomError(vault, "TierExpired");
});
```
