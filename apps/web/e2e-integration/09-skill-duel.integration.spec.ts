/**
 * RED-9 — Skill duel: forfeit → resolveSkillDuel on-chain → UI stitch (Axis D).
 *
 * Tests the win/lose paths for skill games via the forfeit mechanism:
 *   1. Two contexts select Pong (gameType=4), tier 1.
 *   2. Both connect, deposit, join queue → worker pairs them → DuelCreated on-chain.
 *   3. Worker sends pong:game_start — both see the Pong canvas.
 *   4. Player A forfeits ("Rendirse" → "¿Seguro?").
 *   5. Worker calls resolveSkillDuel on-chain (operator signs) → SkillDuelResolved event.
 *   6. `waitForSkillDuelResolved` reads the on-chain winner address.
 *   7. STITCH: forfeiting context (A) shows "Perdiste", other (B) shows "¡Ganaste!".
 *   8. Balance deltas and fund-safety invariant verified.
 *
 * Draw path via UI forfeit is NOT drivable (both players would need to agree to draw
 * simultaneously through the UI in a deterministic way); it is not tested here.
 * Draw path via an explicit draw-offer flow remains untestable until the UI
 * exposes it as a deterministic user action.
 *
 * Chess variant: follows the identical forfeit flow but selects "Ajedrez" (gameType=3).
 * Chess is also registered as a skill game by deploy-stack.ts (setSkillGameType(3, true)).
 *
 * @requires deploy-stack.ts to have called setSkillGameType(3, true) and setSkillGameType(4, true).
 *   T1 (deploy-stack infra) adds these calls.
 *
 * @design Mirrors 06-pong-duel.saigon.integration.spec.ts (forfeit → result) adapted
 *   for the local hardhat fixture (same player keys, no Saigon env guard).
 */

import { parseUnits } from 'viem';
import { depositAsPlayer, waitForSkillDuelResolved } from './fixtures/chain-actions';
import {
  assertVaultInvariant,
  getFeeReceivers,
  getVaultBalance,
  publicClient,
} from './fixtures/chain-helpers';
import { expect, test } from './fixtures/two-players';
import { connectWalletUI, PLAYER_A, PLAYER_B } from './fixtures/wallet-mock';
import type { WsMessage } from './fixtures/ws-interceptor';

const TIER_AMOUNT = parseUnits('1', 6); // tier 1 = 1 USDC
const TIER_FEE_BPS = 500; // 5%
const DEPOSIT_PER_PLAYER = parseUnits('20', 6);

// ─── Shared forfeit-and-assert helper ────────────────────────────────────────

/**
 * Drives both contexts through the UI from lobby to result after a forfeit by
 * Player A, then asserts the stitch and balances.
 *
 * @param gameLabel Human-readable label for step names ("Pong" | "Ajedrez").
 * @param gameMode  Lobby GameCard title text selector ("Pong" | "Ajedrez").
 * @param gameStartType WS message type emitted by the worker after DuelCreated.
 * @param canvasLabel aria-label of the game canvas (Pong only; null for Chess which
 *   renders a board element, not a canvas).
 *
 * Named `verify*` because that is what it does: it drives the flow AND asserts the
 * outcome (on-chain winner, fee, prize, both balances). The naming convention in
 * TESTING-GUIDELINES §T12 exists so a reader — and the hygiene gate — knows that
 * calling this helper can fail the test.
 */
async function verifySkillDuelForfeitFlow(
  playerA: { page: import('@playwright/test').Page; player: typeof PLAYER_A },
  playerB: { page: import('@playwright/test').Page; player: typeof PLAYER_B },
  gameLabel: string,
  gameMode: 'chess' | 'pong',
  gameStartType: string,
  canvasLabel: string | null,
  stepFn: typeof test.step,
) {
  await stepFn(`Both pre-fund (${gameLabel})`, async () => {
    await depositAsPlayer(playerA.player.privateKey, DEPOSIT_PER_PLAYER);
    await depositAsPlayer(playerB.player.privateKey, DEPOSIT_PER_PLAYER);
  });

  const balanceABefore = await getVaultBalance(PLAYER_A.address);
  // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
  const balanceBBefore = await getVaultBalance(PLAYER_B.address);
  const fromBlock = await publicClient.getBlockNumber();

  await stepFn(`Both connect wallet (${gameLabel})`, async () => {
    for (const { page, player } of [playerA, playerB]) {
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await page.goto('/wallet/deposit');
      await page.waitForLoadState('networkidle');
      await connectWalletUI(page, player);
    }
  });

  await stepFn(`Both select ${gameLabel} in lobby and join queue (tier 1)`, async () => {
    for (const { page } of [playerA, playerB]) {
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await page.goto('/lobby');
      // Select the game mode card (role=radio inside role=radiogroup aria-label="Modo de juego").
      const gameGrid = page.getByRole('radiogroup', { name: /modo de juego/i });
      await gameGrid
        .getByRole('radio', { name: new RegExp(gameMode === 'chess' ? 'ajedrez' : 'pong', 'i') })
        .click();
      // Select tier 1 (first radio in the tier radiogroup).
      const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
      await tierGrid.getByRole('radio').first().click();
      await page.getByRole('button', { name: /buscar oponente/i }).click();
      await page.waitForURL('**/matchmaking**');
    }
  });

  await stepFn(`Both receive ¡oponente encontrado! (${gameLabel})`, async () => {
    await Promise.all(
      [playerA.page, playerB.page].map((page) =>
        expect(page.getByText(/¡oponente encontrado!/i)).toBeVisible({ timeout: 20_000 }),
      ),
    );
  });

  await stepFn(`Both navigate to duel page (${gameLabel})`, async () => {
    await Promise.all(
      [playerA.page, playerB.page].map((page) => page.waitForURL('**/duel**', { timeout: 20_000 })),
    );
  });

  await stepFn(`Both see ${gameStartType} arrives — game canvas/board visible`, async () => {
    if (canvasLabel) {
      // Pong: canvas[aria-label="Campo de Pong"] — mirrors 06-pong-duel.saigon
      await Promise.all(
        [playerA.page, playerB.page].map((page) =>
          expect(page.locator(`canvas[aria-label="${canvasLabel}"]`)).toBeVisible({
            timeout: 30_000,
          }),
        ),
      );
    } else {
      // Chess: chessboard renders as a role=img or custom element.
      // Both players should at minimum be in the 'playing' phase — confirmed by
      // the resign button appearing (it's only rendered during active play).
      await Promise.all(
        [playerA.page, playerB.page].map((page) =>
          expect(page.getByRole('button', { name: /rendirse/i })).toBeVisible({ timeout: 30_000 }),
        ),
      );
    }
  });

  // Extract duelId from match:found BEFORE the forfeit so we can query the
  // on-chain SkillDuelResolved event. The WS envelope is:
  //   { type, correlationId, payload: { duelId, opponent, gameType, entryAmount } }
  // So duelId lives at msg.payload.payload.duelId, NOT msg.payload.duelId.
  const matchFoundMsg = await playerA.page.waitForFunction(
    () => {
      const msgs = window.__wsMessages ?? [];
      return msgs.find((m) => m.direction === 'received' && m.type === 'match:found');
    },
    undefined,
    { timeout: 15_000 },
  );
  const matchFoundRaw = (await matchFoundMsg.jsonValue()) as WsMessage;
  const duelIdFromMatch = (matchFoundRaw.payload as { payload?: { duelId?: string } }).payload
    ?.duelId;
  expect(duelIdFromMatch).toBeDefined();
  const duelId = BigInt(duelIdFromMatch!);

  await stepFn(`Player A forfeits — Rendirse → confirm (${gameLabel})`, async () => {
    const forfeitBtn = playerA.page.getByRole('button', { name: /rendirse/i });
    await expect(forfeitBtn).toBeVisible({ timeout: 10_000 });
    await forfeitBtn.click();

    // Pong uses text "¿Seguro?" on same button after arm; Chess uses "Confirmar"
    // as a separate state. Match both:
    const confirmBtn = playerA.page.getByRole('button', { name: /confirmar|¿seguro\?/i });
    await expect(confirmBtn).toBeVisible({ timeout: 5_000 });
    await confirmBtn.click();
  });

  // Extract duelId from WS messages BEFORE waiting for result — the
  // duel:resolved payload arrives as part of the result flow.
  await stepFn(`Both see result heading — one winner, one loser (${gameLabel})`, async () => {
    // Wait for both to show a result heading before reading ground truth.
    await Promise.all(
      [playerA.page, playerB.page].map((page) =>
        expect(page.getByText(/¡ganaste!|perdiste/i).first()).toBeVisible({ timeout: 30_000 }),
      ),
    );
  });

  await stepFn(
    `SkillDuelResolved on-chain — read ground truth winner, then stitch-assert UI (${gameLabel})`,
    async () => {
      const resolved = await waitForSkillDuelResolved(duelId, fromBlock, 30_000);
      expect(resolved.draw).toBe(false);
      if (resolved.draw) return; // narrow type — already failed above

      // === DIAGNOSTIC: capture ground truth from all layers for FLOW analysis ===
      // Read the game_over WS payload winner from BOTH contexts, the UI heading
      // each shows, and the on-chain winner. This localizes any UI/on-chain
      // disagreement to a specific layer.
      const gameOverType = gameMode === 'chess' ? 'chess:game_over' : 'pong:game_over';
      const diag = await Promise.all(
        [
          { label: 'A', addr: PLAYER_A.address, ctx: playerA },
          { label: 'B', addr: PLAYER_B.address, ctx: playerB },
        ].map(async (p) => {
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          const msgs = (await p.ctx.page.evaluate(() => window.__wsMessages)) as
            | WsMessage[]
            | undefined;
          const goMsg = (msgs ?? []).find(
            (m) => m.direction === 'received' && m.type === gameOverType,
          );
          const goWinner = (goMsg?.payload as { payload?: { winner?: unknown } } | undefined)
            ?.payload?.winner;
          const headingTxt = await p.ctx.page
            .getByRole('heading', { level: 1 })
            .textContent()
            .catch(() => null);
          return { label: p.label, addr: p.addr, goWinner, headingTxt };
        }),
      );
      console.log(
        JSON.stringify({
          diagnostic: `${gameLabel}_stitch_ground_truth`,
          onChainWinner: resolved.winner,
          onChainWinnerIsPlayerB: resolved.winner.toLowerCase() === PLAYER_B.address.toLowerCase(),
          contexts: diag,
        }),
      );

      // === ON-CHAIN GROUND TRUTH FIRST (these all HOLD) ===
      // Forfeit by A means B wins on-chain. Money path is correct for chess too;
      // assert it BEFORE the UI heading so a UI-only stitch bug is pinpointed.
      expect(resolved.winner.toLowerCase()).toBe(PLAYER_B.address.toLowerCase());

      // Prize math: pot=2*TIER, fee=5%, prize=pot-fee.
      const pot = TIER_AMOUNT * 2n;
      const expectedFee = (pot * BigInt(TIER_FEE_BPS)) / 10_000n;
      const expectedPrize = pot - expectedFee;
      expect(resolved.fee).toBe(expectedFee);
      expect(resolved.prize).toBe(expectedPrize);

      // Balance deltas: B wins (+prize-entry), A loses (-entry).
      const balanceAAfter = await getVaultBalance(PLAYER_A.address);
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
      const balanceBAfter = await getVaultBalance(PLAYER_B.address);

      expect(balanceAAfter - balanceABefore).toBe(-TIER_AMOUNT);
      expect(balanceBAfter - balanceBBefore).toBe(TIER_AMOUNT - expectedFee);

      // === STITCH ASSERTION (this is where the chess UI bug surfaces) ===
      // Map on-chain winner to the corresponding context. B is the on-chain
      // winner (A resigned), so B's page MUST show "¡Ganaste!".
      //
      // KNOWN FLOW FINDING (chess only): chess renders "Perdiste" to BOTH players
      // because the chess:game_over winner address is lowercased by the worker
      // (skill-handlers.ts) but compared with === against the wagmi-checksummed
      // playerAddress in useChessWebSocket.ts + build-skill-duel-result.ts. The
      // case mismatch makes the on-chain winner's own page compute outcome='lose'.
      // Pong is immune (its game_over uses a 'p1'/'p2' side marker, not an address).
      // The on-chain settlement above is CORRECT — only the UI lies. Do NOT weaken
      // these assertions: this RED test is the evidence of the production bug.
      const winnerIsA = resolved.winner.toLowerCase() === PLAYER_A.address.toLowerCase();
      const [winnerCtx, loserCtx] = winnerIsA ? [playerA, playerB] : [playerB, playerA];
      await expect(
        winnerCtx.page.getByRole('heading', { level: 1, name: /¡ganaste!/i }),
      ).toBeVisible({ timeout: 5_000 });
      await expect(loserCtx.page.getByRole('heading', { level: 1, name: /perdiste/i })).toBeVisible(
        { timeout: 5_000 },
      );
    },
  );

  await stepFn(`Fund-safety invariant holds after ${gameLabel} skill duel`, async () => {
    const feeReceivers = getFeeReceivers();
    expect(feeReceivers).toHaveLength(3);
    await assertVaultInvariant([PLAYER_A.address, PLAYER_B.address], feeReceivers);
  });

  // WS protocol order check.
  await stepFn(
    `WS protocol order: queue:join → match:found → ${gameStartType} → duel:resolved`,
    async () => {
      const allMsgsA = (await playerA.page.evaluate(() => window.__wsMessages)) as
        | WsMessage[]
        | undefined;
      expect(allMsgsA).toBeDefined();

      const joined = allMsgsA!.filter((m) => m.direction === 'sent' && m.type === 'queue:join');
      const matched = allMsgsA!.filter(
        (m) => m.direction === 'received' && m.type === 'match:found',
      );
      const gameStarted = allMsgsA!.filter(
        (m) => m.direction === 'received' && m.type === gameStartType,
      );
      const resolvedMsgs = allMsgsA!.filter(
        (m) => m.direction === 'received' && m.type === 'duel:resolved',
      );

      expect(joined).toHaveLength(1);
      expect(matched).toHaveLength(1);
      expect(gameStarted).toHaveLength(1);
      expect(resolvedMsgs).toHaveLength(1);

      expect(matched[0].timestamp).toBeGreaterThan(joined[0].timestamp);
      expect(gameStarted[0].timestamp).toBeGreaterThan(matched[0].timestamp);
      expect(resolvedMsgs[0].timestamp).toBeGreaterThan(gameStarted[0].timestamp);
    },
  );
}

// ─── Pong skill duel spec ─────────────────────────────────────────────────────

test.describe('F2-P0 RED-9 · skill duel stitch — Pong forfeit → on-chain winner', () => {
  test.setTimeout(120_000);

  test('Pong: A forfeits → resolveSkillDuel → A=Perdiste, B=¡Ganaste!, balances + invariant', async ({
    playerA,
    playerB,
  }) => {
    test.slow();
    await verifySkillDuelForfeitFlow(
      playerA,
      playerB,
      'Pong',
      'pong',
      'pong:game_start',
      'Campo de Pong',
      test.step,
    );
  });
});

// ─── Chess skill duel spec ────────────────────────────────────────────────────

test.describe('F2-P0 RED-9b · skill duel stitch — Chess forfeit → on-chain winner', () => {
  test.setTimeout(120_000);

  test('Chess: A forfeits → resolveSkillDuel → A=Perdiste, B=¡Ganaste!, balances + invariant', async ({
    playerA,
    playerB,
  }) => {
    test.slow();
    await verifySkillDuelForfeitFlow(
      playerA,
      playerB,
      'Ajedrez',
      'chess',
      'chess:game_start',
      null, // Chess renders a board, not a canvas
      test.step,
    );
  });
});
