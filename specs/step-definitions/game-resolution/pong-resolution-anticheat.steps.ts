/**
 * Step definitions for Pong game resolution — anti-cheat tests.
 *
 * Exercises the anti-cheat validator for duplicate input detection,
 * speed clamping (teleport prevention), and input acceptance logic.
 *
 * Uses deterministic data (fixed addresses, seeds, scores) — no randomness.
 *
 * Pattern: function(this: BDDWorld) — NOT arrow functions.
 * Language: Spanish (RAE).
 *
 * Imports shared state, helpers, and the Before hook from
 * `pong-resolution-shared.steps.ts` to avoid duplicate registration.
 */

import { Given, Then, When } from '@cucumber/cucumber';

import type { BDDWorld } from '../../support/bdd-world-model.js';

import {
  ADDRESS_P1,
  ADDRESS_P2,
  makeMockSocket,
  findGameStateDirect,
  advanceTicks,
  makeInput,
  makeInputWithExtras,
  getScenario,
} from './pong-resolution-shared.steps.js';

import type { PongInput, PongReplayEntry } from '@cryptoduels/shared/src/games/pong/types.js';
import { FIELD_HEIGHT } from '@cryptoduels/shared/src/games/pong/physics.js';
import type { PongGameState } from '../../../apps/worker/src/games/pong/types.js';
import { PongGameManager, type GameEndContext, type CreateGameOptions } from '../../../apps/worker/src/games/pong/game-manager.js';
import { stepPongGame } from '../../../apps/worker/src/games/pong/step.js';
import { PongResolver } from '../../../apps/worker/src/games/pong/resolver.js';
import type { DuelCreator } from '../../../apps/worker/src/duels/creator.js';
import type { DuelStateManager } from '../../../apps/worker/src/duels/state.js';
import { createMockFn } from '../../../apps/worker/src/testing/mock-fn.js';

// ── Given steps ─────────────────────────────────────────────────────

Given(
  /^el validador de anti-cheat acepta inputs de (p1|p2)$/,
  function (this: BDDWorld, playerLabel: 'p1' | 'p2') {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');

    const ws = playerLabel === 'p1' ? s.mockWs1 : s.mockWs2;
    const addr = playerLabel === 'p1' ? ADDRESS_P1 : ADDRESS_P2;
    const slot: 1 | 2 = playerLabel === 'p1' ? 1 : 2;

    // Send one valid input to warm up anti-cheat counters and set lastProcessedSeq.
    s.manager!.handleInput(addr, makeInput(slot, 1, FIELD_HEIGHT / 2), ws as never);
  },
);

// ── When steps ──────────────────────────────────────────────────────

When(
  /^un duplicate input de p1 \(sequenceNumber=(\d+)\) ya procesado llega por tercera vez en 5s$/,
  function (this: BDDWorld, _seqNum: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    const ws = s.mockWs1;

    // Baseline: send one valid input so lastProcessedSeq=1.
    s.manager!.handleInput(ADDRESS_P1, makeInput(1, 1, FIELD_HEIGHT / 2), ws as never);

    // Send the duplicate (seq=1) 3 times.
    for (let i = 0; i < 3; i++) {
      s.manager!.handleInput(ADDRESS_P1, makeInput(1, 1, 100), ws as never);
    }
  },
);

When(
  /^p2 envia un input con paddleY=target extremadamente lejano (\d+) veces en 10s$/,
  function (this: BDDWorld, countStr: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    const count = parseInt(countStr, 10);
    const ws = s.mockWs2;

    // Baseline input first.
    s.manager!.handleInput(ADDRESS_P2, makeInput(2, 1, FIELD_HEIGHT / 2), ws as never);

    // Send teleport inputs (paddleY=0 cannot be reached in one tick from center).
    for (let i = 0; i < count; i++) {
      s.manager!.handleInput(
        ADDRESS_P2,
        makeInput(2, i + 2, 0),
        ws as never,
      );
    }
  },
);

// ── Then steps ──────────────────────────────────────────────────────

Then(
  /^el input es aceptado \(handleInput retorna true\)$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    // The When step called handleInput. Check that the queue was populated.
    if (s.state.inputQueues.p1.length === 0) {
      throw new Error('Expected handleInput to accept the input (p1 queue should be populated)');
    }
  },
);

Then(
  /^la cola de inputs de p1 contiene el input$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    if (s.state.inputQueues.p1.length === 0) {
      throw new Error('p1 input queue is empty — expected at least one entry');
    }
  },
);

Then(
  /^despues de (\d+) ticks, p1Y esta interpolado cerca de (\d+)$/,
  function (this: BDDWorld, tickCountStr: string, targetYStr: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    const ticks = parseInt(tickCountStr, 10);
    const targetY = parseInt(targetYStr, 10);

    // Step forward to apply interpolation from the input queued in the When step.
    advanceTicks(s.state, ticks, []);

    const tolerance = 20;
    const diff = Math.abs(s.state.p1Y - targetY);
    if (diff > tolerance) {
      throw new Error(
        `Expected p1Y near ${targetY} (tolerance ${tolerance}) but got ${s.state.p1Y.toFixed(2)} (diff: ${diff.toFixed(2)})`,
      );
    }
  },
);

Then(
  /^el WebSocket se cierra con codigo (\d+)$/,
  function (this: BDDWorld, expectedCodeStr: string) {
    const s = getScenario.call(this);
    const expectedCode = parseInt(expectedCodeStr, 10);

    // At least one mock WS should be closed with the anti-cheat code (4004).
    const closedWs = [s.mockWs1, s.mockWs2].filter((w) => w.closed);
    if (closedWs.length === 0) {
      throw new Error(`Expected a WebSocket to be closed with code ${expectedCode}`);
    }
    for (const ws of closedWs) {
      if (ws.closeCode !== expectedCode) {
        throw new Error(
          `Expected WebSocket close code ${expectedCode} but got ${ws.closeCode}`,
        );
      }
    }
  },
);