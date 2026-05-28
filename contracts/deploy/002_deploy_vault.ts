import type { Artifact } from '@rocketh/core';
import { getAddress } from 'viem';
import { artifacts, deployScript } from '../rocketh/deploy.js';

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
  async ({ deploy: _deploy, deployViaProxy, namedAccounts, network, get }) => {
    const { deployer } = namedAccounts;
    const chainId = network.chain.id;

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
        // OpenZeppelin contracts-upgradeable emits `@custom:oz-upgrades-unsafe-allow`
        // natspec on UUPS constructors, which Solidity compiles into
        // `devdoc.methods.constructor` carrying that custom key. @rocketh/deploy
        // 0.19.7 tightened `DevMethodDoc` to forbid custom keys, so the inferred
        // artifact type no longer assigns. The runtime structure is unchanged
        // and other artifacts without the natspec (e.g. GameResolver) deploy
        // through `deploy(...)` with no cast — only the proxy path needs this.
        //
        // Re-verified empirically on 2026-05-28 against `@rocketh/proxy@^0.19.13`
        // (bumped in PR #570): removing the cast still produces TS2322 with the
        // same 1-entry mismatch in the inferred ABI tuple, so the upstream fix
        // has not landed yet. Tracked in issue #246.
        artifact: artifacts.CryptoDuelsVault as Artifact<
          typeof artifacts.CryptoDuelsVault.abi
        >,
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
