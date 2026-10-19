import { artifacts, deployScript } from '../rocketh/deploy.js';
import { assertDeployableBytecode, assertDeployableEnvironment } from '../rocketh/deploy-guard.js';

export default deployScript(
  async ({ deploy, namedAccounts, network }) => {
    assertDeployableEnvironment({ network });
    assertDeployableBytecode(artifacts.GameResolver.deployedBytecode, 'GameResolver');

    const { deployer } = namedAccounts;

    await deploy('GameResolver', {
      account: deployer,
      artifact: artifacts.GameResolver,
    });
  },
  { tags: ['GameResolver'] },
);
