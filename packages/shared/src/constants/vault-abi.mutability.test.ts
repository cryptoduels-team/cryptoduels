import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  VAULT_DUELS_FRAGMENT,
  VAULT_INTENT_READ_FRAGMENTS,
  VAULT_INTENT_WRITE_FRAGMENTS,
  VAULT_READ_FRAGMENTS,
} from './vault-abi.js';

/**
 * Mutability parity between the shared fragments and the deployed contract.
 *
 * The existing selector-parity gate cannot see this. `createDuelIntent` declared
 * `payable` here while the deployed vault has no `payable` on it, and the two
 * produce the same canonical signature — so the gate stayed green while every
 * chance duel opened from the UI reverted before it was mined. Skill games worked
 * because they attach 0n, which is why it took a real transaction to notice.
 *
 * `stateMutability` is behavioural, not cosmetic: it decides whether the client
 * may attach value, and attaching it to a non-payable function is an instant
 * revert that no type system catches once the ABI is the only source of truth.
 */

interface AbiFunction {
  readonly type?: string;
  readonly name?: string;
  readonly stateMutability?: string;
}

const here = dirname(fileURLToPath(import.meta.url));
const ARTIFACT = resolve(here, '../../../../contracts/deployments/saigon/CryptoDuelsVault.json');

function artifactFunctions(): Map<string, string> {
  const artifact = JSON.parse(readFileSync(ARTIFACT, 'utf8')) as { abi?: AbiFunction[] };
  const map = new Map<string, string>();
  for (const item of artifact.abi ?? []) {
    if (item.type === 'function' && item.name) {
      map.set(item.name, item.stateMutability ?? 'nonpayable');
    }
  }
  return map;
}

function sharedFunctions(): Map<string, string> {
  const fragments: AbiFunction[] = [
    ...VAULT_READ_FRAGMENTS,
    ...VAULT_INTENT_READ_FRAGMENTS,
    ...VAULT_INTENT_WRITE_FRAGMENTS,
    VAULT_DUELS_FRAGMENT,
  ] as unknown as AbiFunction[];
  const map = new Map<string, string>();
  for (const item of fragments) {
    if (item.type === 'function' && item.name) {
      map.set(item.name, item.stateMutability ?? 'nonpayable');
    }
  }
  return map;
}

describe('vault-abi — mutability parity with the deployed artifact', () => {
  it('declares exactly the mutability the deployed contract has', () => {
    const artifact = artifactFunctions();
    const drift: string[] = [];
    for (const [name, sharedMutability] of sharedFunctions()) {
      const deployed = artifact.get(name);
      if (deployed === undefined) continue; // not deployed: nothing to compare against
      if (deployed !== sharedMutability) {
        drift.push(`${name}: shared says ${sharedMutability}, chain says ${deployed}`);
      }
    }
    expect(drift).toEqual([]);
  });

  it('keeps joinDuel payable — the joiner pays the VRF fee', () => {
    // Pinned on its own: this is the half of the pair that MUST carry value.
    // If it ever flips, chance duels stop collecting the fee instead of
    // reverting, which is the quieter and more expensive failure.
    expect(sharedFunctions().get('joinDuel')).toBe('payable');
    expect(artifactFunctions().get('joinDuel')).toBe('payable');
  });

  it('keeps createDuelIntent non-payable — this is the regression that broke chance duels', () => {
    expect(sharedFunctions().get('createDuelIntent')).toBe('nonpayable');
    expect(artifactFunctions().get('createDuelIntent')).toBe('nonpayable');
  });
});
