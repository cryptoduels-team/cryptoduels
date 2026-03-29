import { deployScript, artifacts } from "../rocketh/deploy.js";

const USDC: Record<number, string> = {
  2020: "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc",
  202601: "0x067FBFf8990c58Ab90BaE3c97241C5d736053F77",
};

const VRF_COORDINATOR: Record<number, string> = {
  2020: "0x16a62a921e7fec5bf867ff5c805b662db757b778",
  202601: "0xa60c1e07fa030e4b49eb54950adb298ab94dd312",
};

export default deployScript(
  async ({ deploy, deployViaProxy, namedAccounts, network, get }) => {
    const { deployer } = namedAccounts;
    const chainId = network.chain.id;

    const gameResolver = get("GameResolver");

    const usdcAddress =
      process.env.USDC_ADDRESS || USDC[chainId];
    const vrfAddress =
      process.env.VRF_ADDRESS || VRF_COORDINATOR[chainId];

    if (!usdcAddress || !vrfAddress) {
      throw new Error(
        `No USDC/VRF addresses configured for chainId ${chainId}`,
      );
    }

    await deployViaProxy(
      "CryptoDuelsVault",
      {
        account: deployer,
        artifact: artifacts.CryptoDuelsVault,
        args: [vrfAddress],
      },
      {
        proxyContract: "UUPS",
        owner: deployer,
        execute: {
          methodName: "initialize",
          args: [
            deployer,
            process.env.OPERATOR_ADDRESS!,
            process.env.FEE_RON_ADDRESS!,
            process.env.FEE_TREASURY_ADDRESS!,
            process.env.FEE_OPS_ADDRESS!,
            gameResolver.address,
            usdcAddress,
          ],
        },
      },
    );
  },
  { tags: ["CryptoDuelsVault"], dependencies: ["GameResolver"] },
);
