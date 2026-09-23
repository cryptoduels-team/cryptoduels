import 'hardhat-deploy';
import type { HardhatRuntimeEnvironment } from 'hardhat/types/hre';

/**
 * Minimal local interface for the hardhat-deploy members this deploy script consumes.
 * hardhat-deploy ships type-extensions.d.ts that only augments HardhatConfig
 * (generateTypedArtifacts) — it does NOT extend HardhatRuntimeEnvironment,
 * so HRE.deployments / HRE.getNamedAccounts / HRE.getDeployedContract
 * are untyped in Hardhat 3. We declare them here and narrow once.
 */
interface DeployHRE extends HardhatRuntimeEnvironment {
  deployments: { deploy: (name: string, opts: DeployOptions) => Promise<DeployResult> };
  getNamedAccounts: () => Promise<{ [name: string]: string }>;
  getDeployedContract: (name: string) => Promise<{ address: string }>;
}

interface DeployOptions {
  from: string;
  args?: unknown[];
  log?: boolean;
  skipIfAlreadyDeployed?: boolean;
  autoDecodeAbi?: boolean;
  overwrite?: boolean;
  gasLimit?: number;
  gasPrice?: unknown;
  value?: unknown;
  // The hardhat-deploy deploy() method accepts many other options
  // (e.g. gas, constructorArgs, ...). We list the common ones above;
  // the cast on `hre` is the single narrow assertion for the plugin gap.
}

interface DeployResult {
  address: string;
  transactionHash: string;
  receipt: { blockHash: string; blockNumber: number; transactionHash: string };
  isNew?: boolean;
}

// DeployFunction type not exported by hardhat-deploy (exports map only has
// `.`, `./helpers`, and `./v1/solc_0_*`). Inline the minimal signature so
// the deploy script is fully typed. Tags and dependencies are hardhat-deploy
// conventions for declaring script ordering and cross-script dependencies.
type DeployFunction = {
  (hre: DeployHRE): Promise<void>;
  tags?: string[];
  dependencies?: string[];
};

/**
 * Deploy the CommitRevealResolver contract with the Vault address.
 *
 * After deploy:
 * 1. Verify on Sourcify (Ronin chain).
 * 2. Set the resolver address in the Vault if admin:
 *    vault.setGameResolver(resolver.address)
 *
 * NOTE: This is a non-upgradeable contract (no UUPS). If future versions need upgrades,
 * wrap in an ERC1967Proxy with the initialize() pattern per OZ v5.7.0.
 */
const func: DeployFunction = async function (hre) {
  const deploymentsHRE = hre as DeployHRE;
  const { deployments, getDeployedContract, getNamedAccounts } = deploymentsHRE;
  const { deploy } = deployments;
  const { deployer } = await getNamedAccounts();

  const vault = await getDeployedContract('CryptoDuelsVault');
  const vaultAddress = vault.address;

  await deploy('CommitRevealResolver', {
    from: deployer,
    args: [vaultAddress],
    log: true,
    // No proxy — single-version resolver. Future: UUPS if needed.
    skipIfAlreadyDeployed: true,
  });
};

func.tags = ['CommitRevealResolver'];
func.dependencies = ['CryptoDuelsVault'];

export default func;