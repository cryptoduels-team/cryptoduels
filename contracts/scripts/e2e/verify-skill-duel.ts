/**
 * Read-only verification of the skill duel created by pairing-intents-saigon.ts.
 *
 * The flow itself is proven by the events it emitted; this checks the state it
 * left behind, which is what actually matters for money:
 *
 *   - the duel exists and both players are the ones who signed
 *   - no randomness was requested (a skill duel resolves by attestation)
 *   - escrow equals two tiers, not one and not three
 *   - the vault holds zero native RON, so nothing of the players' gas ended up there
 *
 * RUN
 *   VAULT_ADDRESS=0x... DUEL_ID=1 node --import tsx scripts/e2e/verify-skill-duel.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Address, createPublicClient, formatUnits, http, parseUnits } from 'viem';

const RPC = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
const ZERO_HASH = `0x${'0'.repeat(64)}`;
const TIER_AMOUNT = parseUnits('5', 6);

const vaultArt = JSON.parse(
  readFileSync(join(process.cwd(), 'deployments/saigon/CryptoDuelsVault.json'), 'utf8'),
) as { abi: readonly unknown[]; address: Address };

const VAULT = (process.env.VAULT_ADDRESS ?? vaultArt.address) as Address;
const DUEL_ID = BigInt(process.env.DUEL_ID ?? '1');
const EXPECTED_PLAYER1 = process.env.EXPECTED_PLAYER1?.toLowerCase();
const EXPECTED_PLAYER2 = process.env.EXPECTED_PLAYER2?.toLowerCase();

const client = createPublicClient({ transport: http(RPC) });

async function main(): Promise<void> {
  const duel = (await client.readContract({
    address: VAULT,
    abi: vaultArt.abi as never,
    functionName: 'duels',
    args: [DUEL_ID],
  })) as readonly unknown[];

  const [player1, player2, amount, gameType, tier, status, , vrfRequestHash] = duel as [
    Address,
    Address,
    bigint,
    number,
    number,
    number,
    bigint,
    string,
  ];

  const escrow = (await client.readContract({
    address: VAULT,
    abi: vaultArt.abi as never,
    functionName: 'totalEscrow',
  })) as bigint;
  const ron = await client.getBalance({ address: VAULT });

  const checks: Array<[string, boolean, string]> = [
    ['duel exists', player1 !== '0x0000000000000000000000000000000000000000', player1],
    ['gameType is chess', Number(gameType) === 3, String(gameType)],
    ['entry is one tier', amount === TIER_AMOUNT, formatUnits(amount, 6)],
    ['no randomness requested', String(vrfRequestHash) === ZERO_HASH, String(vrfRequestHash)],
    // DuelStatus { NONE, ACTIVE, RESOLVED, CANCELLED, EXPIRED } — ACTIVE is 1.
    ['status is ACTIVE', Number(status) === 1, String(status)],
    ['escrow holds both entries', escrow === TIER_AMOUNT * 2n, formatUnits(escrow, 6)],
    ['vault holds no native RON', ron === 0n, formatUnits(ron, 18)],
  ];

  if (EXPECTED_PLAYER1 !== undefined) {
    checks.push(['player1 is the creator', player1.toLowerCase() === EXPECTED_PLAYER1, player1]);
  }
  if (EXPECTED_PLAYER2 !== undefined) {
    checks.push(['player2 is the joiner', player2.toLowerCase() === EXPECTED_PLAYER2, player2]);
  }

  console.log(`vault ${VAULT} | duel ${DUEL_ID} | tier ${tier} | gameType ${gameType}`);
  let failed = 0;
  for (const [name, ok, detail] of checks) {
    console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${name} (${detail})`);
    if (!ok) failed += 1;
  }

  if (failed > 0) throw new Error(`${failed} check(s) failed`);
  console.log('\nAll checks passed.');
}

await main();
