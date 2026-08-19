import { Given } from '@cucumber/cucumber';

console.log('[IMPORTED] step file loaded');

Given(/^A simple step$/, () => {
  console.log('[EXECUTED] step executed');
});
