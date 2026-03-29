import { deployScript, artifacts } from "../rocketh/deploy.js";

export default deployScript(
  async ({ deploy, namedAccounts }) => {
    const { deployer } = namedAccounts;

    await deploy("GameResolver", {
      account: deployer,
      artifact: artifacts.GameResolver,
    });
  },
  { tags: ["GameResolver"] },
);
