import { loadConfiguration } from '@cucumber/cucumber/api';
import { existsSync, readFileSync } from 'fs';

console.log('Config file exists:', existsSync('Y:/cryptoduels/specs/cucumber-minimal.json'));
console.log(
  'Config file content:',
  readFileSync('Y:/cryptoduels/specs/cucumber-minimal.json', 'utf8').substring(0, 200),
);

const config = await loadConfiguration({ args: {} });
console.log('All config keys:', Object.keys(config.useConfiguration || {}));

// Check the full structure
const uc = config.useConfiguration || {};
for (const [key, val] of Object.entries(uc).slice(0, 20)) {
  console.log(`  ${key}: ${JSON.stringify(val).substring(0, 100)}`);
}
