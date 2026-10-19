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

/** The subset of a saved deployment rocketh hands back (`env.getOrNull`). */
export interface RecordedDeploymentLike {
  readonly address: string;
}

/**
 * Refuse to run the vault deploy when the saved record names a vault this
 * deployer cannot upgrade.
 *
 * WHY: on 2026-10-19 `deploy:saigon` died with `UnknownSignerError: Unknown
 * signer for account 0x0000…`. The cause was not the network: the committed
 * records in `deployments/saigon/` still named a vault from an earlier stack
 * (`0xf46e56…`), so rocketh took the UPGRADE path against a proxy that is not
 * ours, read an empty EIP-1967 admin slot (normal for UUPS), and tried to sign
 * with the zero address. The error named a signer instead of the real mistake.
 *
 * The mistake is a stale ledger, and the remedy belongs to the operator. This
 * guard turns the opaque crypto error into that instruction and fails closed.
 *
 * The authority checked is DEFAULT_ADMIN_ROLE, because that is what gates
 * `_authorizeUpgrade` in CryptoDuelsVault — the contract has no `owner()`.
 *
 * @param record the saved `CryptoDuelsVault` deployment, or null when there is
 *   none (a fresh environment — nothing to reconcile).
 * @param deployerIsAdmin reports whether the signing account holds
 *   DEFAULT_ADMIN_ROLE on the recorded vault.
 * @param deployerAddress address of the account the run will sign with, used
 *   only in the message.
 * @param networkName network used in the remediation message.
 */
export async function assertRecordedVaultIsControllable(args: {
  readonly record: RecordedDeploymentLike | null | undefined;
  readonly deployerIsAdmin: (address: string) => Promise<boolean>;
  readonly deployerAddress: string;
  readonly networkName: string;
}): Promise<void> {
  const { record, deployerIsAdmin, deployerAddress, networkName } = args;
  if (!record) return;

  let isAdmin: boolean;
  try {
    isAdmin = await deployerIsAdmin(record.address);
  } catch (error) {
    throw new Error(
      `[deploy-guard] deployments/${networkName}/CryptoDuelsVault.json names ${record.address}, but its role table could not be read — that address is not a controllable vault. Delete the CryptoDuelsVault* records for ${networkName} and re-run the pipeline. Cause: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (!isAdmin) {
    throw new Error(
      `[deploy-guard] deployments/${networkName}/CryptoDuelsVault.json names ${record.address}, where ${deployerAddress} does not hold DEFAULT_ADMIN_ROLE: an upgrade would revert, and rocketh would instead try to sign with the zero address. Reconcile the ledger — delete CryptoDuelsVault.json, CryptoDuelsVault_Proxy.json and CryptoDuelsVault_Implementation.json for ${networkName} — then re-run the pipeline.`,
    );
  }
}

/**
 * Refuse the implicit upgrade path of the proxy helper.
 *
 * WHY: when a record already exists, `deployViaProxy` does not deploy — it
 * UPGRADES the recorded proxy. That transaction is built inside the helper and
 * ignores the EIP-1559 fees the deploy script passes for Ronin, so it fails with
 * `transaction underpriced`, a message that says nothing about upgrades. The
 * same path is also where the zero-signer bug surfaced, because it needs an
 * authority the deploy script never applied for.
 *
 * A deploy script deploys. Upgrading an existing vault is a deliberate act with
 * its own preconditions (timelock, review, migration notes), so it must be
 * requested explicitly rather than inherited from a leftover record.
 *
 * @param record the saved `CryptoDuelsVault` deployment, or null for a fresh stack.
 * @param allowInPlaceUpgrade pass true only when the caller means to upgrade.
 * @param networkName network used in the remediation message.
 */
export function assertNoImplicitUpgrade(args: {
  readonly record: RecordedDeploymentLike | null | undefined;
  readonly allowInPlaceUpgrade: boolean;
  readonly networkName: string;
}): void {
  const { record, allowInPlaceUpgrade, networkName } = args;
  if (!record || allowInPlaceUpgrade) return;

  throw new Error(
    `[deploy-guard] deployments/${networkName}/CryptoDuelsVault.json already names ${record.address}, so this run would UPGRADE that proxy instead of deploying — a transaction the deploy script cannot configure (it fails as "transaction underpriced"). Upgrading is a deliberate act: run the upgrade script for this release, or delete the CryptoDuelsVault* records for ${networkName} to deploy a fresh stack. Set ALLOW_IN_PLACE_UPGRADE=true only if you really mean to upgrade from here.`,
  );
}
