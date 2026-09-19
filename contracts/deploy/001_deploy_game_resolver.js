import { artifacts, deployScript } from '../rocketh/deploy.js';
export default deployScript(async ({ deploy, namedAccounts }) => {
    const { deployer } = namedAccounts;
    await deploy('GameResolver', {
        account: deployer,
        artifact: artifacts.GameResolver,
    });
}, { tags: ['GameResolver'] });
//# sourceMappingURL=001_deploy_game_resolver.js.map