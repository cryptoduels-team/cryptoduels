import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseNetwork, resolveVault } from '../../scripts/check-tier-parity.lib.js';
const VALID = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
describe('check-tier-parity target resolution', () => {
    describe('parseNetwork', () => {
        it('defaults to saigon when unset', () => {
            assert.equal(parseNetwork(undefined), 'saigon');
        });
        it('accepts the two known networks', () => {
            assert.equal(parseNetwork('saigon'), 'saigon');
            assert.equal(parseNetwork('mainnet'), 'mainnet');
        });
        it('throws on any other value so a typo cannot misroute the gate', () => {
            assert.throws(() => parseNetwork('mainet'), /Invalid NETWORK/);
            assert.throws(() => parseNetwork(''), /Invalid NETWORK/);
        });
    });
    describe('resolveVault', () => {
        it('uses the env override when provided', () => {
            assert.equal(resolveVault(VALID, undefined, 'saigon'), VALID);
        });
        it('falls back to the canonical address when there is no override', () => {
            assert.equal(resolveVault(undefined, VALID, 'saigon'), VALID);
        });
        // Regression: the old `as Address` cast returned `undefined` here (mainnet
        // vault is undefined pre-deploy), feeding undefined into readContract. The
        // gate must instead fail loud.
        it('throws when neither override nor canonical address exists (mainnet pre-deploy)', () => {
            assert.throws(() => resolveVault(undefined, undefined, 'mainnet'), /No valid vault for NETWORK=mainnet/);
        });
        it('throws on a malformed override instead of trusting it', () => {
            assert.throws(() => resolveVault('0xnothex', undefined, 'saigon'), /No valid vault/);
        });
    });
});
//# sourceMappingURL=check-tier-parity.test.js.map