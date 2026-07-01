#!/usr/bin/env node
// Wrapper: calls the Node.js sync script
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const script = join(__dirname, '..', '.opencode', 'skills', 'skill-sync', 'assets', 'sync.mjs');
const result = spawnSync('node', [script, ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(result.status ?? 1);
