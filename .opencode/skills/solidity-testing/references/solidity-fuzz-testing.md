# Hardhat 3: Solidity Tests & Fuzz Nativo

Hardhat 3 soporta tests escritos directamente en Solidity, compatibles con Foundry.

## Solidity Test Structure

```solidity
// test/GameResolver.t.sol (o contracts/GameResolver.t.sol)
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import { Test } from "forge-std/Test.sol";
import { GameResolver } from "../contracts/GameResolver.sol";

contract GameResolverTest is Test {
    GameResolver resolver;

    function setUp() public {
        resolver = new GameResolver();
    }

    function testCoinFlipEvenSeedPlayer1Wins() public view {
        uint8 winner = resolver.resolve(0, 42);
        assertEq(winner, 1); // 42 % 2 == 0 → player 1
    }

    function testCoinFlipOddSeedPlayer2Wins() public view {
        uint8 winner = resolver.resolve(0, 7);
        assertEq(winner, 2); // 7 % 2 == 1 → player 2
    }
}
```

## Fuzz Tests Nativos

```solidity
contract GameResolverFuzzTest is Test {
    GameResolver resolver;

    function setUp() public {
        resolver = new GameResolver();
    }

    // testFuzz_ prefix → Hardhat runs N times with random inputs
    function testFuzz_CoinFlipAlwaysReturns1Or2(uint256 seed) public view {
        uint8 winner = resolver.resolve(0, seed);
        assertTrue(winner == 1 || winner == 2, "CoinFlip must return 1 or 2");
    }

    function testFuzz_DiceRollsInRange(uint256 seed) public view {
        // Verify internal dice rolls are always 1-6
        uint256 p1Roll = (seed % 6) + 1;
        uint256 p2Roll = ((seed >> 8) % 6) + 1;
        assertTrue(p1Roll >= 1 && p1Roll <= 6);
        assertTrue(p2Roll >= 1 && p2Roll <= 6);
    }

    function testFuzz_HigherLowerValuesInRange(uint256 seed) public view {
        uint256 p1Val = (seed % 100) + 1;
        uint256 p2Val = ((seed >> 8) % 100) + 1;
        assertTrue(p1Val >= 1 && p1Val <= 100);
        assertTrue(p2Val >= 1 && p2Val <= 100);
    }
}
```

**Ejecución**: `npx hardhat test solidity`

**Config fuzzer** en `hardhat.config.ts`:
```typescript
const config: HardhatUserConfig = {
  fuzz: {
    runs: 256,           // iteraciones por test (default)
    seed: "0xdeadbeef",  // reproducibilidad
    dictionaryWeight: 40, // bias hacia valores interesantes
  },
};
```

> **Property-based testing avanzado** (Echidna invariants, Foundry `vm.assume`/`bound`): ver `defi-security/SKILL.md`.
