import { deployScript, artifacts } from "../rocketh/deploy.js";

/** Known USDC addresses per chain ID. Lowercase to match on-chain canonical form. */
const USDC: Record<number, string> = {
  2020: "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc",
  202601: "0x067fbff8990c58ab90bae3c97241c5d736053f77",
};

/** Known VRF Coordinator addresses per chain ID. */
const VRF_COORDINATOR: Record<number, string> = {
  2020: "0x16a62a921e7fec5bf867ff5c805b662db757b778",
  202601: "0xa155c6e5d0a5e6b6885a80279177dd5aea099743",
};

/**
 * Validates that a required env var is present and looks like an address.
 * Throws descriptively if missing — prevents silent deploy with bad args.
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required env var: ${name}. Set it in .env before deploying.`,
    );
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new Error(
      `Invalid address in env var ${name}: "${value}". Must be 0x-prefixed, 40 hex chars.`,
    );
  }
  return value;
}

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

    // Validate format even for hardcoded fallbacks (defensive)
    for (const [name, addr] of [["USDC", usdcAddress], ["VRF", vrfAddress]] as const) {
      if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) {
        throw new Error(`Invalid ${name} address: "${addr}"`);
      }
    }

    // Validate all required env vars BEFORE deploying (fail-fast)
    const operatorAddress = requireEnv("OPERATOR_ADDRESS");
    const feeRonAddress = requireEnv("FEE_RON_ADDRESS");
    const feeTreasuryAddress = requireEnv("FEE_TREASURY_ADDRESS");
    const feeOpsAddress = requireEnv("FEE_OPS_ADDRESS");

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
            operatorAddress,
            feeRonAddress,
            feeTreasuryAddress,
            feeOpsAddress,
            gameResolver.address,
            usdcAddress,
          ],
        },
      },
    );
  },
  { tags: ["CryptoDuelsVault"], dependencies: ["GameResolver"] },
);
