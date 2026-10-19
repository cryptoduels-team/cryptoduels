import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import HardhatNodeTestRunner from '@nomicfoundation/hardhat-node-test-runner';
import HardhatViem from '@nomicfoundation/hardhat-viem';
import { defineConfig } from 'hardhat/config';
import HardhatDeploy from 'hardhat-deploy';

// hardhat-deploy v2 (rocketh) resolves `destinations[].folder` against
// process.cwd(), not Hardhat's paths.root. Pinning an absolute path keeps
// the generated/ tree under contracts/ no matter where the command runs.
const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const generatedFolder = path.join(projectRoot, 'generated');

export default defineConfig({
  plugins: [HardhatDeploy, HardhatNodeTestRunner, HardhatViem],
  generateTypedArtifacts: {
    destinations: [{ mode: 'javascript', folder: generatedFolder }],
  },
  solidity: {
    version: '0.8.28',
    settings: {
      optimizer: { enabled: true, runs: 200 },
      // viaIR keeps the production optimizer settings while fitting the vault under
      // the 24576-byte EIP-170 limit (21454 vs 24806 with the legacy pipeline).
      // Build-time only: no runtime gas cost.
      viaIR: true,
      // Ronin L2 runtime uses OP Stack fork — solc compiler default is sufficient.
      // No explicit evmVersion needed; bytecode is forward-compatible.
      outputSelection: {
        '*': {
          '*': ['storageLayout', 'abi', 'evm.bytecode', 'evm.deployedBytecode', 'metadata'],
          '': ['ast'],
        },
      },
    },
  },
  networks: {
    hardhat: {
      type: 'edr-simulated',
      chainType: 'generic',
      chainId: 2020,
    },
    saigon: {
      type: 'http',
      chainType: 'generic',
      url: process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc',
      chainId: 202601,
      accounts: process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [],
      // Ronin post-L2 hardfork: fixed priority fee floor of 21 gwei
      // (docs.roninchain.com/developers/tools/vrf). Without this, auto gas
      // estimation produces `transaction underpriced` on Saigon endpoints.
      // Hardhat 3 removed the `--gasprice` CLI flag; the value lives here.
      // Saigon rejects 21 gwei as underpriced since the L2 hardfork; the node
      // demands a priority fee well above the 20 gwei floor. 100 gwei is the
      // value the incident notes converged on. Testnet only.
      gasPrice: 100_000_000_000n,
    },
    mainnet: {
      type: 'http',
      chainType: 'generic',
      url: process.env.MAINNET_RPC_URL ?? 'https://api.roninchain.com/rpc',
      chainId: 2020,
      accounts: process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [],
    },
  },
});
