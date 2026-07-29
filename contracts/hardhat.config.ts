import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'hardhat/config';
import HardhatDeploy from 'hardhat-deploy';
import HardhatNodeTestRunner from '@nomicfoundation/hardhat-node-test-runner';
import HardhatViem from '@nomicfoundation/hardhat-viem';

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
      evmVersion: 'amsterdam',
      // Habilita storageLayout en build-info para el gate de
      // `scripts/storage-layout/cli.ts` (P1.1.c). Sin esto, solc omite
      // el bloque y el gate falla con error claro.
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
