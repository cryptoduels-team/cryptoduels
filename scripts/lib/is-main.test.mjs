/**
 * The Windows case is the whole point: the hand-rolled version returned false
 * there, so a script run from the command line did nothing and exited 0.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { isMain } from './is-main.mjs';

test('true when the module is the entry point', () => {
  const entry = process.argv[1];
  assert.equal(isMain(pathToFileURL(entry).href), true);
});

test('false when another file is the entry point', () => {
  assert.equal(isMain('file:///some/other/module.mjs'), false);
});

test('false when there is no entry point at all (imported in a REPL or test runner)', () => {
  assert.equal(isMain('file:///x/y.mjs', ['node']), false);
});

test('builds the URL the way the runtime does, so drive letters and spaces survive', () => {
  const url = pathToFileURL('C:\\dir with space\\script.mjs').href;
  assert.match(url, /^file:\/\/\/C:/);
  assert.ok(url.includes('dir%20with%20space'));
  assert.equal(isMain(url, ['node', 'C:\\dir with space\\script.mjs']), true);
});
