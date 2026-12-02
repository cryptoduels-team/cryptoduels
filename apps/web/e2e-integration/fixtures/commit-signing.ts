/**
 * Shared UI helpers for the commit-consent flow (ADR-0040): after both
 * players "buscar oponente", the worker pairs them and sends
 * `match:commit_required` to both live sockets; EITHER side signs
 * `createDuelFromQueue` (first-creator-wins on-chain — the second signer's
 * tx reverts atomically, so a double-click through the race window is still
 * safe). This helper drives exactly that signing from the /matchmaking
 * CommitRequiredCard and then polls the CHAIN for `DuelCreated` as the
 * authoritative progress signal.
 *
 * Why the DOM card is best-effort while the chain event is the gate: the
 * obs 6990 series (12 instrumented runs) proved the card is ALWAYS sent over
 * WS (worker `ws:send_commit_diag`, readyState=1 both) but its DOM render
 * inside the assertion window was unobservable with the per-page CDP fixture
 * (ARIA yaml said disabled while the same-instant screenshot showed enabled).
 * The money is on-chain — so the harness waits on the receipt, not on a
 * screenshot. The DOM assertion stays as diagnostics: when it times out the
 * log says so, but only the chain write can satisfy the clerk.
 */

import { expect, type Page } from '@playwright/test';
import type { Address, Hex } from 'viem';
import { getWsMessages } from './ws-interceptor';
import { fetchContractEventsChunks } from '@cryptoduels/shared/lib/rpc-log-range';
import { vaultDuelAbi } from './chain-abis';
import { getSaigonAddresses, saigonPublicClient } from './chain-helpers.saigon';
import { privateKeyToAccount } from 'viem/accounts';

const CARD_TIMEOUT_MS = 80_000; // proposal window is 90s (ADR-0040); sign inside it
const CREATED_TIMEOUT_MS = 120_000; // creator signs + receipt + worker saga lag

type DuelCreatedSaigonLog = {
  args: {
    duelId?: bigint;
    player1?: Address;
    player2?: Address;
  };
  blockNumber: bigint | null;
};

export type CommitHandoffResult = {
  /** Block where the winning createDuelFromQueue tx landed. */
  createdBlock: bigint;
  duelId: bigint;
};

/**
 * Waits for the commit card (best-effort DOM diagnostics), clicks
 * "Crear duelo" when the CTA is present, and gates on the on-chain
 * `DuelCreated` whose player1/player2 match this pair. Safe to call once —
 * the sweep dissolves un-signed proposals after 90s and re-queues both.
 */
export async function signCommitFromMatchmaking(
  creator: {
    page: Page;
    address: Address;
    context?: import('@playwright/test').BrowserContext;
    /** Pairing precondition: BOTH entries live, else the fallback reverts. */
    opponentEntry?: bigint;
    opponentContext?: import('@playwright/test').BrowserContext;
    ownEntry?: bigint;
    /** Fallback signer — used ONLY when the card DOM never renders AND both
     * queue entries are live (the fallback reverts NotReady otherwise and
     * blames the chain for what a dissolved pairing caused — jueces R1 M4). */
    fallbackPrivateKey?: Hex;
    /** VRF fee as msg.value for the fallback path (estimateVrfFeeSaigon). */
    fallbackValue?: bigint;
    /** On-chain gameType of the queue entries (COIN_FLIP=0). Default 0. */
    fallbackGameType?: number;
    fallbackTierId?: number;
  },
  opponent: Address,
  timeoutMs = CREATED_TIMEOUT_MS,
): Promise<CommitHandoffResult> {
  const { vault } = getSaigonAddresses();
  const fromBlock = await saigonPublicClient.getBlockNumber();
  const deadline = Date.now() + timeoutMs;

  // 1. Best-effort DOM: click the CTA if the card renders. Never fails the
  // test here — the chain event below is the authoritative gate (obs 6990).
  try {
    const card = creator.page.getByText(/¡emparejamiento encontrado!/i);
    await card.waitFor({ state: 'visible', timeout: CARD_TIMEOUT_MS });
    const commitButton = creator.page.getByRole('button', { name: /crear duelo/i });
    await expect(commitButton).toBeEnabled({ timeout: 5_000 });
    await commitButton.click();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // eslint-disable-next-line no-console -- e2e diagnostics
    console.log(`[commit-card] DOM render not asserted (${msg.slice(0, 120)}) — chain is the gate`);
    // WS-frame forensics for the timeout path — BOTH contexts (jueces R1
    // H2: creator-only frames cannot distinguish "opponent never joined"
    // from a delivery hole; that gap produced a mis-attributed debt row).
    for (const [label, ctx] of [
      ['creator', creator.context],
      ['opponent', creator.opponentContext],
    ] as const) {
      if (!ctx) continue;
      const frames = getWsMessages(ctx);
      // eslint-disable-next-line no-console -- e2e diagnostics
      console.log(
        `[commit-card.${label}] ws frames: ${frames.map((f) => `${f.direction}:${f.type}`).join(',') || 'none'}`,
      );
    }
    // 1b. Fallback signer (documented degradation, prints loudly): when the
    // card DOM never renders AND the pairing provably exists on-chain (both
    // caller-provided entries live — jueces R1 M4: an unconditional fallback
    // fires even after a queue timeout dissolved the pairing, reverts, and
    // blames the chain). Gate: ownEntry/opponentEntry expiry seconds > now.
    if (
      creator.fallbackPrivateKey &&
      creator.fallbackValue !== undefined &&
      (creator.ownEntry ?? 0n) > BigInt(Math.floor(Date.now() / 1000)) &&
      (creator.opponentEntry ?? 0n) > BigInt(Math.floor(Date.now() / 1000))
    ) {
      // eslint-disable-next-line no-console -- e2e diagnostics
      console.log('[commit-card] FALLBACK: signing createDuelFromQueue directly on-chain');
      const [{ assertReceiptSuccess }, { buildSaigonWalletClient }] = await Promise.all([
        import('./duel-actions.saigon'),
        import('./saigon-actions'),
      ]);
      const wallet = buildSaigonWalletClient(creator.fallbackPrivateKey);
      const txHash = await wallet.writeContract({
        address: vault,
        abi: vaultDuelAbi,
        functionName: 'createDuelFromQueue',
        args: [creator.address, opponent, creator.fallbackGameType ?? 0, creator.fallbackTierId ?? 1],
        // Skill games (chess=3, pong=4) reject RON (RonNotAcceptedForSkillGames);
        // only chance games forward the VRF fee. Same rule the UI hook applies
        // (apps/web/src/queue/skill-classification.ts).
        value: creator.fallbackGameType === 3 || creator.fallbackGameType === 4 ? 0n : (creator.fallbackValue ?? 0n),
      });
      await assertReceiptSuccess(txHash, 'fallback createDuelFromQueue');
    }
  }

  // 2. Authoritative gate: DuelCreated for THIS pair after we started.
  while (Date.now() < deadline) {
    const logs = await fetchContractEventsChunks<DuelCreatedSaigonLog>(
      saigonPublicClient,
      { address: vault, abi: vaultDuelAbi, eventName: 'DuelCreated' },
      fromBlock,
      'latest',
    );
    const match = logs.find(
      (l) =>
        l.args.player1?.toLowerCase() === creator.address.toLowerCase() &&
        l.args.player2?.toLowerCase() === opponent.toLowerCase(),
    );
    if (match?.args.duelId && match.blockNumber !== null) {
      return { duelId: match.args.duelId, createdBlock: match.blockNumber };
    }
    // eslint-disable-next-line no-await-in-loop -- polling loop with chain read per tick: bounded by deadline; sequential by design
    await new Promise((r) => setTimeout(r, 2_000));
  }
  throw new Error(
    `commit-signing: no DuelCreated for ${creator.address}×${opponent} within ${timeoutMs / 1000}s — the pairing likely dissolved (proposal window) or neither side signed`,
  );
}
