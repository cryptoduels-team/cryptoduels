/**
 * INT-A: F2-P1.3 — post-deploy invariants
 *
 * Cierra el ítem F2-P1.3 del TDD-ROADMAP. Test de integración que tras
 * desplegar el stack en chain local Hardhat verifica las cuatro dimensiones
 * que matan a un deploy en producción:
 *
 *   1. Ownership: DEFAULT_ADMIN_ROLE / OPERATOR_ROLE asignados al destinatario
 *      correcto. Outsiders sin permisos. Fee receivers no zero.
 *   2. Address canonization: `packages/shared/src/constants/addresses.ts`
 *      es shape-válido (chainId, hex format, non-zero donde corresponde) y
 *      coincide con los `deployments/<network>/*.json` (drift detection real
 *      contra artifacts de hardhat-deploy).
 *   3. Storage layout: cada contrato bajo gate tiene baseline file. La
 *      validación profunda vive en `storage-layout.sentinel.test.ts` — aquí
 *      sólo aseguramos presencia para no shippear sin baseline.
 *   4. Smoke crítico: deposit → withdraw end-to-end + invariante on-chain
 *      `sum(balances) + sum(escrows) == USDC.balanceOf(vault)`.
 *
 * Si este test falla, el deploy NO debe ir a Saigon/mainnet. Es la red de
 * seguridad post-deploy automatizada que CryptoDuels necesita antes de mover
 * USDC real.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseUnits, zeroAddress } from 'viem';
import { ADDRESSES } from '../../../packages/shared/src/constants/addresses.js';
import { BASELINE_DIR, loadLatestBuildInfoFor, TRACKED_CONTRACTS, } from '../../scripts/storage-layout/build-info.js';
import { compareLayouts, extractLayoutFromBuildInfo, validateLayoutShape, } from '../../scripts/storage-layout/lib.js';
import { deployFixture } from '../helpers/fixtures.js';
const HERE = dirname(fileURLToPath(import.meta.url));
const CONTRACTS_ROOT = join(HERE, '..', '..');
const DEPLOYMENTS_DIR = join(CONTRACTS_ROOT, 'deployments');
/** ERC-1967 implementation slot. `bytes32(uint256(keccak256('eip1967.proxy.implementation')) - 1)`. */
const ERC1967_IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
/** OZ AccessControl `DEFAULT_ADMIN_ROLE` is the canonical zero bytes32. */
const DEFAULT_ADMIN_ROLE = '0x0000000000000000000000000000000000000000000000000000000000000000';
/** Format `0x` + 40 lowercase hex chars. Mirrors the type alias `Address`. */
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
/** Read `address` field from a hardhat-deploy artifact JSON, returning lowercased. */
function readDeployedAddress(network, contract) {
    const path = join(DEPLOYMENTS_DIR, network, `${contract}.json`);
    if (!existsSync(path))
        return null;
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    if (typeof parsed.address !== 'string')
        return null;
    return parsed.address.toLowerCase();
}
describe('INT-A: F2-P1.3 — post-deploy invariants', () => {
    // ─── Group 1: Ownership invariants ────────────────────────────────────
    describe('Ownership invariants (AccessControl + immutability)', () => {
        it('OWN-1: owner holds DEFAULT_ADMIN_ROLE', async () => {
            const { vault, owner } = await deployFixture();
            const has = await vault.read.hasRole([DEFAULT_ADMIN_ROLE, owner.account.address]);
            assert.equal(has, true, 'owner must hold DEFAULT_ADMIN_ROLE post-init');
        });
        it('OWN-2: operator holds OPERATOR_ROLE', async () => {
            const { vault, operator } = await deployFixture();
            const operatorRole = await vault.read.OPERATOR_ROLE();
            const has = await vault.read.hasRole([operatorRole, operator.account.address]);
            assert.equal(has, true, 'operator must hold OPERATOR_ROLE post-init');
        });
        it('OWN-3: outsider does NOT hold DEFAULT_ADMIN_ROLE', async () => {
            const { vault, outsider } = await deployFixture();
            const has = await vault.read.hasRole([DEFAULT_ADMIN_ROLE, outsider.account.address]);
            assert.equal(has, false, 'outsider must NOT hold DEFAULT_ADMIN_ROLE — privilege escalation guard');
        });
        it('OWN-4: outsider does NOT hold OPERATOR_ROLE', async () => {
            const { vault, outsider } = await deployFixture();
            const operatorRole = await vault.read.OPERATOR_ROLE();
            const has = await vault.read.hasRole([operatorRole, outsider.account.address]);
            assert.equal(has, false, 'outsider must NOT hold OPERATOR_ROLE — only operator can createDuel');
        });
        it('OWN-5: fee receivers are non-zero', async () => {
            const { vault } = await deployFixture();
            const ron = (await vault.read.feeReceiverRON()).toLowerCase();
            const treasury = (await vault.read.feeReceiverTreasury()).toLowerCase();
            const ops = (await vault.read.feeReceiverOps()).toLowerCase();
            assert.notEqual(ron, zeroAddress, 'feeReceiverRON must be non-zero');
            assert.notEqual(treasury, zeroAddress, 'feeReceiverTreasury must be non-zero');
            assert.notEqual(ops, zeroAddress, 'feeReceiverOps must be non-zero');
        });
        it('OWN-6: fee receivers are unique addresses', async () => {
            const { vault } = await deployFixture();
            const ron = (await vault.read.feeReceiverRON()).toLowerCase();
            const treasury = (await vault.read.feeReceiverTreasury()).toLowerCase();
            const ops = (await vault.read.feeReceiverOps()).toLowerCase();
            const set = new Set([ron, treasury, ops]);
            assert.equal(set.size, 3, `fee receivers must be 3 distinct addresses, got duplicates: RON=${ron} Treasury=${treasury} Ops=${ops}`);
        });
        it('OWN-7: usdc and gameResolver pointers are non-zero', async () => {
            const { vault, usdc, resolver } = await deployFixture();
            const vaultUsdc = (await vault.read.usdc()).toLowerCase();
            const vaultResolver = (await vault.read.gameResolver()).toLowerCase();
            assert.notEqual(vaultUsdc, zeroAddress, 'vault.usdc must be non-zero');
            assert.notEqual(vaultResolver, zeroAddress, 'vault.gameResolver must be non-zero');
            assert.equal(vaultUsdc, usdc.address.toLowerCase(), 'vault.usdc must match deployed mock USDC');
            assert.equal(vaultResolver, resolver.address.toLowerCase(), 'vault.gameResolver must match deployed GameResolver');
        });
        it('OWN-8: ERC-1967 implementation slot points to the deployed implementation', async () => {
            const { vault, vaultImpl, publicClient } = await deployFixture();
            const stored = await publicClient.getStorageAt({
                address: vault.address,
                slot: ERC1967_IMPL_SLOT,
            });
            assert.ok(typeof stored === 'string', 'storage read must return Hex');
            // Last 20 bytes (40 hex chars after `0x`) hold the address; pad-zero left-aligned.
            const implFromSlot = `0x${stored.slice(-40)}`.toLowerCase();
            assert.equal(implFromSlot, vaultImpl.address.toLowerCase(), 'ERC-1967 impl slot must match deployed implementation address');
        });
    });
    // ─── Group 2: Address canonization invariants ─────────────────────────
    describe('Address canonization (shared SSOT ↔ deployments artifacts)', () => {
        it('ADDR-1: chain IDs are the canonical Ronin values', () => {
            assert.equal(ADDRESSES.mainnet.chainId, 2020, 'mainnet chainId must be 2020');
            assert.equal(ADDRESSES.saigon.chainId, 202601, 'saigon chainId must be 202601 (post-L2)');
        });
        it('ADDR-2: saigon canonical addresses are non-zero and well-formed', () => {
            const s = ADDRESSES.saigon;
            assert.match(s.usdc, ADDRESS_RE, 'saigon.usdc shape');
            assert.match(s.vrf, ADDRESS_RE, 'saigon.vrf shape');
            assert.ok(s.vault, 'saigon.vault must be deployed (not undefined)');
            assert.ok(s.gameResolver, 'saigon.gameResolver must be deployed (not undefined)');
            assert.match(s.vault, ADDRESS_RE, 'saigon.vault shape (deployed)');
            assert.match(s.gameResolver, ADDRESS_RE, 'saigon.gameResolver shape (deployed)');
        });
        it('ADDR-3: mainnet USDC and VRF are non-zero (vault/resolver pending deploy)', () => {
            const m = ADDRESSES.mainnet;
            assert.match(m.usdc, ADDRESS_RE, 'mainnet.usdc must be set ahead of vault deploy');
            assert.match(m.vrf, ADDRESS_RE, 'mainnet.vrf must be set ahead of vault deploy');
            // Post-F2-P3.1: vault and gameResolver are `Address | undefined` — empty
            // string is no longer a valid value (the cast `'' as 0x${string}` was the
            // root smell that motivated the refactor).
            const vaultOk = m.vault === undefined || ADDRESS_RE.test(m.vault);
            const resolverOk = m.gameResolver === undefined || ADDRESS_RE.test(m.gameResolver);
            assert.equal(vaultOk, true, 'mainnet.vault must be undefined OR valid 0x-address');
            assert.equal(resolverOk, true, 'mainnet.gameResolver must be undefined OR valid 0x-address');
        });
        it('DRIFT-1: deployed Saigon Vault address matches the shared SSOT', () => {
            const deployed = readDeployedAddress('saigon', 'CryptoDuelsVault');
            if (deployed === null) {
                // No artifact → nothing to drift against (fresh checkout). Skip silently.
                return;
            }
            const canonical = ADDRESSES.saigon.vault;
            assert.ok(canonical, 'shared.saigon.vault is undefined despite a saigon deploy artifact existing — DRIFT');
            assert.equal(deployed, canonical.toLowerCase(), `DRIFT: deployments/saigon/CryptoDuelsVault.json (${deployed}) ≠ ` +
                `shared addresses (${canonical.toLowerCase()}). ` +
                `Update packages/shared/src/constants/addresses.ts to match the latest deploy.`);
        });
        it('DRIFT-2: deployed Saigon GameResolver address matches the shared SSOT', () => {
            const deployed = readDeployedAddress('saigon', 'GameResolver');
            if (deployed === null)
                return;
            const canonical = ADDRESSES.saigon.gameResolver;
            assert.ok(canonical, 'shared.saigon.gameResolver is undefined despite a saigon deploy artifact existing — DRIFT');
            assert.equal(deployed, canonical.toLowerCase(), `DRIFT: deployments/saigon/GameResolver.json ≠ shared addresses. ` +
                `Update packages/shared/src/constants/addresses.ts.`);
        });
        it('DRIFT-3: if mainnet deploy artifact exists, shared.mainnet.vault is set and matches', () => {
            const deployed = readDeployedAddress('ronin', 'CryptoDuelsVault');
            if (deployed === null)
                return; // No mainnet deploy yet.
            assert.notEqual(ADDRESSES.mainnet.vault, undefined, 'Mainnet artifact exists but shared.mainnet.vault is undefined — DRIFT, fund-loss risk');
            assert.equal(deployed, ADDRESSES.mainnet.vault?.toLowerCase(), 'mainnet vault drift');
        });
        it('DRIFT-4: if mainnet deploy artifact exists, shared.mainnet.gameResolver is set and matches', () => {
            const deployed = readDeployedAddress('ronin', 'GameResolver');
            if (deployed === null)
                return;
            assert.notEqual(ADDRESSES.mainnet.gameResolver, undefined, 'Mainnet artifact exists but shared.mainnet.gameResolver is undefined — DRIFT');
            assert.equal(deployed, ADDRESSES.mainnet.gameResolver?.toLowerCase(), 'mainnet gameResolver drift');
        });
    });
    // ─── Group 3: Storage layout presence ─────────────────────────────────
    describe('Storage layout baseline presence (deep validation lives in sentinel)', () => {
        for (const contract of TRACKED_CONTRACTS) {
            it(`STORAGE-1: ${contract.contractName} has a committed baseline`, () => {
                const baselinePath = join(BASELINE_DIR, `${contract.contractName}.baseline.json`);
                assert.ok(existsSync(baselinePath), `Missing baseline at ${baselinePath} — run 'pnpm --filter contracts storage:update'`);
                // Light shape validation — full diffing is the sentinel test's job.
                const parsed = JSON.parse(readFileSync(baselinePath, 'utf8'));
                const baseline = validateLayoutShape(parsed, baselinePath);
                const buildInfo = loadLatestBuildInfoFor(contract, { assertNotStale: true });
                const current = extractLayoutFromBuildInfo(buildInfo, contract.sourceFile, contract.contractName);
                const result = compareLayouts(baseline, current);
                assert.equal(result.safe, true, `${contract.contractName}: storage layout drift detected — see sentinel test for diff`);
            });
        }
    });
    // ─── Group 4: Smoke crítico end-to-end ────────────────────────────────
    describe('Smoke crítico: deposit → withdraw + on-chain invariant', () => {
        it('SMOKE-1: deposit increases vault USDC balance and decreases player USDC by exact amount', async () => {
            const { vault, usdc, player1 } = await deployFixture();
            const amount = parseUnits('100', 6);
            const playerBefore = await usdc.read.balanceOf([player1.account.address]);
            const vaultBefore = await usdc.read.balanceOf([vault.address]);
            await vault.write.deposit([amount], { account: player1.account });
            const playerAfter = await usdc.read.balanceOf([player1.account.address]);
            const vaultAfter = await usdc.read.balanceOf([vault.address]);
            assert.equal(playerBefore - playerAfter, amount, 'player USDC must decrease by deposit amount');
            assert.equal(vaultAfter - vaultBefore, amount, 'vault USDC must increase by deposit amount');
        });
        it('SMOKE-2: withdraw restores player USDC to pre-deposit value (zero fee path)', async () => {
            const { vault, usdc, player1 } = await deployFixture();
            const amount = parseUnits('100', 6);
            const start = await usdc.read.balanceOf([player1.account.address]);
            await vault.write.deposit([amount], { account: player1.account });
            await vault.write.withdraw([amount], { account: player1.account });
            const end = await usdc.read.balanceOf([player1.account.address]);
            assert.equal(end, start, 'deposit + withdraw must net zero (no fees on round-trip)');
        });
        it('SMOKE-3: invariant `sum(balances) + sum(escrows) == USDC.balanceOf(vault)` holds after deposits', async () => {
            const { vault, usdc, player1, player2 } = await deployFixture();
            const a = parseUnits('100', 6);
            const b = parseUnits('25', 6);
            await vault.write.deposit([a], { account: player1.account });
            await vault.write.deposit([b], { account: player2.account });
            const vaultBalance = await usdc.read.balanceOf([vault.address]);
            const balP1 = await vault.read.balances([player1.account.address]);
            const balP2 = await vault.read.balances([player2.account.address]);
            // No active escrows in this fixture state — invariant simplifies to balances ≡ vault USDC.
            assert.equal(balP1 + balP2, vaultBalance, `INV-FundConservation: sum(balances) [${balP1 + balP2}] != USDC.balanceOf(vault) [${vaultBalance}]`);
        });
        it('SMOKE-4: invariant returns to zero after both players withdraw fully', async () => {
            const { vault, usdc, player1, player2 } = await deployFixture();
            const a = parseUnits('100', 6);
            const b = parseUnits('25', 6);
            await vault.write.deposit([a], { account: player1.account });
            await vault.write.deposit([b], { account: player2.account });
            await vault.write.withdraw([a], { account: player1.account });
            await vault.write.withdraw([b], { account: player2.account });
            const vaultBalance = await usdc.read.balanceOf([vault.address]);
            assert.equal(vaultBalance, 0n, 'vault USDC must be exactly 0 after all withdrawals');
        });
    });
});
//# sourceMappingURL=deploy-invariants.test.js.map