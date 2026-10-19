import { artifacts, deployScript } from '../rocketh/deploy.js';
import { assertDeployableBytecode, assertDeployableEnvironment } from '../rocketh/deploy-guard.js';
import { RONIN_TX_FEES } from '../rocketh/tx-fees.js';

export default deployScript(
  async ({ deploy, namedAccounts, network }) => {
    assertDeployableEnvironment({ network });
    assertDeployableBytecode(artifacts.GameResolver.deployedBytecode, 'GameResolver');

    const { deployer } = namedAccounts;

    await deploy('GameResolver', {
      account: deployer,
      artifact: artifacts.GameResolver,
      ...RONIN_TX_FEES,
    });
  },
  { tags: ['GameResolver'] },
);
