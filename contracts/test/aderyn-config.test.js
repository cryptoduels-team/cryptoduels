/**
 * Aderyn config validation test — ensures contracts/aderyn.toml exists
 * with correct structure for CryptoDuels.
 *
 * See: .pi/skills/aderyn-analysis/SKILL.md
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
const ADERYN_TOML_PATH = resolve(import.meta.dirname ?? '.', '../aderyn.toml');
describe('aderyn.toml', () => {
    it('exists at contracts/aderyn.toml', () => {
        assert.ok(existsSync(ADERYN_TOML_PATH), `aderyn.toml not found at ${ADERYN_TOML_PATH}`);
    });
    it('has version = 1', () => {
        const content = readFileSync(ADERYN_TOML_PATH, 'utf-8');
        assert.ok(content.includes('version = 1'), 'aderyn.toml must declare version = 1');
    });
    it('excludes test/, mocks/, and node_modules/', () => {
        const content = readFileSync(ADERYN_TOML_PATH, 'utf-8');
        assert.ok(content.includes('"test/"'), 'aderyn.toml must exclude test/');
        assert.ok(content.includes('"mocks/"'), 'aderyn.toml must exclude mocks/');
        assert.ok(content.includes('"node_modules/"'), 'aderyn.toml must exclude node_modules/');
    });
    it('excludes push-zero-opcode and unspecific-solidity-pragma detectors', () => {
        const content = readFileSync(ADERYN_TOML_PATH, 'utf-8');
        assert.ok(content.includes('push-zero-opcode'), 'aderyn.toml must suppress push-zero-opcode (false positive on 0.8.28)');
        assert.ok(content.includes('unspecific-solidity-pragma'), 'aderyn.toml must suppress unspecific-solidity-pragma (we pin 0.8.28)');
    });
});
//# sourceMappingURL=aderyn-config.test.js.map