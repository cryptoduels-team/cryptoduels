import type { HardhatRuntimeEnvironment } from "hardhat/types";
import type { DeployFunction } from "hardhat-deploy/types";

const USDC: Record<number, string> = {
  2020: "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc",
  202601: "0x067FBFf8990c58Ab90BaE3c97241C5d736053F77",
};

const VRF_COORDINATOR: Record<number, string> = {
  2020: "0x16a62a921e7fec5bf867ff5c805b662db757b778",
  202601: "0xa60c1e07fa030e4b49eb54950adb298ab94dd312",
};

const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const { deployments, getNamedAccounts, getChainId } = hre;
  const { deploy } = deployments;
  const { deployer } = await getNamedAccounts();
  const chainId = parseInt(await getChainId());

  const gameResolver = await deployments.get("GameResolver");

  const usdcAddress = USDC[chainId];
  const vrfAddress = VRF_COORDINATOR[chainId];

  if (!usdcAddress || !vrfAddress) {
    throw new Error(`No USDC/VRF addresses configured for chainId ${chainId}`);
  }

  await deploy("CryptoDuelsVault", {
    from: deployer,
    args: [vrfAddress], // Constructor arg: VRF coordinator (immutable)
    proxy: {
      proxyContract: "UUPS",
      execute: {
        init: {
          methodName: "initialize",
          args: [
            deployer, // owner (DEFAULT_ADMIN_ROLE)
            process.env.OPERATOR_ADDRESS!,
            process.env.FEE_RON_ADDRESS!,
            process.env.FEE_TREASURY_ADDRESS!,
            process.env.FEE_OPS_ADDRESS!,
            gameResolver.address,
            usdcAddress,
          ],
        },
      },
    },
    log: true,
  });
};

func.tags = ["CryptoDuelsVault"];
func.dependencies = ["GameResolver"];
export default func;
