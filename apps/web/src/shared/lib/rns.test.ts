/**
 * RNS resolver address table — pinned against the REAL deployed resolvers.
 *
 * The previous value (0xa4cb3a48...) has NO code on Ronin mainnet or Saigon
 * (eth_getCode → 0x), which silently drove `useBatchRnsNames` and
 * `RnsAddressInput` into the truncated-address fallback. The real resolvers
 * (identical 4378-byte contract on both chains) were verified on-chain at
 * latest block on 2026-11-19 and match the official deployments at
 * https://docs.skymavis.com/ronin/rns/reference/deployments.
 */

import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';
import { describe, expect, it } from 'vitest';
import { RNS_RESOLVER_ADDRESSES } from './rns';

describe('RNS_RESOLVER_ADDRESSES — real deployed resolvers', () => {
  it('RNS-Mainnet: chain 2020 resolves to the Ronin mainnet public resolver', () => {
    expect(RNS_RESOLVER_ADDRESSES[2020]).toBe('0xadb077d236d9e81fb24b96ae9cb8089ab9942d48');
  });

  it('RNS-Saigon: chain 202601 resolves to the Saigon public resolver', () => {
    expect(RNS_RESOLVER_ADDRESSES[202601]).toBe('0x803c459dcb8771e5354d1fc567ecc6885a9fd5e6');
  });

  it('RNS-SSOT: the table consumes the shared canonical addresses (single source)', () => {
    expect(RNS_RESOLVER_ADDRESSES[2020]).toBe(ADDRESSES.mainnet.rnsResolver);
    expect(RNS_RESOLVER_ADDRESSES[202601]).toBe(ADDRESSES.saigon.rnsResolver);
  });

  it('RNS-Distinct: mainnet and Saigon resolvers differ (mainnet↔Saigon typo guard)', () => {
    expect(RNS_RESOLVER_ADDRESSES[2020]).not.toBe(RNS_RESOLVER_ADDRESSES[202601]);
  });

  it('RNS-Miss: a non-Ronin chainId has no entry (a miss is representable, not an Address)', () => {
    expect(RNS_RESOLVER_ADDRESSES[1]).toBeUndefined();
    expect(RNS_RESOLVER_ADDRESSES[8453]).toBeUndefined();
  });
});
