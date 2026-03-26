import { defineConfig, configVariable } from 'hardhat/config';
import HardhatDeploy from 'hardhat-deploy';

export default defineConfig({
  plugins: [HardhatDeploy],
  solidity: '0.8.28',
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
