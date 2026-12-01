# Solidity tests nativos (HH3) y seeds deterministas

> Verificado: 2026-11-24 — Foundry **1.8.3** instalado / **1.10.0** última (2026-11-19; 1.9.0 también stable); solc **0.8.38**;
> `evm_version = "prague"` (ADR-0028). **En este repo los `.t.sol` se ejecutan con `forge test`**, no con
> `hardhat test`: la única suite Solidity vive en `contracts/foundry/`. El detalle de cheatcodes, corpus y
> campañas está en la skill **`foundry-fuzz-testing`**; las invariantes formales, en
> **`contract-invariant-testing`**. Este archivo cubre solo lo que un test TS necesita saber del resolver.

## Seeds conocidos: la aritmética real (no es `seed % 2`)

`GameResolver.resolve(uint8 gameType, uint256 seed)` es `pure` y sin empates por construcción.
CoinFlip usa **`(seed >> 8) % 2`**, no el bit bajo — un residuo del tie-break anterior:

```solidity
function _resolveCoinFlip(uint256 seed) internal pure returns (uint8) {
    return (seed >> 8) % 2 == 0 ? 1 : 2;
}
```

| Juego | Regla | Seeds de referencia |
|---|---|---|
| CoinFlip (0) | `(seed >> 8) % 2` | `0` → 1 · `42` → 1 · `1` → 1 · `7` → 1 · `256` → 2 · `512` → 1 |
| Dice (1) | par distinto de 1..6, mayor gana | `0` · `5` (ver `test/GameResolver.test.ts`) |
| HigherLower (2) | par distinto de 0..99, mayor gana | dominio de `100*99` pares |
| RockPaperScissors (5) | par distinto de 3, regla de paridad | `(p1 - p2 + 3) % 3 == 1` → gana p1 |

**Trampa**: `seed = 7` da ganador **1** porque el byte bajo no participa. Cualquier test escrito con
`seed % 2` está validando una regla que el contrato ya no tiene.

Dice/HigherLower/RPS: usar el valor de referencia que ya afirman los tests
(`test/GameResolver.test.ts`), o `toAssignment()` de `test/helpers/assignment.ts` para leer la asignación
completa por jugador en vez de reconstruirla.

## `.t.sol` en este repo

```solidity
// contracts/foundry/vrf/CoordinatorTest.t.sol
// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;   // el pin del repo; 0.8.28 está prohibido por SOL-2026-7

import {Test} from "forge-std/Test.sol";
import {GameResolver} from "../../contracts/GameResolver.sol";

contract GameResolverTest is Test {
    GameResolver resolver;

    function setUp() public {
        resolver = new GameResolver();
    }

    function testCoinFlipBit8Zero() public view {
        assertEq(resolver.resolve(0, 42), 1); // (42 >> 8) % 2 == 0
    }

    function testCoinFlipBit8One() public view {
        assertEq(resolver.resolve(0, 256), 2); // (256 >> 8) % 2 == 1
    }
}
```

Para fuzz e invariantes, no escribir la config desde cero: `foundry.toml` ya trae
`[fuzz] runs = 10000, seed = "0x1"` y `[invariant] runs = 500, depth = 100` con `Handler.t.sol` como único
`targetContract`. Añadir un test ahí es copiar la forma de `foundry/invariant/FeeExactness.t.sol`.

## Equivalencias con el lado TS

| Necesidad | TS (viem) | Foundry |
|---|---|---|
| Resolver con seed fijo | `resolver.read.resolve([type, seed])` | `resolver.resolve(type, seed)` |
| Revert de custom error | `assert.rejects(tx, e => e.message.includes(...))` | `vm.expectRevert(GameResolver.InvalidGameType.selector)` |
| Evento | `waitForTransactionReceipt` + `decodeEventLog` | `vm.expectEmit` + `emit` |
| Avanzar bloques | `testClient.mine({ blocks })` | `vm.roll(block.number + n)` |
| Avanzar tiempo | `evm_increaseTime` + mine | `vm.warp(block.timestamp + n)` |
| Balance de ERC20 | `usdc.read.balanceOf([addr])` | `assertEq(usdc.balanceOf(addr), expected)` |

## Anti-patterns

| Anti-pattern | Por qué |
|---|---|
| `pragma solidity 0.8.28` en un test nuevo | solc viejo con bug de optimizador (SOL-2026-7) y `osaka` no compila |
| Reconstruir el seed a mano en TS (`seed % 2`) | la regla real es `(seed >> 8) % 2`; usar `toAssignment()` |
| `forge test --debug` en un runbook de CI | en 1.9.0 abre SolDB; el repo está en 1.8.3 |
| Duplicar config de fuzz en cada archivo | vive solo en `foundry.toml` |
| `vm.assume` para descartar la mitad del dominio | mejor `bound()`; ver `contract-invariant-testing` |
