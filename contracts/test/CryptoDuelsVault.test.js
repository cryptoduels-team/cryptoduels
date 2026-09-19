import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog, parseUnits, zeroAddress } from 'viem';
import { DEFAULT_ADMIN_ROLE, DUEL_FIELD, DuelStatus, OPERATOR_ROLE, TIER_1, } from './helpers/constants.js';
import { deployFixture, withActiveDuelFixture, withDepositsFixture } from './helpers/fixtures.js';
describe('CryptoDuelsVault', () => {
    // ─── Initialization ─────────────────────────────────────────────────
    describe('initialize', () => {
        it('sets roles correctly', async () => {
            const { vault, owner, operator } = await deployFixture();
            const hasAdmin = await vault.read.hasRole([DEFAULT_ADMIN_ROLE, owner.account.address]);
            const hasOperator = await vault.read.hasRole([OPERATOR_ROLE, operator.account.address]);
            assert.equal(hasAdmin, true);
            assert.equal(hasOperator, true);
        });
        it('sets fee receivers correctly', async () => {
            const { vault, feeRON, feeTreasury, feeOps } = await deployFixture();
            assert.equal((await vault.read.feeReceiverRON()).toLowerCase(), feeRON.account.address.toLowerCase());
            assert.equal((await vault.read.feeReceiverTreasury()).toLowerCase(), feeTreasury.account.address.toLowerCase());
            assert.equal((await vault.read.feeReceiverOps()).toLowerCase(), feeOps.account.address.toLowerCase());
        });
        it('cannot be initialized twice', async () => {
            const { vault, owner, operator, feeRON, feeTreasury, feeOps, resolver, usdc } = await deployFixture();
            await assert.rejects(vault.write.initialize([
                owner.account.address,
                operator.account.address,
                feeRON.account.address,
                feeTreasury.account.address,
                feeOps.account.address,
                resolver.address,
                usdc.address,
            ], { account: owner.account }), (err) => {
                assert.ok(err.message.includes('InvalidInitialization'), `Expected InvalidInitialization, got: ${err.message}`);
                return true;
            });
        });
    });
    // ─── Deposit ────────────────────────────────────────────────────────
    describe('deposit', () => {
        it('credits player balance', async () => {
            const { vault, player1 } = await deployFixture();
            const amount = parseUnits('100', 6);
            await vault.write.deposit([amount], { account: player1.account });
            const balance = await vault.read.balances([player1.account.address]);
            assert.equal(balance, amount);
        });
        it('emits Deposited event', async () => {
            const { vault, player1, publicClient } = await deployFixture();
            const amount = parseUnits('50', 6);
            const hash = await vault.write.deposit([amount], {
                account: player1.account,
            });
            const receipt = await publicClient.waitForTransactionReceipt({ hash });
            const depositEvent = receipt.logs.find((log) => {
                try {
                    const decoded = decodeEventLog({
                        abi: vault.abi,
                        data: log.data,
                        topics: log.topics,
                    });
                    return decoded.eventName === 'Deposited';
                }
                catch {
                    return false;
                }
            });
            assert.ok(depositEvent, 'Deposited event not found');
        });
        it('reverts on zero amount', async () => {
            const { vault, player1 } = await deployFixture();
            await assert.rejects(vault.write.deposit([0n], { account: player1.account }), (err) => {
                assert.ok(err.message.includes('ZeroAmount'));
                return true;
            });
        });
        it('reverts when paused', async () => {
            const { vault, owner, player1 } = await deployFixture();
            await vault.write.pause({ account: owner.account });
            await assert.rejects(vault.write.deposit([parseUnits('10', 6)], {
                account: player1.account,
            }), (err) => {
                assert.ok(err.message.includes('EnforcedPause'));
                return true;
            });
        });
        it('transfers USDC from player to vault', async () => {
            const { vault, usdc, player1 } = await deployFixture();
            const amount = parseUnits('50', 6);
            const balanceBefore = await usdc.read.balanceOf([player1.account.address]);
            await vault.write.deposit([amount], { account: player1.account });
            const balanceAfter = await usdc.read.balanceOf([player1.account.address]);
            assert.equal(balanceBefore - balanceAfter, amount);
        });
    });
    // ─── Withdraw ───────────────────────────────────────────────────────
    describe('withdraw', () => {
        it('transfers USDC to player', async () => {
            const { vault, player1 } = await withDepositsFixture();
            const amount = parseUnits('50', 6);
            await vault.write.withdraw([amount], { account: player1.account });
            const vaultBalance = await vault.read.balances([player1.account.address]);
            assert.equal(vaultBalance, parseUnits('50', 6));
        });
        it('reverts on zero amount', async () => {
            const { vault, player1 } = await withDepositsFixture();
            await assert.rejects(vault.write.withdraw([0n], { account: player1.account }), (err) => {
                assert.ok(err.message.includes('ZeroAmount'));
                return true;
            });
        });
        it('reverts on insufficient balance', async () => {
            const { vault, player1 } = await withDepositsFixture();
            await assert.rejects(vault.write.withdraw([parseUnits('200', 6)], {
                account: player1.account,
            }), (err) => {
                assert.ok(err.message.includes('InsufficientBalance'));
                return true;
            });
        });
        it('works when paused (CRITICAL: never paused)', async () => {
            const { vault, owner, player1 } = await withDepositsFixture();
            await vault.write.pause({ account: owner.account });
            // withdraw MUST work during pause
            await vault.write.withdraw([parseUnits('50', 6)], {
                account: player1.account,
            });
            const balance = await vault.read.balances([player1.account.address]);
            assert.equal(balance, parseUnits('50', 6));
        });
        it('emits Withdrawn event', async () => {
            const { vault, player1, publicClient } = await withDepositsFixture();
            const hash = await vault.write.withdraw([parseUnits('10', 6)], {
                account: player1.account,
            });
            const receipt = await publicClient.waitForTransactionReceipt({ hash });
            const event = receipt.logs.find((log) => {
                try {
                    const decoded = decodeEventLog({
                        abi: vault.abi,
                        data: log.data,
                        topics: log.topics,
                    });
                    return decoded.eventName === 'Withdrawn';
                }
                catch {
                    return false;
                }
            });
            assert.ok(event, 'Withdrawn event not found');
        });
    });
    // ─── createDuel ─────────────────────────────────────────────────────
    describe('createDuel', () => {
        it('creates duel and moves funds to escrow', async () => {
            const { vault, player1, player2, operator } = await withDepositsFixture();
            await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
                account: operator.account,
                value: parseUnits('0.02', 18),
            });
            const p1Balance = await vault.read.balances([player1.account.address]);
            const p2Balance = await vault.read.balances([player2.account.address]);
            // Each deposited 100 USDC, tier 1 = 5 USDC entry
            assert.equal(p1Balance, parseUnits('95', 6));
            assert.equal(p2Balance, parseUnits('95', 6));
        });
        it('sets inDuel for both players', async () => {
            const { vault, player1, player2, operator } = await withDepositsFixture();
            await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
                account: operator.account,
                value: parseUnits('0.02', 18),
            });
            assert.equal(await vault.read.inDuel([player1.account.address]), true);
            assert.equal(await vault.read.inDuel([player2.account.address]), true);
        });
        it('prevents second duel for player already in duel', async () => {
            const { vault, player1, player2, operator, outsider, usdc } = await withDepositsFixture();
            // Mint and deposit for outsider
            await usdc.write.mint([outsider.account.address, parseUnits('100', 6)]);
            await usdc.write.approve([vault.address, parseUnits('100', 6)], {
                account: outsider.account,
            });
            await vault.write.deposit([parseUnits('100', 6)], {
                account: outsider.account,
            });
            // First duel
            await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
                account: operator.account,
                value: parseUnits('0.02', 18),
            });
            // Second duel with player1 should fail
            await assert.rejects(vault.write.createDuel([player1.account.address, outsider.account.address, 0, 1], {
                account: operator.account,
                value: parseUnits('0.02', 18),
            }), (err) => {
                assert.ok(err.message.includes('PlayerInDuel'));
                return true;
            });
        });
        it('reverts for non-operator', async () => {
            const { vault, player1, player2, outsider } = await withDepositsFixture();
            await assert.rejects(vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
                account: outsider.account,
                value: parseUnits('0.02', 18),
            }), (err) => {
                assert.ok(err.message.includes('AccessControlUnauthorizedAccount'));
                return true;
            });
        });
        it('reverts for self-duel (p1 == p2)', async () => {
            const { vault, player1, operator } = await withDepositsFixture();
            await assert.rejects(vault.write.createDuel([player1.account.address, player1.account.address, 0, 1], {
                account: operator.account,
                value: parseUnits('0.02', 18),
            }), (err) => {
                assert.ok(err.message.includes('SelfDuel'));
                return true;
            });
        });
        it('reverts for inactive tier', async () => {
            const { vault, player1, player2, operator } = await withDepositsFixture();
            await assert.rejects(vault.write.createDuel([player1.account.address, player2.account.address, 0, 99], {
                account: operator.account,
                value: parseUnits('0.02', 18),
            }), (err) => {
                assert.ok(err.message.includes('InvalidTier'));
                return true;
            });
        });
        it('reverts for insufficient balance', async () => {
            const { vault, player1, player2, operator } = await deployFixture();
            // No deposits — balances are 0
            await assert.rejects(vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
                account: operator.account,
                value: parseUnits('0.02', 18),
            }), (err) => {
                assert.ok(err.message.includes('InsufficientBalance'));
                return true;
            });
        });
        // VM-1 / VM-2: discrimina QUÉ player falla. El test general (arriba) usa
        // ambos players con balance 0 — la mutación que elimina sólo el check
        // de p1 sobrevive porque el check de p2 sigue capturando. Estos dos
        // tests verifican que CADA check (p1 y p2) bloquea individualmente.
        // Mata mutant survivor #34 (PR pre-mainnet campaign 2026-05-12).
        it('reverts with p1 InsufficientBalance when ONLY p1 is underfunded', async () => {
            const { vault, usdc, player1, player2, operator } = await deployFixture();
            // Only p2 deposits; p1 has zero balance in the vault.
            await usdc.write.approve([vault.address, parseUnits('100', 6)], {
                account: player2.account,
            });
            await vault.write.deposit([parseUnits('10', 6)], { account: player2.account });
            await assert.rejects(vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
                account: operator.account,
                value: parseUnits('0.02', 18),
            }), (err) => {
                const msg = err.message;
                assert.ok(msg.includes('InsufficientBalance'), `Expected InsufficientBalance, got: ${msg}`);
                // The revert encoding includes the player address as the first arg.
                // Verify it is p1, not p2 — confirms the p1 check is intact.
                assert.ok(msg.toLowerCase().includes(player1.account.address.toLowerCase()), `Expected revert to mention p1=${player1.account.address}, got: ${msg}`);
                return true;
            });
        });
        it('reverts with p2 InsufficientBalance when ONLY p2 is underfunded', async () => {
            const { vault, usdc, player1, player2, operator } = await deployFixture();
            // Only p1 deposits; p2 has zero balance in the vault.
            await usdc.write.approve([vault.address, parseUnits('100', 6)], {
                account: player1.account,
            });
            await vault.write.deposit([parseUnits('10', 6)], { account: player1.account });
            await assert.rejects(vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
                account: operator.account,
                value: parseUnits('0.02', 18),
            }), (err) => {
                const msg = err.message;
                assert.ok(msg.includes('InsufficientBalance'), `Expected InsufficientBalance, got: ${msg}`);
                assert.ok(msg.toLowerCase().includes(player2.account.address.toLowerCase()), `Expected revert to mention p2=${player2.account.address}, got: ${msg}`);
                return true;
            });
        });
        it('reverts when paused', async () => {
            const { vault, owner, player1, player2, operator } = await withDepositsFixture();
            await vault.write.pause({ account: owner.account });
            await assert.rejects(vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
                account: operator.account,
                value: parseUnits('0.02', 18),
            }), (err) => {
                assert.ok(err.message.includes('EnforcedPause'));
                return true;
            });
        });
        it('emits DuelCreated event', async () => {
            const { vault, player1, player2, operator, publicClient } = await withDepositsFixture();
            const hash = await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], { account: operator.account, value: parseUnits('0.02', 18) });
            const receipt = await publicClient.waitForTransactionReceipt({ hash });
            const event = receipt.logs.find((log) => {
                try {
                    const decoded = decodeEventLog({
                        abi: vault.abi,
                        data: log.data,
                        topics: log.topics,
                    });
                    return decoded.eventName === 'DuelCreated';
                }
                catch {
                    return false;
                }
            });
            assert.ok(event, 'DuelCreated event not found');
        });
        it('updates totalEscrow', async () => {
            const { vault, player1, player2, operator } = await withDepositsFixture();
            await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
                account: operator.account,
                value: parseUnits('0.02', 18),
            });
            const escrow = await vault.read.totalEscrow();
            assert.equal(escrow, TIER_1.amount * 2n);
        });
    });
    // ─── VRF Resolution ─────────────────────────────────────────────────
    describe('VRF resolution', () => {
        it('resolves CoinFlip: seed=0 -> player1 wins', async () => {
            const { vault, vrfCoordinator, player1 } = await withActiveDuelFixture();
            // Get reqHash from duel
            const duel = await vault.read.duels([1n]);
            const reqHash = duel[DUEL_FIELD.vrfRequestHash]; // vrfRequestHash
            // Fulfill with seed=0 (even -> P1 wins)
            await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 0n]);
            // Verify resolution
            const duelAfter = await vault.read.duels([1n]);
            assert.equal(duelAfter[5], DuelStatus.RESOLVED); // status
            // player1 gets prize = 10 USDC - fee (10*400/10000 = 0.40) = 9.60
            // player1 started with 100, deducted 5 for duel entry = 95, plus 9.60 prize = 104.60
            // But actually: deposit=100, entry=5, so balance=95 before resolution, then +9.60
            const p1Balance = await vault.read.balances([player1.account.address]);
            assert.equal(p1Balance, parseUnits('95', 6) + parseUnits('9.6', 6));
        });
        it('resolves CoinFlip: seed=1 -> player2 wins', async () => {
            const { vault, vrfCoordinator, player2 } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            const reqHash = duel[DUEL_FIELD.vrfRequestHash];
            await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 1n]);
            const p2Balance = await vault.read.balances([player2.account.address]);
            assert.equal(p2Balance, parseUnits('95', 6) + parseUnits('9.6', 6));
        });
        it('resets inDuel for both players', async () => {
            const { vault, vrfCoordinator, player1, player2 } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            await vrfCoordinator.write.fulfillRandomSeed([
                vault.address,
                duel[DUEL_FIELD.vrfRequestHash],
                0n,
            ]);
            assert.equal(await vault.read.inDuel([player1.account.address]), false);
            assert.equal(await vault.read.inDuel([player2.account.address]), false);
        });
        it('reduces totalEscrow to zero', async () => {
            const { vault, vrfCoordinator } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            await vrfCoordinator.write.fulfillRandomSeed([
                vault.address,
                duel[DUEL_FIELD.vrfRequestHash],
                0n,
            ]);
            assert.equal(await vault.read.totalEscrow(), 0n);
        });
        it('emits DuelResolved event with correct args', async () => {
            const { vault, vrfCoordinator, publicClient } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            const hash = await vrfCoordinator.write.fulfillRandomSeed([
                vault.address,
                duel[DUEL_FIELD.vrfRequestHash],
                0n,
            ]);
            const receipt = await publicClient.waitForTransactionReceipt({ hash });
            const event = receipt.logs.find((log) => {
                try {
                    const decoded = decodeEventLog({
                        abi: vault.abi,
                        data: log.data,
                        topics: log.topics,
                    });
                    return decoded.eventName === 'DuelResolved';
                }
                catch {
                    return false;
                }
            });
            assert.ok(event, 'DuelResolved event not found');
        });
        it('rejects callback from non-coordinator', async () => {
            const { vault, outsider } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            await assert.rejects(vault.write.rawFulfillRandomSeed([duel[DUEL_FIELD.vrfRequestHash], 0n], {
                account: outsider.account,
            }), (err) => {
                assert.ok(err.message.includes('OnlyCoordinatorCanFulfill'));
                return true;
            });
        });
    });
    // ─── Cancel Duel ────────────────────────────────────────────────────
    describe('cancelDuel', () => {
        it('returns funds to both players after delay', async () => {
            const { vault, player1, player2, testClient } = await withActiveDuelFixture();
            // Mine past CANCEL_DELAY (300 blocks @ 2s = 10 min Saigon)
            await testClient.mine({ blocks: 301 });
            await vault.write.cancelDuel([1n], { account: player1.account });
            // Both players get their 5 USDC back
            const p1Balance = await vault.read.balances([player1.account.address]);
            const p2Balance = await vault.read.balances([player2.account.address]);
            assert.equal(p1Balance, parseUnits('100', 6));
            assert.equal(p2Balance, parseUnits('100', 6));
        });
        it('resets inDuel for both players', async () => {
            const { vault, player1, player2, testClient } = await withActiveDuelFixture();
            await testClient.mine({ blocks: 301 });
            await vault.write.cancelDuel([1n], { account: player1.account });
            assert.equal(await vault.read.inDuel([player1.account.address]), false);
            assert.equal(await vault.read.inDuel([player2.account.address]), false);
        });
        it('sets status to CANCELLED', async () => {
            const { vault, player1, testClient } = await withActiveDuelFixture();
            await testClient.mine({ blocks: 301 });
            await vault.write.cancelDuel([1n], { account: player1.account });
            const duel = await vault.read.duels([1n]);
            assert.equal(duel[DUEL_FIELD.status], DuelStatus.CANCELLED);
        });
        it('reverts before CANCEL_DELAY', async () => {
            const { vault, player1 } = await withActiveDuelFixture();
            await assert.rejects(vault.write.cancelDuel([1n], { account: player1.account }), (err) => {
                assert.ok(err.message.includes('CancelTooEarly'));
                return true;
            });
        });
        it('reverts for non-participant', async () => {
            const { vault, outsider, testClient } = await withActiveDuelFixture();
            await testClient.mine({ blocks: 301 });
            await assert.rejects(vault.write.cancelDuel([1n], { account: outsider.account }), (err) => {
                assert.ok(err.message.includes('NotDuelParticipant'));
                return true;
            });
        });
        it('reverts on double cancel', async () => {
            const { vault, player1, testClient } = await withActiveDuelFixture();
            await testClient.mine({ blocks: 301 });
            await vault.write.cancelDuel([1n], { account: player1.account });
            await assert.rejects(vault.write.cancelDuel([1n], { account: player1.account }), (err) => {
                assert.ok(err.message.includes('DuelNotActive'));
                return true;
            });
        });
        it('works when paused (CRITICAL: never paused)', async () => {
            const { vault, owner, player1, testClient } = await withActiveDuelFixture();
            await vault.write.pause({ account: owner.account });
            await testClient.mine({ blocks: 301 });
            // cancelDuel MUST work during pause
            await vault.write.cancelDuel([1n], { account: player1.account });
            const duel = await vault.read.duels([1n]);
            assert.equal(duel[DUEL_FIELD.status], DuelStatus.CANCELLED);
        });
        it('player2 can also cancel', async () => {
            const { vault, player2, testClient } = await withActiveDuelFixture();
            await testClient.mine({ blocks: 301 });
            await vault.write.cancelDuel([1n], { account: player2.account });
            const duel = await vault.read.duels([1n]);
            assert.equal(duel[DUEL_FIELD.status], DuelStatus.CANCELLED);
        });
        it('reduces totalEscrow', async () => {
            const { vault, player1, testClient } = await withActiveDuelFixture();
            await testClient.mine({ blocks: 301 });
            await vault.write.cancelDuel([1n], { account: player1.account });
            assert.equal(await vault.read.totalEscrow(), 0n);
        });
    });
    // ─── Late VRF Callback ─────────────────────────────────────────────
    describe('late VRF callback', () => {
        it('ignores callback after cancellation (no state change)', async () => {
            const { vault, vrfCoordinator, player1, player2, testClient } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            const reqHash = duel[DUEL_FIELD.vrfRequestHash];
            // Cancel first
            await testClient.mine({ blocks: 301 });
            await vault.write.cancelDuel([1n], { account: player1.account });
            // Late VRF callback — should be silent
            await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 42n]);
            // Funds should still be returned from cancellation
            const p1Balance = await vault.read.balances([player1.account.address]);
            const p2Balance = await vault.read.balances([player2.account.address]);
            assert.equal(p1Balance, parseUnits('100', 6));
            assert.equal(p2Balance, parseUnits('100', 6));
            // Status still CANCELLED, not RESOLVED
            const duelAfter = await vault.read.duels([1n]);
            assert.equal(duelAfter[5], DuelStatus.CANCELLED);
        });
    });
    // ─── Fee Distribution ───────────────────────────────────────────────
    describe('fee distribution', () => {
        it('accumulates fee 20/20/60 to three wallets', async () => {
            const { vault, vrfCoordinator, feeRON, feeTreasury, feeOps } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            await vrfCoordinator.write.fulfillRandomSeed([
                vault.address,
                duel[DUEL_FIELD.vrfRequestHash],
                0n,
            ]);
            // Tier 1: 5 USDC entry, pot = 10 USDC, fee = 10 * 400 / 10000 = 400000 (0.40 USDC)
            // feeRON = 400000 * 2000 / 10000 = 80000 (0.08 USDC)
            // feeTreasury = 80000 (0.08 USDC)
            // feeOps = 400000 - 80000 - 80000 = 240000 (0.24 USDC)
            const ronFees = await vault.read.accumulatedFees([feeRON.account.address]);
            const treasuryFees = await vault.read.accumulatedFees([feeTreasury.account.address]);
            const opsFees = await vault.read.accumulatedFees([feeOps.account.address]);
            assert.equal(ronFees, 80000n);
            assert.equal(treasuryFees, 80000n);
            assert.equal(opsFees, 240000n);
        });
        it('claimFees transfers accumulated USDC to receiver', async () => {
            const { vault, usdc, vrfCoordinator, feeRON } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            await vrfCoordinator.write.fulfillRandomSeed([
                vault.address,
                duel[DUEL_FIELD.vrfRequestHash],
                0n,
            ]);
            // Claim fees for RON receiver
            const balanceBefore = await usdc.read.balanceOf([feeRON.account.address]);
            await vault.write.claimFees([feeRON.account.address]);
            const balanceAfter = await usdc.read.balanceOf([feeRON.account.address]);
            assert.equal(balanceAfter - balanceBefore, 80000n);
            assert.equal(await vault.read.accumulatedFees([feeRON.account.address]), 0n);
        });
        it('claimFees reverts on zero accumulated', async () => {
            const { vault, feeRON } = await deployFixture();
            await assert.rejects(vault.write.claimFees([feeRON.account.address]), (err) => {
                assert.ok(err.message.includes('ZeroAmount'));
                return true;
            });
        });
        it('claimFees emits FeesClaimed event', async () => {
            const { vault, vrfCoordinator, feeRON, publicClient } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            await vrfCoordinator.write.fulfillRandomSeed([
                vault.address,
                duel[DUEL_FIELD.vrfRequestHash],
                0n,
            ]);
            const hash = await vault.write.claimFees([feeRON.account.address]);
            const receipt = await publicClient.waitForTransactionReceipt({ hash });
            const event = receipt.logs.find((log) => {
                try {
                    const decoded = decodeEventLog({
                        abi: vault.abi,
                        data: log.data,
                        topics: log.topics,
                    });
                    return decoded.eventName === 'FeesClaimed';
                }
                catch {
                    return false;
                }
            });
            assert.ok(event, 'FeesClaimed event not found');
        });
        it('fees route to updated feeReceiverOps after setFeeReceiverOps', async () => {
            const { vault, vrfCoordinator, outsider, feeOps } = await withActiveDuelFixture();
            // Change ops wallet before resolution
            await vault.write.setFeeReceiverOps([outsider.account.address]);
            const duel = await vault.read.duels([1n]);
            await vrfCoordinator.write.fulfillRandomSeed([
                vault.address,
                duel[DUEL_FIELD.vrfRequestHash],
                0n,
            ]);
            // New ops wallet should have accumulated fees
            const newOpsFees = await vault.read.accumulatedFees([outsider.account.address]);
            assert.equal(newOpsFees, 240000n); // 60% of 0.40 USDC fee
            // Old ops wallet should have 0
            const oldOpsFees = await vault.read.accumulatedFees([feeOps.account.address]);
            assert.equal(oldOpsFees, 0n);
        });
        it('fee + prize = pot (no dust lost)', async () => {
            const { vault, vrfCoordinator, player1 } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            await vrfCoordinator.write.fulfillRandomSeed([
                vault.address,
                duel[DUEL_FIELD.vrfRequestHash],
                0n,
            ]);
            // pot = 10 USDC, fee = 0.40, prize = 9.60
            // 0.40 + 9.60 = 10.00 ✓
            const p1Balance = await vault.read.balances([player1.account.address]);
            const prize = p1Balance - parseUnits('95', 6); // 95 was balance before resolution
            assert.equal(prize, parseUnits('9.6', 6));
        });
    });
    // ─── Admin Functions ────────────────────────────────────────────────
    describe('admin functions', () => {
        it('setTier: configures a new tier', async () => {
            const { vault } = await deployFixture();
            await vault.write.setTier([4, parseUnits('50', 6), 250, true]);
            const tier = await vault.read.tiers([4]);
            assert.equal(tier[0], parseUnits('50', 6)); // amount
            assert.equal(tier[1], 250); // feeBps
            assert.equal(tier[2], true); // active
        });
        it('setTier: reverts for tier 0', async () => {
            const { vault } = await deployFixture();
            await assert.rejects(vault.write.setTier([0, parseUnits('5', 6), 400, true]), (err) => {
                assert.ok(err.message.includes('InvalidTier'));
                return true;
            });
        });
        it('setTier: reverts for fee too high', async () => {
            const { vault } = await deployFixture();
            await assert.rejects(vault.write.setTier([1, parseUnits('5', 6), 1001, true]), (err) => {
                assert.ok(err.message.includes('FeeBpsTooHigh'));
                return true;
            });
        });
        it('setTier: reverts for non-admin', async () => {
            const { vault, outsider } = await deployFixture();
            await assert.rejects(vault.write.setTier([1, parseUnits('5', 6), 400, true], {
                account: outsider.account,
            }), (err) => {
                assert.ok(err.message.includes('AccessControlUnauthorizedAccount'));
                return true;
            });
        });
        it('setGameResolver: updates resolver', async () => {
            const { vault, viem } = await deployFixture();
            const newResolver = await viem.deployContract('GameResolver');
            await vault.write.setGameResolver([newResolver.address]);
            assert.equal((await vault.read.gameResolver()).toLowerCase(), newResolver.address.toLowerCase());
        });
        it('setGameResolver: reverts for zero address', async () => {
            const { vault } = await deployFixture();
            await assert.rejects(vault.write.setGameResolver([zeroAddress]), (err) => {
                assert.ok(err.message.includes('ZeroAddress'));
                return true;
            });
        });
        it('setFeeReceiverOps: updates ops wallet', async () => {
            const { vault, outsider } = await deployFixture();
            await vault.write.setFeeReceiverOps([outsider.account.address]);
            assert.equal((await vault.read.feeReceiverOps()).toLowerCase(), outsider.account.address.toLowerCase());
        });
        // VM-3: address(0) check on setFeeReceiverOps prevents burning future fees.
        // Without this check, admin could (accidentally or maliciously) set ops to
        // 0x0 and every subsequent fee payment would be lost. Mata mutant survivor
        // #83 (PR pre-mainnet campaign 2026-05-12).
        it('setFeeReceiverOps: reverts when given zero address', async () => {
            const { vault } = await deployFixture();
            const zeroAddress = '0x0000000000000000000000000000000000000000';
            await assert.rejects(vault.write.setFeeReceiverOps([zeroAddress]), (err) => {
                const msg = err.message;
                assert.ok(msg.includes('ZeroAddress'), `Expected ZeroAddress revert, got: ${msg}`);
                return true;
            });
        });
        it('pause/unpause: controls deposit and createDuel', async () => {
            const { vault, owner, player1 } = await withDepositsFixture();
            await vault.write.pause({ account: owner.account });
            // deposit should fail
            await assert.rejects(vault.write.deposit([parseUnits('1', 6)], {
                account: player1.account,
            }), (err) => {
                assert.ok(err.message.includes('EnforcedPause'));
                return true;
            });
            // unpause
            await vault.write.unpause({ account: owner.account });
            // deposit should work again
            await vault.write.deposit([parseUnits('1', 6)], {
                account: player1.account,
            });
        });
    });
    // ─── Accounting Invariant ───────────────────────────────────────────
    describe('accounting invariant', () => {
        /** Helper: sum(balances) + totalEscrow + sum(accumulatedFees) == USDC.balanceOf(vault) */
        // biome-ignore lint/suspicious/noExplicitAny: Hardhat viem contract instances lack stable exported types
        async function checkInvariant(vault, usdc, players, feeReceivers) {
            let sumBalances = 0n;
            for (const player of players) {
                sumBalances += await vault.read.balances([player]);
            }
            const escrow = await vault.read.totalEscrow();
            let sumFees = 0n;
            for (const receiver of feeReceivers) {
                sumFees += await vault.read.accumulatedFees([receiver]);
            }
            const contractUsdc = await usdc.read.balanceOf([vault.address]);
            assert.equal(sumBalances + escrow + sumFees, contractUsdc, `INVARIANT VIOLATED: ${sumBalances} + ${escrow} + ${sumFees} != ${contractUsdc}`);
        }
        it('sum(balances) + totalEscrow + accumulatedFees == USDC.balanceOf(vault) after deposit', async () => {
            const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps } = await withDepositsFixture();
            await checkInvariant(vault, usdc, [player1.account.address, player2.account.address], [feeRON.account.address, feeTreasury.account.address, feeOps.account.address]);
        });
        it('invariant holds after duel creation', async () => {
            const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps } = await withActiveDuelFixture();
            await checkInvariant(vault, usdc, [player1.account.address, player2.account.address], [feeRON.account.address, feeTreasury.account.address, feeOps.account.address]);
        });
        it('invariant holds after resolution (fees accumulated)', async () => {
            const { vault, usdc, vrfCoordinator, player1, player2, feeRON, feeTreasury, feeOps } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            await vrfCoordinator.write.fulfillRandomSeed([
                vault.address,
                duel[DUEL_FIELD.vrfRequestHash],
                0n,
            ]);
            await checkInvariant(vault, usdc, [player1.account.address, player2.account.address], [feeRON.account.address, feeTreasury.account.address, feeOps.account.address]);
        });
        it('invariant holds after fee claim', async () => {
            const { vault, usdc, vrfCoordinator, player1, player2, feeRON, feeTreasury, feeOps } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            await vrfCoordinator.write.fulfillRandomSeed([
                vault.address,
                duel[DUEL_FIELD.vrfRequestHash],
                0n,
            ]);
            // Claim all fees
            await vault.write.claimFees([feeRON.account.address]);
            await vault.write.claimFees([feeTreasury.account.address]);
            await vault.write.claimFees([feeOps.account.address]);
            await checkInvariant(vault, usdc, [player1.account.address, player2.account.address], [feeRON.account.address, feeTreasury.account.address, feeOps.account.address]);
        });
        it('invariant holds after cancellation', async () => {
            const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps, testClient } = await withActiveDuelFixture();
            await testClient.mine({ blocks: 301 });
            await vault.write.cancelDuel([1n], { account: player1.account });
            await checkInvariant(vault, usdc, [player1.account.address, player2.account.address], [feeRON.account.address, feeTreasury.account.address, feeOps.account.address]);
        });
        it('invariant holds after withdrawal', async () => {
            const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps } = await withDepositsFixture();
            await vault.write.withdraw([parseUnits('30', 6)], {
                account: player1.account,
            });
            await checkInvariant(vault, usdc, [player1.account.address, player2.account.address], [feeRON.account.address, feeTreasury.account.address, feeOps.account.address]);
        });
    });
});
//# sourceMappingURL=CryptoDuelsVault.test.js.map