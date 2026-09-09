# Testing Patterns for CryptoDuels Contracts

## Setup

```bash
cd contracts
npm install --save-dev hardhat @nomicfoundation/hardhat-toolbox hardhat-deploy
npm install --save-dev @openzeppelin/contracts @openzeppelin/contracts-upgradeable
```

## Test Structure

```
test/
├── CryptoDuelsVault.test.ts          -- core flows
├── CryptoDuelsVault.fees.test.ts     -- fee math and distribution
├── CryptoDuelsVault.security.test.ts -- access control, reentrancy, edge cases
├── GameResolver.test.ts              -- game logic with known seeds
└── helpers/
    ├── fixtures.ts                   -- shared deployment fixtures
    └── constants.ts                  -- test addresses, tier configs
```

## Fixture Pattern (loadFixture)

Use `loadFixture` for test isolation. Each test gets a fresh blockchain snapshot.

```typescript
import {loadFixture} from "@nomicfoundation/hardhat-toolbox/network-helpers";
import {expect} from "chai";
import {ethers} from "hardhat";

describe("CryptoDuelsVault", function () {
    async function deployFixture() {
        const [owner, operator, player1, player2, feeRON, feeTreasury, feeOps] =
            await ethers.getSigners();

        // Deploy mock USDC
        const MockERC20 = await ethers.getContractFactory("MockERC20");
        const usdc = await MockERC20.deploy("USDC", "USDC", 6);

        // Deploy mock VRF coordinator
        const MockVRF = await ethers.getContractFactory("MockVRFCoordinator");
        const vrfCoordinator = await MockVRF.deploy();

        // Deploy GameResolver
        const GameResolver = await ethers.getContractFactory("GameResolver");
        const resolver = await GameResolver.deploy();

        // Deploy Vault (via proxy)
        const Vault = await ethers.getContractFactory("CryptoDuelsVault");
        const vault = await upgrades.deployProxy(Vault, [
            owner.address,
            operator.address,
            feeRON.address,
            feeTreasury.address,
            feeOps.address,
            resolver.target,
            usdc.target,
        ]);

        // Mint USDC to players
        const MINT_AMOUNT = ethers.parseUnits("1000", 6);
        await usdc.mint(player1.address, MINT_AMOUNT);
        await usdc.mint(player2.address, MINT_AMOUNT);

        // Approve vault
        await usdc.connect(player1).approve(vault.target, ethers.MaxUint256);
        await usdc.connect(player2).approve(vault.target, ethers.MaxUint256);

        // Configure tier 1: 5 USDC, 400 bps
        await vault.setTier(1, ethers.parseUnits("5", 6), 400, true);

        return {
            vault, usdc, resolver, vrfCoordinator,
            owner, operator, player1, player2,
            feeRON, feeTreasury, feeOps,
        };
    }

    describe("deposit", function () {
        it("should credit player balance", async function () {
            const {vault, usdc, player1} = await loadFixture(deployFixture);
            const amount = ethers.parseUnits("100", 6);

            await vault.connect(player1).deposit(amount);

            expect(await vault.balances(player1.address)).to.equal(amount);
        });

        it("should emit Deposited event", async function () {
            const {vault, player1} = await loadFixture(deployFixture);
            const amount = ethers.parseUnits("50", 6);

            await expect(vault.connect(player1).deposit(amount))
                .to.emit(vault, "Deposited")
                .withArgs(player1.address, amount);
        });

        it("should revert when paused", async function () {
            const {vault, owner, player1} = await loadFixture(deployFixture);
            await vault.connect(owner).pause();

            await expect(
                vault.connect(player1).deposit(ethers.parseUnits("10", 6))
            ).to.be.revertedWithCustomError(vault, "EnforcedPause");
        });
    });
});
```

## Mock VRF Coordinator

```solidity
// contracts/test/MockVRFCoordinator.sol
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

contract MockVRFCoordinator {
    uint256 private _nonce;

    event RandomnessRequested(bytes32 reqHash, address consumer);

    function requestRandomness(
        uint256, /* fee */
        uint256, /* callbackGasLimit */
        uint256, /* gasPriceToFulfill */
        address /* sender */
    ) external payable returns (bytes32 reqHash) {
        reqHash = keccak256(abi.encodePacked(msg.sender, ++_nonce));
        emit RandomnessRequested(reqHash, msg.sender);
    }

    // Test helper: simulate oracle callback
    function fulfillRandomSeed(
        address consumer,
        bytes32 reqHash,
        uint256 randomSeed
    ) external {
        (bool success, ) = consumer.call(
            abi.encodeWithSignature(
                "rawFulfillRandomSeed(bytes32,uint256)",
                reqHash,
                randomSeed
            )
        );
        require(success, "VRF callback failed");
    }
}
```

## Testing VRF Callback

```typescript
describe("VRF resolution", function () {
    it("should resolve CoinFlip with seed=0 as player1 win", async function () {
        const {vault, vrfCoordinator, operator, player1, player2} =
            await loadFixture(deployFixture);

        // Setup: deposit and create duel
        await vault.connect(player1).deposit(ethers.parseUnits("5", 6));
        await vault.connect(player2).deposit(ethers.parseUnits("5", 6));

        const tx = await vault.connect(operator).createDuel(
            player1.address, player2.address, 0, 1, // CoinFlip, tier 1
            {value: ethers.parseEther("0.02")} // VRF fee
        );

        // Extract reqHash from event
        const receipt = await tx.wait();
        const event = receipt!.logs.find(/* DuelCreated event */);
        const duelId = 1;
        const reqHash = await vault.duels(duelId).then(d => d.vrfRequestHash);

        // Simulate VRF callback with seed=0 (player1 wins: 0 % 2 == 0)
        await vrfCoordinator.fulfillRandomSeed(vault.target, reqHash, 0);

        // Verify resolution
        const duel = await vault.duels(duelId);
        expect(duel.status).to.equal(2); // RESOLVED
        // player1 wins: gets pot - fee = 10 - 0.40 = 9.60 USDC
        expect(await vault.balances(player1.address))
            .to.equal(ethers.parseUnits("9.6", 6));
    });

    it("should handle late VRF callback after cancellation", async function () {
        const {vault, vrfCoordinator, operator, player1, player2} =
            await loadFixture(deployFixture);

        // Setup duel
        await vault.connect(player1).deposit(ethers.parseUnits("5", 6));
        await vault.connect(player2).deposit(ethers.parseUnits("5", 6));
        await vault.connect(operator).createDuel(
            player1.address, player2.address, 0, 1,
            {value: ethers.parseEther("0.02")}
        );

        // Advance blocks past CANCEL_DELAY
        await mine(101);

        // Player cancels
        await vault.connect(player1).cancelDuel(1);

        // Late VRF callback — should not modify state
        const reqHash = await vault.duels(1).then(d => d.vrfRequestHash);
        await vrfCoordinator.fulfillRandomSeed(vault.target, reqHash, 42);

        // Verify funds returned, not resolved
        expect(await vault.balances(player1.address))
            .to.equal(ethers.parseUnits("5", 6));
        expect(await vault.balances(player2.address))
            .to.equal(ethers.parseUnits("5", 6));
    });
});
```

## Testing Game Resolution

```typescript
describe("GameResolver", function () {
    it("CoinFlip: even seed → player 1 wins", async function () {
        const {resolver} = await loadFixture(deployFixture);
        expect(await resolver.resolve(0, 42)).to.equal(1); // 42 % 2 == 0
    });

    it("CoinFlip: odd seed → player 2 wins", async function () {
        const {resolver} = await loadFixture(deployFixture);
        expect(await resolver.resolve(0, 7)).to.equal(2); // 7 % 2 == 1
    });

    it("Dice: higher roll wins", async function () {
        const {resolver} = await loadFixture(deployFixture);
        // seed = 5 → p1Roll = (5%6)+1=6, p2Roll = ((5>>8)%6)+1=1
        expect(await resolver.resolve(1, 5)).to.equal(1);
    });

    it("Dice: tie uses tiebreaker", async function () {
        const {resolver} = await loadFixture(deployFixture);
        // Find a seed where p1Roll == p2Roll, then check tiebreaker
        // seed where (seed%6) == ((seed>>8)%6) and (seed>>16)%2 determines winner
    });

    it("HigherLower: higher value wins", async function () {
        const {resolver} = await loadFixture(deployFixture);
        // seed = 99 → p1Value = (99%100)+1=100, p2Value = ((99>>8)%100)+1=1
        expect(await resolver.resolve(2, 99)).to.equal(1);
    });
});
```

## Testing Fee Distribution

```typescript
describe("fee distribution", function () {
    it("should split fee to 3 wallets (20/20/60)", async function () {
        const {vault, usdc, vrfCoordinator, operator, player1, player2, feeRON, feeTreasury, feeOps} =
            await loadFixture(deployFixture);

        // Tier 1: 5 USDC, 400 bps → fee = 10 * 400 / 10000 = 0.40 USDC
        await vault.connect(player1).deposit(ethers.parseUnits("5", 6));
        await vault.connect(player2).deposit(ethers.parseUnits("5", 6));
        await vault.connect(operator).createDuel(
            player1.address, player2.address, 0, 1,
            {value: ethers.parseEther("0.02")}
        );

        const reqHash = await vault.duels(1).then(d => d.vrfRequestHash);
        await vrfCoordinator.fulfillRandomSeed(vault.target, reqHash, 0);

        // fee = 400000 (0.40 USDC)
        // feeRON = 400000 * 2000 / 10000 = 80000 (0.08 USDC)
        // feeTreasury = 80000 (0.08 USDC)
        // feeOps = 400000 - 80000 - 80000 = 240000 (0.24 USDC)
        expect(await usdc.balanceOf(feeRON.address)).to.equal(80000);
        expect(await usdc.balanceOf(feeTreasury.address)).to.equal(80000);
        expect(await usdc.balanceOf(feeOps.address)).to.equal(240000);
    });
});
```

## Invariant Check Helper

```typescript
async function checkInvariant(vault: Contract, usdc: Contract) {
    const contractBalance = await usdc.balanceOf(vault.target);
    // Sum all player balances + active escrows
    // This requires iterating or tracking in test state
    // For focused tests, check specific player balances + fee transfers sum to original deposits
}
```

## Key Testing Principles

1. **Bug fix = failing test first**, then fix the code
2. **Test custom errors**: `.to.be.revertedWithCustomError(contract, "ErrorName")`
3. **Test events**: `.to.emit(contract, "EventName").withArgs(...)`
4. **Test access control**: verify `onlyRole`, `onlyOperator` reverts for unauthorized callers
5. **Test pause scope**: `withdraw` and `cancelDuel` work even when paused
6. **Known seeds**: Use specific seed values to test deterministic game outcomes
7. **Edge seeds**: Test with 0, 1, `type(uint256).max`, and values near modulo boundaries
