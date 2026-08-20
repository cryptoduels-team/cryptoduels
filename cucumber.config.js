// Cucumber BDD configuration for CryptoDuels
import { readFileSync } from 'node:fs';

console.error('[CONFIG] Loading cucumber BDD config');

// Auto-detect cwd from import.meta.url to resolve paths correctly
const cwd = process.cwd();

export default {
  strict: true,
  format: [
    'progress',
    'json:reports/cucumber-report.json',
    'html:reports/cucumber-report.html',
    'junit:reports/cucumber-results.xml',
  ],
  // Cucumber 13: 'require' loads TS modules via requireModule
  require: [
    'specs/support/hooks.ts',
    'specs/support/bdd-fixture-helpers.ts',
    'apps/worker/tests/bdd-helpers.ts',
    'specs/step-definitions/**/*.ts',
  ],
  requireModule: ['tsx'],
  // Filter by tags
  tags: '( @bdd or @c1 or @c2 or @c3 or @c4 or @c5 or @c6 or @wt or @auth-siwe or @chess or @game-resolution ) and not @skip',
  timeout: 30000,
  order: 'defined',
  retry: {
    limit: 2,
    filter: true,
  },
};
