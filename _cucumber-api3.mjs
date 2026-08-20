import { loadConfiguration } from '@cucumber/cucumber/api';

// Try different argument formats
const configs = [
  { argv: [] },
  { argv: ['--config', 'Y:/cryptoduels/specs/cucumber-minimal.json'] },
  { args: { config: ['Y:/cryptoduels/specs/cucumber-minimal.json'] } },
  { args: ['--config', 'Y:/cryptoduels/specs/cucumber-minimal.json'] },
  { args: {} },
];

for (const opts of configs) {
  try {
    const config = await loadConfiguration(opts);
    const hasRequire = config.useConfiguration?.require || config.require;
    console.log(
      `Config ${JSON.stringify(opts).substring(0, 40)}: require=${hasRequire ? 'YES' : 'NO'}`,
    );
    if (hasRequire) {
      console.log('  Required:', hasRequire.slice(0, 3).join(', '));
    }
  } catch (e) {
    console.log(
      `Config ${JSON.stringify(opts).substring(0, 40)}: ERROR - ${e.message.split('\\n')[0].substring(0, 60)}`,
    );
  }
}
