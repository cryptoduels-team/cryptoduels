import { DeployFunction } from 'hardhat-deploy/types';
import { HardhatRuntimeEnvironment } from 'hardhat/types';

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
const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployments, getDeployedContract, getNamedAccounts } = hre;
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