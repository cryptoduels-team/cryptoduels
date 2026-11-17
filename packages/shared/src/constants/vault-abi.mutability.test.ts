import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  VAULT_DUELS_FRAGMENT,
  VAULT_EXPIRE_DUEL_FRAGMENT,
  VAULT_QUEUE_READ_FRAGMENTS,
  VAULT_QUEUE_WRITE_FRAGMENTS,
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
    ...VAULT_QUEUE_READ_FRAGMENTS,
    ...VAULT_QUEUE_WRITE_FRAGMENTS,
    VAULT_DUELS_FRAGMENT,
    VAULT_EXPIRE_DUEL_FRAGMENT,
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

  it('keeps createDuelFromQueue payable — the creator pays the VRF fee', () => {
    // Pinned on its own: this is the surface that MUST carry value. If it ever
    // flips, chance duels stop collecting the fee instead of reverting, which
    // is the quieter and more expensive failure. The artifact half activates
    // with the proxy upgrade; until then the chain side is undefined and the
    // first test above skips it for the same reason.
    expect(sharedFunctions().get('createDuelFromQueue')).toBe('payable');
  });

  it('keeps enterQueue and renewEntry non-payable and leaveQueue non-pausable-by-design', () => {
    // Entry and renewal take no RON: the stake moves in USDC. leaveQueue has no
    // whenNotPaused modifier on chain — a pause must never trap a player — and
    // the ABI has nothing to say about that, so the pin here is mutability only.
    expect(sharedFunctions().get('enterQueue')).toBe('nonpayable');
    expect(sharedFunctions().get('renewEntry')).toBe('nonpayable');
    expect(sharedFunctions().get('leaveQueue')).toBe('nonpayable');
  });
});
