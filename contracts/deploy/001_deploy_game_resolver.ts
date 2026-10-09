import { artifacts, deployScript } from '../rocketh/deploy.js';
import { assertDeployableEnvironment } from '../rocketh/deploy-guard.js';

export default deployScript(
  async ({ deploy, namedAccounts, network }) => {
    assertDeployableEnvironment({ network });

    const { deployer } = namedAccounts;

    await deploy('GameResolver', {
      account: deployer,
      artifact: artifacts.GameResolver,
    });
  },
  { tags: ['GameResolver'] },
);
