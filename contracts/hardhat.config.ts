import { defineConfig, configVariable } from 'hardhat/config';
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
      url: configVariable('SAIGON_RPC_URL'),
      chainId: 202601,
      accounts: [configVariable('DEPLOYER_PRIVATE_KEY')],
    },
    mainnet: {
      type: 'http',
      chainType: 'generic',
      url: configVariable('MAINNET_RPC_URL'),
      chainId: 2020,
      accounts: [configVariable('DEPLOYER_PRIVATE_KEY')],
    },
  },
});
