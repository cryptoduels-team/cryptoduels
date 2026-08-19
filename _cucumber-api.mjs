import { loadConfiguration, loadSources, loadSupport, runCucumber } from '@cucumber/cucumber/api';
import { readFile } from 'fs/promises';

console.log('Testing Cucumber 13 API...');

const config = await loadConfiguration({
  args: {
    config: ['Y:/cryptoduels/specs/cucumber-minimal.json'],
  },
});
console.log('Config loaded.');
console.log('require:', config.require);

// Load the support (step definitions)
const support = await loadSupport({
  config,
  modules: {},
});
console.log('Support loaded.');
console.log('Support type:', typeof support);

// List step definitions
if (support && support.supportCodeLibrary) {
  console.log('Step defs count:', support.supportCodeLibrary.stepDefinitions.length);
  // Print first few step defs
  support.supportCodeLibrary.stepDefinitions.slice(0, 5).forEach((sd, i) => {
    console.log(
      `  Step def ${i}: ${sd.greedyPattern?.pattern?.source || sd.textPattern?.text} (${sd.origin})`,
    );
  });
}
