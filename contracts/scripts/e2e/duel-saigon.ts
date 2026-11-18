/**
 * Deterministic end-to-end duel on Ronin Saigon.
 *
 * WHY THIS EXISTS
 * ---------------
 * The real Ronin VRF coordinator (`0xa60c…d312` on Saigon) delivered no callback
 * for a live duel within 20 minutes (evidence in `docs/product/SAIGON-E2E.md`),
 * so the money path cannot be proven through it on demand. This harness proves
 * the SAME contract code and the SAME storage with a coordinator that answers
 * immediately: it deploys `MockVRFCoordinator` (a test contract, never shipped)
 * and a fresh vault pointed at it, then drives a full duel and asserts every
 * observable effect.
 *
 * What it proves on a real chain: deposit, intent + join escrow, VRF request,
 * resolution, fee split, winner credit, and the invariant
 * `sum(balances) + fees == USDC.balanceOf(vault)`, with the vault holding ZERO
 * native RON at every checkpoint.
 *
 * What it does NOT prove: that the Ronin oracle fulfils requests (external
 * dependency, tracked as an operational risk) or skill-duel settlement
 * (`test/skill-settlement-attestation.test.ts`).
 *
 * RUN
 * ---
 *   cd contracts
 *   set -a && . ./.env && set +a
 *   set -a && . ../.env.integration.saigon.secrets && set +a
 *   PLAYER_A_PRIVATE_KEY=$PRIVATE_KEY_PLAYER_A \
 *   PLAYER_B_PRIVATE_KEY=$PRIVATE_KEY_PLAYER_B \
 *   node --import tsx scripts/e2e/duel-saigon.ts
 *
 * Keys are read from the environment and never printed.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeAbiParameters,
  encodeFunctionData,
  type Hex,
  http,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { TIERS } from '../../../packages/shared/src/constants/tiers.js';
import {
  assertDeployableBytecode,
  assertDeployableEnvironment,
} from '../../rocketh/deploy-guard.js';

const ROOT = join(import.meta.dirname, '..', '..');
const readArtifact = (path: string) =>
  JSON.parse(readFileSync(join(ROOT, 'artifacts', path), 'utf8'));
const VAULT_ART = readArtifact('contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json');
const MOCK_ART = readArtifact('contracts/test/MockVRFCoordinator.sol/MockVRFCoordinator.json');
const RESOLVER_ART = readArtifact('contracts/GameResolver.sol/GameResolver.json');
const PROXY_ART = JSON.parse(
  readFileSync(join(ROOT, '..', 'node_modules/@rocketh/proxy/artifacts/ERC1967Proxy.json'), 'utf8'),
);

const USDC_ABI = [
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
  },
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'owner', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;

// Tier under test: DUEL_TIER=0 is Nano (default); set 1..5 to prove another tier.
const TIER_CONFIG = TIERS[Number(process.env.DUEL_TIER ?? 0)];
const TIER = BigInt(TIER_CONFIG.id);
const AMOUNT = TIER_CONFIG.entryAmount;
const FEE_BPS = TIER_CONFIG.feeBps;
const POT = AMOUNT * 2n;
const EXPECTED_FEE = (POT * BigInt(FEE_BPS)) / 10_000n; // 0.80 USDC
const EXPECTED_PRIZE = POT - EXPECTED_FEE; // 9.20 USDC
const DEPOSIT = AMOUNT + 1_000_000n; // entry + 1 USDC buffer
const SEED = 0x1234_5678_9abc_def0_1234_5678_9abc_def0n;

/**
 * `--expiry` adds the second half of the safety net: a duel whose callback never
 * arrives must become refundable at the 10-minute deadline. It is opt-in because
 * it waits ~300 blocks of real Saigon time.
 */
const WITH_EXPIRY = process.argv.includes('--expiry');
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`missing env var ${name} (see the RUN block in this file)`);
  return value;
}

const RPC = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
const FEES = { maxFeePerGas: 150_000_000_000n, maxPriorityFeePerGas: 40_000_000_000n };
const pub = createPublicClient({ transport: http(RPC) });

/**
 * viem's client generics depend on the account it was built with, which makes a
 * variable holding three different clients unusable in one helper signature.
 * This narrow structural type is what the script actually calls.
 */
interface ScriptWallet {
  readonly account: { readonly address: Address };
  sendTransaction(args: {
    data?: Hex;
    to?: Address;
    value?: bigint;
    gas?: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
  }): Promise<Hex>;
  writeContract(args: {
    address: Address;
    abi: readonly unknown[];
    functionName: string;
    args?: readonly unknown[];
    value?: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
  }): Promise<Hex>;
}

function walletFor(envName: string): ScriptWallet {
  return createWalletClient({
    account: privateKeyToAccount(requireEnv(envName) as Hex),
    transport: http(RPC),
  }) as unknown as ScriptWallet;
}

async function readBig(
  address: Address,
  abi: readonly unknown[],
  functionName: string,
  args: readonly unknown[] = [],
): Promise<bigint> {
  const result = await pub.readContract({
    address,
    abi: abi as never,
    functionName: functionName as never,
    args: args as never,
  });
  return BigInt(result as bigint);
}

let failures = 0;
function check(
  label: string,
  actual: bigint | string | number,
  expected: bigint | string | number,
): void {
  const ok = actual === expected;
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}: ${actual}${ok ? '' : ` (expected ${expected})`}`);
}

const deployer = walletFor('DEPLOYER_PRIVATE_KEY');
const playerA = walletFor('PLAYER_A_PRIVATE_KEY');
const playerB = walletFor('PLAYER_B_PRIVATE_KEY');

async function deployContract(label: string, bytecode: Hex, gas: bigint): Promise<Address> {
  const hash = await deployer.sendTransaction({ data: bytecode, gas, ...FEES });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  const address = receipt.contractAddress;
  if (!address) throw new Error(`${label}: no address in receipt ${hash}`);
  const code = (await pub.getCode({ address })) ?? '0x';
  console.log(
    `\n${label}\n  tx     ${hash}\n  status ${receipt.status} | gas ${receipt.gasUsed} | code ${(code.length - 2) / 2} bytes`,
  );
  if (receipt.status !== 'success' || code === '0x')
    throw new Error(`${label}: no code at ${address}`);
  return address;
}

async function write(
  wallet: ScriptWallet,
  address: Address,
  abi: readonly unknown[],
  functionName: string,
  args: readonly unknown[],
  value?: bigint,
) {
  const hash = await wallet.writeContract({ address, abi, functionName, args, value, ...FEES });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${functionName} reverted (${hash})`);
  return receipt;
}

function findEvent(
  logs: readonly { data: Hex; topics: readonly Hex[] }[],
  abi: readonly unknown[],
  eventName: string,
): Record<string, bigint | string> | null {
  for (const log of logs) {
    try {
      const decoded = decodeEventLog({
        abi: abi as never,
        data: log.data,
        topics: log.topics as never,
      });
      if (decoded.eventName === eventName) {
        return decoded.args as unknown as Record<string, bigint | string>;
      }
    } catch {
      // not this ABI
    }
  }
  return null;
}

async function main(): Promise<void> {
  assertDeployableEnvironment({ network: { chain: { id: await pub.getChainId() } } });
  assertDeployableBytecode(VAULT_ART.deployedBytecode, 'CryptoDuelsVault');

  const usdc = requireEnv('USDC_ADDRESS') as Address;
  console.log(`deployer ${deployer.account.address}`);
  console.log(`player A ${playerA.account.address}`);
  console.log(`player B ${playerB.account.address}`);

  const coordinator = await deployContract(
    'MockVRFCoordinator (test contract — never shipped)',
    MOCK_ART.bytecode as Hex,
    1_000_000n,
  );
  const resolver = await deployContract('GameResolver', RESOLVER_ART.bytecode as Hex, 1_000_000n);

  const implementation = await deployContract(
    'CryptoDuelsVault implementation',
    `${VAULT_ART.bytecode}${encodeAbiParameters([{ type: 'address' }], [coordinator]).slice(2)}` as Hex,
    9_000_000n,
  );

  const initData = encodeFunctionData({
    abi: VAULT_ART.abi,
    functionName: 'initialize',
    args: [
      deployer.account.address,
      requireEnv('OPERATOR_ADDRESS') as Address,
      requireEnv('FEE_RON_ADDRESS') as Address,
      requireEnv('FEE_TREASURY_ADDRESS') as Address,
      requireEnv('FEE_OPS_ADDRESS') as Address,
      resolver,
      usdc,
    ],
  });
  const proxyCode = `${PROXY_ART.bytecode}${encodeAbiParameters(
    [{ type: 'address' }, { type: 'bytes' }],
    [implementation, initData],
  ).slice(2)}` as Hex;
  const vault = await deployContract('CryptoDuelsVault proxy (initialized)', proxyCode, 3_000_000n);

  for (const t of TIERS) {
    await write(deployer, vault, VAULT_ART.abi, 'setTier', [
      BigInt(t.id),
      t.entryAmount,
      t.feeBps,
      true,
    ]);
  }
  const ronAtStart = await pub.getBalance({ address: vault });

  // The fee a duel creator forwards is a vault setting, not a constant: the
  // script hardcoded 1 RON and then failed on a wallet holding less, after gas
  // had already been spent. Read it, and top both players up so a rerun on a
  // drained wallet proves the contract instead of the wallet's balance.
  const vrfFee = await readBig(vault, VAULT_ART.abi, 'vrfFeeFallback');
  console.log(`\nvrfFeeFallback on this vault: ${vrfFee} wei`);
  for (const player of [playerA, playerB]) {
    const need = vrfFee * 4n;
    const have = await pub.getBalance({ address: player.account.address });
    if (have < need) {
      const hash = await deployer.sendTransaction({
        to: player.account.address,
        value: need - have,
        ...FEES,
      });
      await pub.waitForTransactionReceipt({ hash });
      console.log(`  funded ${player.account.address} with ${need - have} wei (${hash})`);
    }
  }

  for (const [label, player] of [
    ['A', playerA],
    ['B', playerB],
  ] as const) {
    await write(player, usdc, USDC_ABI, 'approve', [vault, DEPOSIT]);
    await write(player, vault, VAULT_ART.abi, 'deposit', [DEPOSIT]);
    check(
      `player ${label} internal balance after deposit`,
      await readBig(vault, VAULT_ART.abi, 'balances', [player.account.address]),
      DEPOSIT,
    );
  }

  // ADR-0036: each player locks their stake in the queue, then one of them
  // builds the duel. Nobody needs the operator for either step.
  for (const player of [playerA, playerB]) {
    await write(player, vault, VAULT_ART.abi, 'enterQueue', [0, TIER]);
  }

  const createReceipt = await write(
    playerA,
    vault,
    VAULT_ART.abi,
    'createDuelFromQueue',
    [playerA.account.address, playerB.account.address, 0, TIER],
    vrfFee,
  );
  const duelCreated = findEvent(createReceipt.logs, VAULT_ART.abi, 'DuelCreated');
  const randomness = findEvent(createReceipt.logs, MOCK_ART.abi, 'RandomnessRequested');
  if (!duelCreated || !randomness)
    throw new Error('DuelCreated / RandomnessRequested events missing');
  const duelId = duelCreated.duelId;
  console.log(`duel ${duelId} created (tx ${createReceipt.transactionHash})`);

  check('escrow holds both entries', await readBig(vault, VAULT_ART.abi, 'totalEscrow'), POT);

  const winnerIndex = await readBig(resolver, RESOLVER_ART.abi, 'resolve', [0, SEED]);
  const expectedWinner = winnerIndex === 1n ? playerA.account.address : playerB.account.address;
  const loser = winnerIndex === 1n ? playerB.account.address : playerA.account.address;

  const fulfillReceipt = await write(deployer, coordinator, MOCK_ART.abi, 'fulfillRandomSeed', [
    vault,
    randomness.reqHash,
    SEED,
  ]);
  console.log(`\nseed ${SEED} delivered by the mock coordinator`);

  const resolved = findEvent(fulfillReceipt.logs, VAULT_ART.abi, 'DuelResolved');
  if (!resolved) throw new Error('DuelResolved event missing from the fulfilment receipt');
  check('duel winner (DuelResolved event)', resolved.winner, expectedWinner);
  check('prize (DuelResolved event)', resolved.prize, EXPECTED_PRIZE);
  check('fee (DuelResolved event)', resolved.fee, EXPECTED_FEE);

  const duelStatus = await pub.readContract({
    address: vault,
    abi: VAULT_ART.abi,
    functionName: 'duels',
    args: [duelId],
  });
  check('duel status (2 = RESOLVED)', BigInt((duelStatus as readonly unknown[])[5] as bigint), 2n);

  const winnerBalance = await readBig(vault, VAULT_ART.abi, 'balances', [expectedWinner]);
  const loserBalance = await readBig(vault, VAULT_ART.abi, 'balances', [loser]);
  check(
    'winner credit (deposit - entry + prize)',
    winnerBalance,
    DEPOSIT - AMOUNT + EXPECTED_PRIZE,
  );
  check('loser credit (deposit - entry)', loserBalance, DEPOSIT - AMOUNT);

  const feeReceivers = [
    requireEnv('FEE_RON_ADDRESS') as Address,
    requireEnv('FEE_TREASURY_ADDRESS') as Address,
    requireEnv('FEE_OPS_ADDRESS') as Address,
  ];
  // On Saigon all three receivers currently point at the deployer, so the same
  // mapping slot must be read ONCE. Summing one address three times is how this
  // check first reported 3x the real fee (a checking bug, not a vault bug).
  const uniqueReceivers = [
    ...new Set(feeReceivers.map((address) => address.toLowerCase())),
  ] as Address[];
  const feeBalances = await Promise.all(
    uniqueReceivers.map((receiver) => readBig(vault, VAULT_ART.abi, 'accumulatedFees', [receiver])),
  );
  const feesTotal = feeBalances.reduce((sum, value) => sum + value, 0n);
  check('accumulated fees (whole fee, once per receiver)', feesTotal, EXPECTED_FEE);
  if (uniqueReceivers.length === 3) {
    const byAddress = new Map(
      uniqueReceivers.map((address, index) => [address, feeBalances[index]]),
    );
    const share = (bps: bigint) => (EXPECTED_FEE * bps) / 100n;
    check(
      'fee split: feeRON (20 %)',
      byAddress.get(feeReceivers[0].toLowerCase() as Address) ?? 0n,
      share(20n),
    );
    check(
      'fee split: treasury (20 %)',
      byAddress.get(feeReceivers[1].toLowerCase() as Address) ?? 0n,
      share(20n),
    );
    check(
      'fee split: ops (60 %)',
      byAddress.get(feeReceivers[2].toLowerCase() as Address) ?? 0n,
      share(60n),
    );
  } else {
    console.log(
      `INFO  the 3 fee receivers are ${uniqueReceivers.length} distinct address(es) here — split not asserted`,
    );
  }
  check('escrow released', await readBig(vault, VAULT_ART.abi, 'totalEscrow'), 0n);

  const usdcHeld = await readBig(usdc, USDC_ABI, 'balanceOf', [vault]);
  check(
    'invariant: sum(balances) + fees == USDC.balanceOf(vault)',
    winnerBalance + loserBalance + feesTotal,
    usdcHeld,
  );
  check('vault native RON before the duel', ronAtStart, 0n);
  check('vault native RON after settlement', await pub.getBalance({ address: vault }), 0n);

  if (WITH_EXPIRY) {
    // ── Phase 2: a duel whose callback never arrives must refund at 10 min ──
    // Phase 1 spent one entry each, so top both balances back up first; the
    // refund baseline is read after these deposits.
    for (const player of [playerA, playerB]) {
      await write(player, usdc, USDC_ABI, 'approve', [vault, DEPOSIT]);
      await write(player, vault, VAULT_ART.abi, 'deposit', [DEPOSIT]);
    }
    const aBefore = await readBig(vault, VAULT_ART.abi, 'balances', [playerA.account.address]);
    const bBefore = await readBig(vault, VAULT_ART.abi, 'balances', [playerB.account.address]);

    for (const player of [playerA, playerB]) {
      await write(player, vault, VAULT_ART.abi, 'enterQueue', [0, TIER]);
    }
    const stuckJoin = await write(
      playerA,
      vault,
      VAULT_ART.abi,
      'createDuelFromQueue',
      [playerA.account.address, playerB.account.address, 0, TIER],
      vrfFee,
    );
    const stuckDuel = findEvent(stuckJoin.logs, VAULT_ART.abi, 'DuelCreated');
    if (!stuckDuel) throw new Error('DuelCreated missing on the stuck duel');

    const window = await readBig(vault, VAULT_ART.abi, 'duelExpirationBlocks');
    const stuckState = await pub.readContract({
      address: vault,
      abi: VAULT_ART.abi,
      functionName: 'duels',
      args: [stuckDuel.duelId],
    });
    const createdBlock = (stuckState as readonly unknown[])[6] as bigint;
    const deadline = createdBlock + window;
    console.log(
      `\nstuck duel ${stuckDuel.duelId} created at block ${createdBlock}; window ${window} blocks → deadline ${deadline}`,
    );
    while ((await pub.getBlockNumber()) < deadline - 1n) await sleep(6_000);
    console.log(`deadline reached (block ${await pub.getBlockNumber()}) — expiring as an outsider`);

    await write(deployer, vault, VAULT_ART.abi, 'expireDuel', [stuckDuel.duelId]);
    const expired = await pub.readContract({
      address: vault,
      abi: VAULT_ART.abi,
      functionName: 'duels',
      args: [stuckDuel.duelId],
    });
    check(
      'stuck duel status (4 = EXPIRED)',
      BigInt((expired as readonly unknown[])[5] as bigint),
      4n,
    );
    // Expiry is NOT a full refund, and that is the implemented rule: `expireDuel`
    // charges the matched fee (so a refund never becomes a free option on the
    // matchmaker) and pays `expirationBounty` to whoever expires the duel. The
    // old assertion here expected "refunded in full" and failed against correct
    // code — it was written for a rule the contract does not have. This asserts
    // the arithmetic instead, and that nothing leaks.
    const bounty = await readBig(vault, VAULT_ART.abi, 'expirationBounty');
    const expiredDuel = expired as readonly unknown[];
    const stuckAmount = BigInt(expiredDuel[2] as bigint);
    const matchedBps = BigInt(expiredDuel[10] as bigint);
    const stuckPot = stuckAmount * 2n;
    const stuckFee = (stuckPot * matchedBps) / 10_000n;
    const cappedBounty = bounty > (stuckPot - stuckFee) / 2n ? (stuckPot - stuckFee) / 2n : bounty;
    const refundEach = (stuckPot - stuckFee - cappedBounty) / 2n;
    console.log(
      `\nexpiry accounting: pot ${stuckPot} - fee ${stuckFee} - bounty ${cappedBounty} → ${refundEach} each`,
    );
    check(
      'player A refunded what the fee and bounty leave',
      await readBig(vault, VAULT_ART.abi, 'balances', [playerA.account.address]),
      aBefore - stuckAmount + refundEach,
    );
    check(
      'player B refunded what the fee and bounty leave',
      await readBig(vault, VAULT_ART.abi, 'balances', [playerB.account.address]),
      bBefore - stuckAmount + refundEach,
    );
    check('escrow released after expiry', await readBig(vault, VAULT_ART.abi, 'totalEscrow'), 0n);
    check('vault native RON after expiry', await pub.getBalance({ address: vault }), 0n);
  }

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
  console.log(`vault ${vault} | coordinator ${coordinator} | resolver ${resolver}`);
  if (failures > 0) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  console.error(`\nFAILED: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
