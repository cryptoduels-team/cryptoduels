/**
 * Deploy-time network guard.
 *
 * WHY: `deploy:saigon` / `deploy:mainnet` run a preflight before `hardhat
 * deploy`, but `hardhat deploy --network <anything>` can be typed directly and
 * skips it. The guard that actually cannot be bypassed has to run inside the
 * scripts themselves, so it lives here and every deploy script calls it first.
 *
 * It refuses to run a deploy script when:
 *   - the run is a FORK (a fork must never write deployment records);
 *   - the connected chain is neither Saigon (202601) nor Ronin mainnet (2020);
 *   - the chain is 2020 (mainnet — and the local node, which shares that id)
 *     without an explicit `CONFIRM_MAINNET_DEPLOY=true`.
 *
 * @security Chain 2020 means REAL FUNDS. The local `hardhat` network shares
 * that id on purpose, so the id alone can never distinguish them and the
 * confirmation is required either way.
 *
 * @module rocketh/deploy-guard
 */

/** Ronin Saigon testnet chain id. */
export const SAIGON_CHAIN_ID = 202_601;
/** Ronin mainnet chain id (also the local `hardhat` network id). */
export const RONIN_MAINNET_CHAIN_ID = 2_020;

/** The subset of rocketh's `env.network` this guard needs. */
export interface DeployNetworkLike {
  readonly chain: { readonly id: number };
  /** Present exactly when the run is a fork (rocketh ForkDescriptor). */
  readonly fork?: unknown;
}

/** The subset of `env` this guard needs. */
export interface DeployEnvironmentLike {
  readonly network: DeployNetworkLike;
}

/**
 * Throw when the deploy script must not run against the connected network.
 * Pure given the env and the environment-variable map (both injected).
 */
export function assertDeployableEnvironment(
  env: DeployEnvironmentLike,
  envVars: Readonly<Record<string, string | undefined>> = process.env,
): void {
  if (env.network.fork) {
    throw new Error(
      '[deploy-guard] refusing to run a deploy script on a FORK — a fork must never write deployment records.',
    );
  }

  const chainId = env.network.chain.id;
  if (chainId === SAIGON_CHAIN_ID) return;

  if (chainId === RONIN_MAINNET_CHAIN_ID) {
    if (envVars.CONFIRM_MAINNET_DEPLOY !== 'true') {
      throw new Error(
        '[deploy-guard] refusing chain 2020 (Ronin mainnet / local hardhat) without CONFIRM_MAINNET_DEPLOY=true.',
      );
    }
    return;
  }

  throw new Error(
    `[deploy-guard] refusing chain ${chainId}: only Saigon (${SAIGON_CHAIN_ID}) and Ronin mainnet (${RONIN_MAINNET_CHAIN_ID}) are deploy targets.`,
  );
}

/** EIP-170 hard cap on deployed runtime bytecode, in bytes. */
export const EIP170_RUNTIME_LIMIT_BYTES = 24_576;

/**
 * Throw when a contract's RUNTIME bytecode cannot exist on chain.
 *
 * WHY: on 2026-10-18 a deploy run failed with the opaque
 * `ProviderError: EVM error: CreateContractSizeLimit` because the build had
 * produced a 25,129-byte artifact (compiled without `viaIR`) while the source
 * itself fits in 21,739 bytes. The chain rejects the deployment AFTER paying
 * gas estimation, so the failure surfaces as an RPC error with no hint.
 *
 * Checking the artifact inside the deploy script cannot be bypassed (same
 * reasoning as `assertDeployableEnvironment`): a direct
 * `hardhat deploy --network X` still runs it.
 *
 * @param hexBytecode `artifact.deployedBytecode` — the RUNTIME code, not the
 *   creation code. Creation code is larger and the chain does not cap it.
 */
export function assertDeployableBytecode(
  hexBytecode: string | undefined,
  contractName: string,
): void {
  if (!hexBytecode || hexBytecode === '0x') {
    throw new Error(
      `[deploy-guard] ${contractName} has no runtime bytecode in its artifact — the build is stale or the contract never compiled. Run \`pnpm --filter @cryptoduels/contracts compile\` and retry.`,
    );
  }

  const sizeBytes = (hexBytecode.length - 2) / 2;
  if (sizeBytes > EIP170_RUNTIME_LIMIT_BYTES) {
    throw new Error(
      `[deploy-guard] ${contractName} runtime bytecode is ${sizeBytes} bytes, over the EIP-170 limit of ${EIP170_RUNTIME_LIMIT_BYTES}. The chain would reject this deployment (CreateContractSizeLimit). A stale artifact is the usual cause: \`viaIR\` is enabled in hardhat.config.ts, so run \`pnpm --filter @cryptoduels/contracts compile --force\` and retry.`,
    );
  }
}
