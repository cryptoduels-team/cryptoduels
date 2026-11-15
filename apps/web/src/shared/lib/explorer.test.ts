import { describe, expect, it } from 'vitest';
import { explorerTxUrl } from '@/shared/lib/explorer';

const SAIGON_TX = '0x2b3fdeee9344689087b73643e847bed04c397ed2a0a6373f0c883eab68a6033c';
const MAINNET_TX = '0x5436dae1f3b0e9d1c6b1a2f6a2d5f1c9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3';

describe('EXP.1 — explorerTxUrl picks the explorer of the chain that holds the transaction', () => {
  it('EXP.1a — Saigon (202601) resolves to the Saigon explorer', () => {
    // The duel that produced this hash ran on Saigon. Linking it to the mainnet
    // explorer returns "transaction not found", which is the defect this fixes.
    expect(explorerTxUrl(202601, SAIGON_TX)).toBe(
      `https://saigon-explorer.roninchain.com/tx/${SAIGON_TX}`,
    );
  });

  it('EXP.1b — Ronin mainnet (2020) resolves to the mainnet explorer', () => {
    // Bidirectional: adopting mainnet must not require touching this function.
    expect(explorerTxUrl(2020, MAINNET_TX)).toBe(`https://app.roninchain.com/tx/${MAINNET_TX}`);
  });
});

describe('EXP.2 — no link is better than a link to the wrong network', () => {
  it('EXP.2a — an unknown chain id yields no URL', () => {
    // A third chain would need its own explorer; guessing one asserts a
    // settlement on a network where it never happened.
    expect(explorerTxUrl(56, SAIGON_TX)).toBeUndefined();
  });

  it('EXP.2b — a malformed hash yields no URL', () => {
    const malformed = ['', '0x', '0x1234', `${SAIGON_TX}00`, 'not-a-hash'];

    for (const hash of malformed) {
      expect(explorerTxUrl(202601, hash)).toBeUndefined();
    }
  });

  it('EXP.2c — an uppercase hex hash is still a valid hash', () => {
    const uppercase = SAIGON_TX.toUpperCase().replace('0X', '0x');

    expect(explorerTxUrl(202601, uppercase)).toBe(
      `https://saigon-explorer.roninchain.com/tx/${uppercase}`,
    );
  });
});
