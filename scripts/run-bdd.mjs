#!/usr/bin/env node
// Run Cucumber BDD specs with tsx loader for TypeScript step definitions.
// This wrapper avoids pnpm's pre-check install which fails in some Windows environments.

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')

const result = spawnSync(
  'node',
  [
    '--import', 'tsx',
    'node_modules/@cucumber/cucumber/bin/cucumber.js',
    '--require-module', 'tsx',
    '--require', 'specs/support/*.ts',
    '--require', 'specs/step-definitions/**/*.ts',
    'specs/features/**/*.feature',
  ],
  { cwd: root, stdio: 'inherit' }
)

process.exit(result.status ?? 1)