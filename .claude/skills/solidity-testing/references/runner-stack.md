# Hardhat 3 Runner Stack — node:test vs Mocha

> Verificado: 2026-05-29 — Hardhat 3.7.0, `@nomicfoundation/hardhat-node-test-runner` ^3.0.16, `@nomicfoundation/hardhat-viem` ^3.0.8, `hardhat-viem-assertions` 3.0.7, viem 2.51.3. **Stack real CryptoDuels: plugins individuales**, no toolbox.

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

## Stack real de CryptoDuels

**No** se usa `hardhat-toolbox-viem`. Los plugins se declaran individualmente. Versiones actuales (package.json): `hardhat ^3.7.0`, `hardhat-node-test-runner ^3.0.16`, `hardhat-viem ^3.0.8`, `viem 2.51.3`.

```typescript
// contracts/hardhat.config.ts (extracto relevante)
import { defineConfig } from 'hardhat/config';
import HardhatDeploy from 'hardhat-deploy';
import HardhatNodeTestRunner from '@nomicfoundation/hardhat-node-test-runner';
import HardhatViem from '@nomicfoundation/hardhat-viem';

export default defineConfig({
  plugins: [HardhatDeploy, HardhatNodeTestRunner, HardhatViem],
  solidity: {
    version: '0.8.28',
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun' },
  },
  networks: {
    hardhat: { type: 'edr-simulated', chainType: 'generic', chainId: 2020 },
    saigon: { type: 'http', chainType: 'generic', url: '...', chainId: 202601 },
  },
});
```

> **ESM obligatorio en config**: `hardhat.config.ts` DEBE usar ESM (`import`/`export`).

## Init para proyecto nuevo (referencia)

```bash
npx hardhat --init
# → "TypeScript Hardhat project using Node Test Runner and Viem"
# Bootstrapea con hardhat-toolbox-viem — CryptoDuels optó por plugins individuales
# para excluir hardhat-ignition y hardhat-verify (no necesarios)
```

## Assertion patterns por runner

### node:test + viem assertions

```typescript
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";

describe("CryptoDuelsVault", () => {
  it("deposit credits balance", async () => {
    const { viem, networkHelpers } = await network.create();
    const [owner, player1] = await viem.getWalletClients();
    // ... deploy + interact
    const balance = await vault.read.balances([player1.account.address]);
    assert.equal(balance, 100n * 10n ** 6n);
  });
});
```

### node:test + `@nomicfoundation/hardhat-viem-assertions` (opt-in, no instalado en CryptoDuels)

Si se instala el plugin (`3.0.7`), la API se obtiene del objeto `viem` devuelto por `network.create()` — **no** se importa directamente del paquete. v3.0.7: `emit`/`emitWithArgs`/`revertWithCustomError`/`revertWithCustomErrorWithArgs` infieren nombres y tipos desde `contract.abi` con autocompletado TypeScript.

```typescript
// CORRECTO: viem.assertions viene de network.create()
const { viem } = await network.create();

// Evento básico
await viem.assertions.emit(vault.write.deposit([amount], { account: player1.account }), vault, "Deposited");

// Evento con argumentos (anyValue como wildcard)
import { anyValue } from "@nomicfoundation/hardhat-toolbox-viem/predicates";
await viem.assertions.emitWithArgs(
  vault.write.createDuel([p1, p2, 0, 1], { account: operator.account }),
  vault, "DuelCreated",
  [anyValue, p1, p2],  // duelId wildcard
);

// Custom error básico
await viem.assertions.revertWithCustomError(
  vault.write.withdraw([0n], { account: player1.account }),
  vault, "ZeroAmount"
);

// Custom error con argumentos + predicado
await viem.assertions.revertWithCustomErrorWithArgs(
  vault.write.withdraw([0n], { account: player1.account }),
  vault, "InsufficientBalance",
  [(arg: bigint) => arg === 0n],  // predicado funcional
);

// INCORRECTO: importación directa del paquete (no funciona)
// import { viemAssertions } from "@nomicfoundation/hardhat-viem-assertions"; ← NO
```

> CryptoDuels usa `node:assert/strict` directamente — funciona sin este plugin.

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
