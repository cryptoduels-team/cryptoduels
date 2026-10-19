import { getAddress } from 'viem';
import { artifacts, deployScript } from '../rocketh/deploy.js';
import {
  assertDeployableBytecode,
  assertDeployableEnvironment,
  assertNoImplicitUpgrade,
  assertRecordedVaultIsControllable,
} from '../rocketh/deploy-guard.js';
import { RONIN_TX_FEES } from '../rocketh/tx-fees.js';

/** OpenZeppelin DEFAULT_ADMIN_ROLE is bytes32(0). */
const DEFAULT_ADMIN_ROLE = '0x0000000000000000000000000000000000000000000000000000000000000000';

/** Known USDC addresses per chain ID. Lowercase to match on-chain canonical form. */
const USDC: Record<number, string> = {
  2020: '0x0b7007c13325c48911f73a2dad5fa5dcbf808adc',
  202601: '0x067fbff8990c58ab90bae3c97241c5d736053f77',
};

/**
 * Known Ronin VRF Coordinator addresses per chain ID.
 *
 * Source: https://docs.roninchain.com/developers/tools/vrf (verified 2026-05-17
 * via on-chain `estimateRequestRandomFee` returning non-zero, confirming the
 * Sky Mavis oracle backend monitors these addresses).
 *
 * @security PR #137 (April 2026) introduced a phantom address `0xa155c6e5...`
 * here that silently broke every VRF-backed duel for ~42 days. Test
 * `deploy-config.test.ts` now guards against regression of this kind.
 */
const VRF_COORDINATOR: Record<number, string> = {
  2020: '0x16a62a921e7fec5bf867ff5c805b662db757b778',
  202601: '0xa60c1e07fa030e4b49eb54950adb298ab94dd312',
};

/**
 * Validates that a required env var is present and looks like an address.
 * Throws descriptively if missing — prevents silent deploy with bad args.
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var: ${name}. Set it in .env before deploying.`);
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new Error(
      `Invalid address in env var ${name}: "${value}". Must be 0x-prefixed, 40 hex chars.`,
    );
  }
  return value;
}

export default deployScript(
  async ({
    deploy: _deploy,
    deployViaProxy,
    namedAccounts,
    network,
    get,
    read,
    resolveAccount,
  }) => {
    assertDeployableEnvironment({ network });
    assertDeployableBytecode(artifacts.CryptoDuelsVault.deployedBytecode, 'CryptoDuelsVault');

    const { deployer } = namedAccounts;
    const chainId = network.chain.id;

    // A saved record means this run would UPGRADE that proxy. That only works
    // when the vault's owner is the key we sign with; when the ledger is stale
    // the library instead tries to sign with the zero address and reports a
    // confusing `UnknownSignerError`. Fail here, with the real instruction.
    let recorded: Parameters<typeof read>[0] | null = null;
    try {
      recorded = get('CryptoDuelsVault');
    } catch {
      recorded = null;
    }
    if (recorded) {
      assertNoImplicitUpgrade({
        record: recorded as { address: string },
        allowInPlaceUpgrade: process.env.ALLOW_IN_PLACE_UPGRADE === 'true',
        networkName: String(chainId),
      });
      await assertRecordedVaultIsControllable({
        record: recorded as { address: string },
        deployerAddress: resolveAccount(deployer),
        deployerIsAdmin: async () => {
          const result = await read(
            recorded as never,
            {
              functionName: 'hasRole',
              args: [DEFAULT_ADMIN_ROLE, resolveAccount(deployer)],
            } as never,
          );
          // Assert the shape instead of casting it: a contract that stops
          // answering booleans must not read as "the deployer is an admin".
          if (typeof result !== 'boolean') {
            throw new Error(
              `[deploy-guard] hasRole on ${(recorded as { address: string }).address} returned ${typeof result}, not a boolean — refusing to treat that as an admin check.`,
            );
          }
          return result;
        },
        networkName: String(chainId),
      });
    }

    const gameResolver = get('GameResolver');

    const usdcAddress = process.env.USDC_ADDRESS || USDC[chainId];
    const vrfAddress = process.env.VRF_ADDRESS || VRF_COORDINATOR[chainId];

    if (!usdcAddress || !vrfAddress) {
      throw new Error(`No USDC/VRF addresses configured for chainId ${chainId}`);
    }

    // Validate format even for hardcoded fallbacks (defensive)
    for (const [name, addr] of [
      ['USDC', usdcAddress],
      ['VRF', vrfAddress],
    ] as const) {
      if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) {
        throw new Error(`Invalid ${name} address: "${addr}"`);
      }
    }

    // Validate all required env vars BEFORE deploying (fail-fast)
    const operatorAddress = requireEnv('OPERATOR_ADDRESS');
    const feeRonAddress = requireEnv('FEE_RON_ADDRESS');
    const feeTreasuryAddress = requireEnv('FEE_TREASURY_ADDRESS');
    const feeOpsAddress = requireEnv('FEE_OPS_ADDRESS');

    await deployViaProxy(
      'CryptoDuelsVault',
      {
        account: deployer,
        artifact: artifacts.CryptoDuelsVault,
        ...RONIN_TX_FEES,
        // `getAddress` runs an EIP-55 checksum and returns the branded
        // `0x${string}` literal type viem 2.51 now requires for constructor args.
        // The regex pre-check above still earns its keep — it fails fast on
        // length/prefix issues before reaching this call.
        args: [getAddress(vrfAddress)],
      },
      {
        proxyContract: 'UUPS',
        owner: deployer,
        execute: {
          methodName: 'initialize',
          args: [
            deployer,
            operatorAddress,
            feeRonAddress,
            feeTreasuryAddress,
            feeOpsAddress,
            gameResolver.address,
            usdcAddress,
          ],
        },
      },
    );
  },
  { tags: ['CryptoDuelsVault'], dependencies: ['GameResolver'] },
);
