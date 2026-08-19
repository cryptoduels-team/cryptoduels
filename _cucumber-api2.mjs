import { loadConfiguration } from '@cucumber/cucumber/api';

const config = await loadConfiguration({});
console.log('Config keys:', Object.keys(config));
console.log('require value:', config.require);
console.log('requireModule value:', config.requireModule);
console.log('requireSource value:', config.requireSource);
