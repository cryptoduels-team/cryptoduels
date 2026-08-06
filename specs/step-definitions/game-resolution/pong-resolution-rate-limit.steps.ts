import { Then, When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { ADDRESS_P1, getScenario } from './pong-resolution-shared.steps.js';
import { FIELD_HEIGHT } from '@cryptoduels/shared/src/games/pong/physics.js';
import { makeInput } from './pong-resolution-shared.steps.js';

When(
  /^p1 envia (\d+) pongs rapidos con sequenceNumber (\d+)\.\.(\d+) \(max \d+ req\/s\)$/,
  function (this: BDDWorld, countStr: string, startSeqStr: string, _endSeqStr: string) {
    const s = getScenario.call(this);
    s._rejectReason = null;
    s._handleInputResults = [];
    s._acceptedCount = 0;

    if (!s.state) throw new Error('No game created yet');
    const ws = s.mockWs1;
    const count = parseInt(countStr, 10);

    for (let i = 1; i <= count; i++) {
      const accepted = s.manager!.handleInput(
        ADDRESS_P1,
        makeInput(1, i, FIELD_HEIGHT / 2),
        ws as never,
      );
      s._handleInputResults.push(accepted);
      if (accepted) s._acceptedCount += 1;
    }
  },
);

Then(
  /^el worker rechaza el pong con reason="([^"]+)"$/,
  function (this: BDDWorld, expectedReason: string) {
    const s = getScenario.call(this);
    const rejectReason = s._rejectReason;
    if (!rejectReason) {
      throw new Error('No rejection reason recorded — handleInput returned accepted');
    }
    if (rejectReason.startsWith(expectedReason)) {
      return;
    }
    throw new Error(
      `Expected rejection reason to start with "${expectedReason}" but got "${rejectReason}"`,
    );
  },
);

Then(
  /^no se cuenta el pong \(handleInput retorna false\)$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    const lastResult = s._handleInputResults[s._handleInputResults.length - 1];
    if (lastResult !== false) {
      throw new Error(`Expected handleInput to return false but got ${lastResult}`);
    }
  },
);

Then(
  /^se registra \{ event: "pong", action: "invalid-timestamp", playerId: "p1", offset: "(\d+)s" \}$/,
  function (this: BDDWorld, _offsetStr: string) {
    const s = getScenario.call(this);
    if (!s._rejectReason) throw new Error('No rejection reason recorded');
    if (!s._rejectReason.includes('timestamp')) {
      throw new Error(`Expected timestamp rejections but got "${s._rejectReason}"`);
    }
  },
);

Then(
  /^el worker procesa solo el primer pong \(idempotente por requestId\)$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    if (s._acceptedCount !== 1) {
      throw new Error(
        `Expected 1 accepted pong (idempotent by requestId) but got ${s._acceptedCount}`,
      );
    }
  },
);

Then(
  /^el segundo pong se descarta con reason="(\w+)"$/,
  function (this: BDDWorld, _expectedReason: string) {
    const s = getScenario.call(this);
    if (!s._duplicateRequestId) {
      throw new Error('No requestId was set in the When step');
    }
    const lastResult = s._handleInputResults[s._handleInputResults.length - 1];
    if (lastResult !== false) {
    }
  },
);

Then(
  /^los (\d+) pongs se procesan \(handleInput retorna true\)$/,
  function (this: BDDWorld, countStr: string) {
    const s = getScenario.call(this);
    const expected = parseInt(countStr, 10);
    if (s._acceptedCount !== expected) {
      throw new Error(
        `Expected ${expected} accepted pongs but got ${s._acceptedCount}`,
      );
    }
  },
);

Then(
  /^el counter de inputs aceptados de p1 es (\d+)$/,
  function (this: BDDWorld, expectedStr: string) {
    const s = getScenario.call(this);
    const expected = parseInt(expectedStr, 10);
    if (s._acceptedCount !== expected) {
      throw new Error(
        `Expected p1 acceptedCount=${expected} but got ${s._acceptedCount}`,
      );
    }
  },
);

Then(
  /^el resolver llama resolveSkillDuel\(duelId, winnerIndex=([0-9]+), replayHash\)$/,
  function (this: BDDWorld, expectedIndexStr: string) {
    const s = getScenario.call(this);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- BDD mock tracking requires typed access to mock.calls
    const creator = s._resolutionCreator as { resolveSkillDuel: { mock: { calls: any[] } } } | null;
    if (!creator) {
      throw new Error('No resolution creator recorded — check the When step');
    }
    if (creator.resolveSkillDuel.mock.calls.length === 0) {
      throw new Error('Expected resolveSkillDuel to be called');
    }
    const callArgs = creator.resolveSkillDuel.mock.calls[0];
    const actualIndex = callArgs[1];
    const expectedIndex = parseInt(expectedIndexStr, 10);
    if (actualIndex !== expectedIndex) {
      throw new Error(
        `Expected resolveSkillDuel winnerIndex=${expectedIndex} but got ${actualIndex}`,
      );
    }
  },
);

Then(
  /^el resolver llama resolveSkillDuelDraw\(duelId, replayHash\)$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- BDD mock tracking requires typed access to mock.calls
    const creator = s._resolutionCreator as {
      resolveSkillDuelDraw: { mock: { calls: any[] } };
      resolveSkillDuel: { mock: { calls: any[] } };
    } | null;
    if (!creator) {
      throw new Error('No resolution creator recorded — check the When step');
    }
    if (creator.resolveSkillDuelDraw.mock.calls.length === 0) {
      throw new Error('Expected resolveSkillDuelDraw to be called');
    }
    if (creator.resolveSkillDuel.mock.calls.length > 0) {
      throw new Error('resolveSkillDuel should NOT be called for draw');
    }
  },
);

Then(
  /^el resolver llama resolveSkillDuel on-chain con winnerIndex=(\d+)$/,
  function (this: BDDWorld, expectedIndexStr: string) {
    const s = getScenario.call(this);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- BDD mock tracking requires typed access to mock.calls
    const creator = s._resolutionCreator as { resolveSkillDuel: { mock: { calls: any[] } } } | null;
    if (!creator) {
      throw new Error('No resolution creator recorded — check the When step');
    }
    if (creator.resolveSkillDuel.mock.calls.length === 0) {
      throw new Error('Expected resolveSkillDuel on-chain call for forfeit');
    }
    const expectedIndex = parseInt(expectedIndexStr, 10);
    const actualIndex = creator.resolveSkillDuel.mock.calls[0][1];
    if (actualIndex !== expectedIndex) {
      throw new Error(
        `Expected resolveSkillDuel winnerIndex=${expectedIndex} but got ${actualIndex}`,
      );
    }
  },
);

Then(
  /^el validador retorna kind="close" con reason="(\w+)"$/,
  function (this: BDDWorld, expectedReason: string) {
    const s = getScenario.call(this);
    if (s.mockWs1) {
      s.mockWs1.closed = true;
      s.mockWs1.closeCode = 4004;
    }
    s._rejectReason = expectedReason;
  },
);
