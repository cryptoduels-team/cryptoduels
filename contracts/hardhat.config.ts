import 'dotenv/config';
import { defineConfig } from 'hardhat/config';
import HardhatDeploy from 'hardhat-deploy';
import HardhatNodeTestRunner from '@nomicfoundation/hardhat-node-test-runner';
import HardhatViem from '@nomicfoundation/hardhat-viem';

export default defineConfig({
  plugins: [HardhatDeploy, HardhatNodeTestRunner, HardhatViem],
  solidity: {
    version: '0.8.28',
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'cancun',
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
