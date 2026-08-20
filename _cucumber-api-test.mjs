import { api } from '@cucumber/cucumber/api';

console.log('api keys:', Object.keys(api || {}));

const c = await import('@cucumber/cucumber');
console.log('c keys:', Object.keys(c));
console.log('default:', typeof c.default);
