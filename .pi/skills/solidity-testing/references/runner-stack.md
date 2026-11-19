# Hardhat 3 Runner Stack — node:test vs Mocha

> Verificado: 2026-11-17 — Hardhat **3.21.2** instalado (`^3.21.2`) / **3.22.0** última; plugins oficiales
> `@nomicfoundation/hardhat-node-test-runner` **^3.1.2** y `@nomicfoundation/hardhat-mocha`.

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
pnpm dlx hardhat --init
# → "TypeScript Hardhat project using Node Test Runner and Viem"
```

El template usa `@nomicfoundation/hardhat-toolbox-viem`. **Ojo**: este repo **no** usa el toolbox —
arrastra `ethers` y `@openzeppelin/hardhat-upgrades`, nada de lo cual está instalado en `contracts/`.
Registra los plugins sueltos (`HardhatViem`, `HardhatNodeTestRunner`, `HardhatDeploy`) y añade
`viem` **2.57.16** directamente, el mismo pin que `apps/web` y `apps/worker`.

## hardhat.config.ts mínimo HH3 (forma real del repo)

```typescript
import HardhatNodeTestRunner from "@nomicfoundation/hardhat-node-test-runner";
import HardhatViem from "@nomicfoundation/hardhat-viem";
import { defineConfig } from "hardhat/config";

export default defineConfig({
  plugins: [HardhatNodeTestRunner, HardhatViem],
  solidity: {
    version: "0.8.38",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      viaIR: true,
      evmVersion: "prague", // ADR-0028 — Osaka no se fija
    },
  },
  networks: {
    saigon: {
      type: "http",
      chainId: 202601,
      chainType: "generic",
      url: process.env.SAIGON_RPC_URL!,
      accounts: process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [],
      gasPrice: 100_000_000_000n, // Saigon rechaza 21 gwei desde el L2 hardfork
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
    const { viem } = await network.create(); // sin networkHelpers: el repo usa viem.getTestClient()
    const [owner, player1] = await viem.getWalletClients();
    // ... deploy + interact
    const balance = await vault.read.balances([player1.account.address]);
    assert.equal(balance, 100n * 10n ** 6n);
  });
});
```

### node:test + `@nomicfoundation/hardhat-viem-assertions`

Opcional. **No está instalado en este repo**: los asserts van con `node:assert/strict` (ver
`SKILL.md`). Si se añade, los matchers quedan así:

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
| Mocha | `.timeout(0)` en tests con fixture | Innecesario — el fixture cachea el snapshot |
| Cualquiera | Mezclar runners en mismo monorepo | Elegir uno por package |

## Referencias

- [Hardhat 3 — Testing overview](https://hardhat.org/docs/guides/testing)
- [hardhat-toolbox-viem](https://hardhat.org/docs/plugins/hardhat-toolbox-viem) (referencia; el repo no lo usa)
- [Node.js test runner docs](https://nodejs.org/api/test.html)
