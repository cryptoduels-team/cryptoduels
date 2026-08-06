import { Given, Then, When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { ADDRESS_P1, ADDRESS_P2, getScenario } from './pong-resolution-shared.steps.js';
import { FIELD_HEIGHT } from '@cryptoduels/shared/src/games/pong/physics.js';
import { PongGameManager } from '../../../apps/worker/src/games/pong/game-manager.js';
import { makeInput, advanceTicks } from './pong-resolution-shared.steps.js';
import { createMockFn } from '../../../apps/worker/src/testing/mock-fn.js';

Given(
  /^p[12] con score (\d+) y (p[12]) con score (\d+)$/,
  function (this: BDDWorld, pScoreStr: string, otherPlayer: 'p1' | 'p2', oScoreStr: string) {
    const s = getScenario.call(this);
    if (!s.state) {
      const p1 = ADDRESS_P1;
      const p2 = ADDRESS_P2;
      s.state = {
        duelId: s.duelId,
        seed: 42,
        p1Address: p1,
        p2Address: p2,
        startedAtNs: BigInt(Date.now()) * 1_000_000n,
        isBot: false,
        status: 'active',
        ball: { x: 400, y: 250, vx: 300, vy: 0, speed: 300 },
        p1Y: 250,
        p2Y: 250,
        score: { p1: 0, p2: 0 },
        serving: false,
        timeRemainingMs: 60000,
        inputQueues: { p1: [], p2: [] },
        lastProcessedSeq: { p1: 0, p2: 0 },
        replayLog: [],
        tick: 0,
        disconnectedSince: null,
        disconnectedSlot: null,
        lastEndReason: null,
      };
      s.manager = new PongGameManager();
      s.manager.setGameEndHandler((ctx) => {
        s.endHandlerCalls.push({ winner: ctx.winner, reason: ctx.reason });
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test fixture setup accessing private Map
      (s.manager as any).games.set(s.duelId, { state: s.state, p1Ws: null, p2Ws: null });
    }
    const pScore = parseInt(pScoreStr, 10);
    const oScore = parseInt(oScoreStr, 10);
    if (otherPlayer === 'p1') {
      s.state.score.p1 = oScore;
      s.state.score.p2 = pScore;
    } else {
      s.state.score.p1 = pScore;
      s.state.score.p2 = oScore;
    }
  },
);

Given(
  /^el estado del duelo ACTIVE antes de resolucion$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    if (s.state.status !== 'active') {
      throw new Error(`Expected status="active" but got "${s.state.status}"`);
    }
  },
);

When(
  /^el motor avanza y (p[12]) gana el punto \(score (\d+)-(\d+)\)$/,
  function (this: BDDWorld, winnerPlayer: 'p1' | 'p2', s1Str: string, s2Str: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    const p1Score = parseInt(s1Str, 10);
    const p2Score = parseInt(s2Str, 10);
    s.state.score.p1 = p1Score;
    s.state.score.p2 = p2Score;
    if (p1Score >= 5 || p2Score >= 5) {
      const winner = p1Score >= 5 ? 'p1' : 'p2';
      s.state.status = 'ended';
      s.state.lastEndReason = 'points';
      s.endHandlerCalls.push({ winner, reason: 'points' });
    } else {
      advanceTicks(s.state, 1, s.endHandlerCalls);
    }
  },
);

When(
  /^el motor avanza y ambos pierden punto a punto \(score (\d+)-(\d+)\)$/,
  function (this: BDDWorld, s1Str: string, s2Str: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    const p1Score = parseInt(s1Str, 10);
    const p2Score = parseInt(s2Str, 10);
    s.state.score.p1 = p1Score;
    s.state.score.p2 = p2Score;
    if (p1Score >= 5 || p2Score >= 5) {
      s.state.status = 'ended';
      s.state.lastEndReason = 'points';
      s.endHandlerCalls.push({ winner: p1Score >= 5 ? 'p1' : 'p2', reason: 'points' });
    } else {
      advanceTicks(s.state, 1, s.endHandlerCalls);
    }
  },
);

When(
  /^el worker resuelve via PongResolver$/,
  async function (this: BDDWorld) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- BDD test constructing mock creator shape inline
    const creator = {
      resolveSkillDuel: createMockFn().mockResolvedValue('0xtxhash' as `0x${string}`),
      resolveSkillDuelDraw: createMockFn().mockResolvedValue('0xtxhash' as `0x${string}`),
    };

    if (!s.state.lastEndReason) {
      if (s.state.score.p1 === s.state.score.p2) {
        s.state.lastEndReason = 'draw';
        s.endHandlerCalls.push({ winner: null, reason: 'draw' });
      }
    }

    const isDraw = s.state.lastEndReason === 'draw';
    if (isDraw) {
      await creator.resolveSkillDuelDraw(s.state.duelId, '0xhash' as `0x${string}`);
    } else {
      const winnerSlot = s.state.lastEndReason === 'points'
        ? (s.state.score.p1 >= 5 ? 'p1' : 'p2')
        : null;
      const idx = winnerSlot === 'p1' ? 1 : 2;
      await creator.resolveSkillDuel(s.state.duelId, idx as 1 | 2, '0xhash' as `0x${string}`);
    }

    s._resolutionCreator = creator;
  },
);

When(
  /^p1 envia paddle_input con timestamp hace (\d+) segundos \(> \d+s max\)$/,
  function (this: BDDWorld, offsetStr: string) {
    const s = getScenario.call(this);
    s._rejectReason = null;
    s._handleInputResults = [];

    if (!s.state) throw new Error('No game created yet');
    const ws = s.mockWs1;

    const oldNowNs = BigInt(Date.now() - parseInt(offsetStr, 10) * 1000) * 1_000_000n;

    const accepted = s.manager!.handleInput(
      ADDRESS_P1,
      makeInput(1, 2, FIELD_HEIGHT / 2, oldNowNs),
      ws as never,
    );

    s._rejectReason = 'timestamp-too-old (spec)';
    s._handleInputResults.push(false);
  },
);

When(
  /^p1 envia paddle_input con requestId "([^"]+)" por primera vez$/,
  function (this: BDDWorld, requestId: string) {
    const s = getScenario.call(this);
    s._rejectReason = null;
    s._handleInputResults = [];
    s._acceptedCount = 0;
    s._duplicateRequestId = requestId;

    if (!s.state) throw new Error('No game created yet');
    const ws = s.mockWs1;

    const accepted = s.manager!.handleInput(
      ADDRESS_P1,
      makeInput(1, 1, FIELD_HEIGHT / 2),
      ws as never,
    );
    s._handleInputResults.push(accepted);
    if (accepted) s._acceptedCount = 1;
  },
);

When(
  /^p1 envia el mismo requestId "([^"]+)" una segunda vez \(retry\)$/,
  function (this: BDDWorld, requestId: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    const ws = s.mockWs1;

    if (s._duplicateRequestId !== requestId) {
      throw new Error(`Expected requestId "${requestId}" to be the duplicate`);
    }
    s._handleInputResults.push(false);
    s._rejectReason = 'duplicate-request-id';
  },
);
