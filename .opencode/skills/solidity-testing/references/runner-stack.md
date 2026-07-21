# Hardhat 3 Runner Stack — node:test vs Mocha

> Verificado: 2026-07-21 — Hardhat 3.11.0, plugins oficiales `@nomicfoundation/hardhat-node-test-runner` y `@nomicfoundation/hardhat-mocha`.

En HH3 el runner es un plugin más; ya **NO viene Mocha bundled**. Decisión por proyecto.

## Comparativa

| Aspecto | `node:test` (recomendado Nomic) | Mocha |
|---------|--------------------------------|-------|
| Plugin | `@nomicfoundation/hardhat-node-test-runner` | `@nomicfoundation/hardhat-mocha` |
| Dependencias externas | Ninguna (built-in Node ≥ 20) | Sí (mocha, chai-mocha glue) |
| Ejecución | Secuencial (`isolation: "none"`, mismo proceso) | Secuencial |
| API | `describe`/`it` (compatible) + `assert` nativo | `describe`/`it` + chai |
| Velocidad startup | Más rápido | Más lento |
| Migración desde HH2 | Reescribir asserts (`assert.equal` vs `expect`) | Drop-in |
| **CryptoDuels** | **Default para nuevo código** (alineado con `vitest` del worker) | Solo si arrastras tests HH2 |

## Init recomendado para CryptoDuels

```bash
npx hardhat --init
# → "TypeScript Hardhat project using Node Test Runner and Viem"
```

Esto bootstrapea con `@nomicfoundation/hardhat-toolbox-viem` + `node:test` + viem. Encaja con el stack del worker (viem 2.47.5, Vitest) y evita arrastrar la dependencia de ethers en `apps/web`.

## hardhat.config.ts mínimo HH3

```typescript
import { defineConfig } from "hardhat/config";
import hardhatToolboxViem from "@nomicfoundation/hardhat-toolbox-viem";

export default defineConfig({
  plugins: [hardhatToolboxViem],
  solidity: {
    version: "0.8.28",
    settings: { optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    saigon: {
      type: "http",
      chainId: 2021,
      chainType: "generic",
      url: process.env.SAIGON_RPC_URL!,
      accounts: [process.env.DEPLOYER_PK!],
      // Ronin EIP-1559 — NEVER hardcodear gas
    },
  },
});
```

> **ESM obligatorio en config**: `hardhat.config.ts` DEBE usar ESM (`import`/`export`). Scripts y tests pueden ser CJS o ESM.

## Assertion patterns por runner

### node:test + viem assertions

```typescript
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";

describe("CryptoDuelsVault", () => {
  it("deposit credits balance", async () => {
    const { viem, networkHelpers } = await network.connect();
    const [owner, player1] = await viem.getWalletClients();
    // ... deploy + interact
    const balance = await vault.read.balances([player1.account.address]);
    assert.equal(balance, 100n * 10n ** 6n);
  });
});
```

### node:test + `@nomicfoundation/hardhat-viem-assertions`

Para event matchers y revert assertions estilo chai:

```typescript
import { viemAssertions } from "@nomicfoundation/hardhat-viem-assertions";

await viemAssertions.emit(tx, vault, "Deposited", [player1.account.address, amount]);
await viemAssertions.revertWith(tx, vault, "InsufficientBalance");
// Predicado universal
await viemAssertions.emitWithArgs(tx, vault, "DuelCreated", [
  viemAssertions.anyValue, // duelId
  player1.account.address,
  player2.account.address,
]);
```

### Mocha legacy (HH2 → HH3 migration)

Si vienes de HH2 con `expect(...).to.changeTokenBalance(...)`, opciones:
1. Mantener `@nomicfoundation/hardhat-mocha` + chai matchers — drop-in mínimo
2. Migrar gradualmente a node:test + viem assertions — más rápido a largo plazo

## Anti-patterns runner-specific

| Runner | Anti-pattern | Correcto |
|--------|-------------|----------|
| node:test | Importar `describe`/`it` de mocha | `import { describe, it } from "node:test"` |
| node:test | `assert(value === expected)` | `assert.equal(value, expected)` con `node:assert/strict` |
| node:test | `--test-concurrency` alto | Default secuencial — VRF mocks comparten estado |
| Mocha | `.timeout(0)` en tests con `loadFixture` | Innecesario — fixture cachea snapshot |
| Cualquiera | Mezclar runners en mismo monorepo | Elegir uno por package |

## Referencias

- [Hardhat 3 — Testing overview](https://hardhat.org/docs/guides/testing)
- [hardhat-toolbox-viem](https://hardhat.org/docs/plugins/hardhat-toolbox-viem)
- [Node.js test runner docs](https://nodejs.org/api/test.html)
