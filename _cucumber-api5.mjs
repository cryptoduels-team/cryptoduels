import { loadConfiguration } from '@cucumber/cucumber/api';

// Try passing the config path as argv (like CLI does)
const config = await loadConfiguration({
  argv: ['--config', 'Y:/cryptoduels/specs/cucumber-minimal.json'],
});
const uc = config.useConfiguration || {};

console.log('require:', JSON.stringify(uc.require));
console.log('requireModule:', JSON.stringify(uc.requireModule));
console.log('paths:', JSON.stringify(uc.paths));
console.log('format:', JSON.stringify(uc.format));
