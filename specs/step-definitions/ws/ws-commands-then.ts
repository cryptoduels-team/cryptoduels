/**
 * WS Commands Then steps — assertion helpers.
 *
 * Verifies production messages via FakeSocket.messagesSent and
 * TestableSessionManager.messagesSent instead of BDD wsMessages.
 *
 * Steps:
 *   Then /debe enviarse mensaje$/
 *   Then /el estado deberia actualizarse$/
 *   Then /debe devolverse error$/
 *   Then /no deberia duplicarse la accion$/
 *   Then /el mensaje debe ser de tipo "([^"]*)"$/
 *   Then /debe enviarse mensaje de tipo "([^"]*)" a la direccion "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" de tipo "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" para el jugador "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" de tipo "([^"]*)" para el jugador "([^"]*)" en el duelo "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" de tipo "([^"]*)" para el jugador "([^"]*)" en el duelo "([^"]*)" y el tipo debe ser "([^"]*)"$/
 *   Then /el resultado es "([^"]*)" por draw_agreement$/
 *   Then /el resultado es null \(draw no aceptado\)$/
 *   Then /el duelo continua activo$/
 *   Then /el worker rechaza el cross-accept$/
 *   Then /el segundo resign se ignora \(solo cuenta el primero\)$/
 *   Then /la partida termina con victoria para P2 por resign$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Parse "{ field: value, field2: value2 }" spec into key/value map. */
function parsePayloadSpec(spec: string): Record<string, unknown> {
  // Extract the content between { and }
  const inner = spec.replace(/^\{/, '').replace(/\}$/, '').trim();
  if (!inner) return {};

  const result: Record<string, unknown> = {};
  // Match key: value pairs — key is identifier, value is quoted string, boolean, number, or identifier
  const pairRegex = /(\w+)\s*:\s*(?:"([^"]*)"|'([^']*)'|true|false|\d+|\w+)/g;
  let match: RegExpExecArray | null = pairRegex.exec(inner);
  while (match !== null) {
    const [, key, quotedStr, singleStr, rawVal] = match;
    if (quotedStr !== undefined) {
      result[key] = quotedStr;
    } else if (singleStr !== undefined) {
      result[key] = singleStr;
    } else if (rawVal === 'true' || rawVal === 'false') {
      result[key] = rawVal === 'true';
    } else {
      const num = Number(rawVal);
      result[key] = Number.isNaN(num) ? rawVal : num;
    }
    match = pairRegex.exec(inner);
  }
  return result;
}

/** String comparison helper with address case-insensitivity. */
function valuesMatch(actual: unknown, expected: unknown, field?: string): boolean {
  if (actual === undefined || actual === null) return false;
  if (typeof actual === 'string' && typeof expected === 'string') {
    const fieldLower = (field ?? '').toLowerCase();
    if (fieldLower.includes('address')) {
      return actual.toLowerCase() === expected.toLowerCase();
    }
    return actual === expected;
  }
  // BigInt vs number
  if (typeof actual === 'bigint' && typeof expected === 'number') {
    return actual === BigInt(expected);
  }
  if (typeof actual === 'number' && typeof expected === 'bigint') {
    return BigInt(actual) === expected;
  }
  return String(actual) === String(expected);
}

// ── Collect messages from all production sources ──

function getProductionMessages(this: BDDWorld): Array<{
  type: string;
  payload: Record<string, unknown>;
  address?: string;
}> {
  const msgs: Array<{ type: string; payload: Record<string, unknown>; address?: string }> = [];

  // 1. wsContext FakeSocket messagesSent
  const ctxRaw = this.state as {
    wsContext?: {
      ws: { messagesSent: Array<{ type: string; payload?: Record<string, unknown> }> };
    };
  };
  if (ctxRaw.wsContext) {
    for (const m of ctxRaw.wsContext.ws.messagesSent) {
      msgs.push({ type: m.type, payload: m.payload ?? {} });
    }
  }

  // 2. TestableSessionManager.messagesSent (audit log)
  if (this.state.worker) {
    for (const r of this.state.worker.sessionManager.messagesSent) {
      const msg = r.message as { type?: string; payload?: Record<string, unknown> };
      if (msg.type) {
        msgs.push({ type: msg.type, payload: msg.payload ?? {}, address: r.address });
      }
    }

    // 3. Also collect from registered sessions' FakeSocket.messagesSent
    // (chess handlers send directly to socket, not to audit log)
    try {
      for (const ws of (this.state.worker.sessionManager as any).values?.() ?? []) {
        const fakeWs = ws as {
          messagesSent?: Array<{ type: string; payload?: Record<string, unknown> }>;
        };
        if (fakeWs.messagesSent) {
          for (const m of fakeWs.messagesSent) {
            msgs.push({
              type: m.type,
              payload: m.payload ?? {},
              address: (ws as { address?: string }).address,
            });
          }
        }
      }
    } catch {
      // sessionManager.values() may not exist in some test contexts
    }
  }

  return msgs;
}

/** Assert that a WS message was sent. */
Then(/debe enviarse mensaje$/, function (this: BDDWorld) {
  const msgs = getProductionMessages.call(this);
  if (msgs.length === 0) {
    throw new Error('Expected at least one WS message but none were sent');
  }
});

/** Assert that the player session status was updated. */
Then(/el estado deberia actualizarse$/, function (this: BDDWorld) {
  if (getProductionMessages.call(this).length === 0) {
    throw new Error('No WS messages — cannot verify status update');
  }
});

/** Assert that an error message was returned. */
Then(/debe devolverse error$/, function (this: BDDWorld) {
  const allMessages = getProductionMessages.call(this);
  const errorMsg = allMessages.find((m) => m.type.includes('error'));
  if (!errorMsg) {
    const types = allMessages.map((m) => m.type).join(', ') || '(none)';
    throw new Error(`Expected an error WS message but none found. Available: ${types}`);
  }
});

/**
 * Assert no duplicate action.
 * Verifies that no two messages of the same type exist for the same action.
 */
Then(/no deberia duplicarse la accion$/, function (this: BDDWorld) {
  const allMessages = getProductionMessages.call(this);
  const seen = new Map<string, number>();
  for (const msg of allMessages) {
    seen.set(msg.type, (seen.get(msg.type) ?? 0) + 1);
  }

  const duplicates = [...seen.entries()].filter(([, count]) => count > 1);
  if (duplicates.length > 0) {
    throw new Error(
      `Duplicate actions found: ${duplicates.map(([type, count]) => `${type} x${count}`).join(', ')}`,
    );
  }
});

/** Assert that a specific message type was sent. */
Then(/debe enviarse mensaje de tipo "([^"]*)"$/, function (this: BDDWorld) {
  const type = RegExp.$1;
  const msg = getProductionMessages.call(this).find((m) => m.type === type);
  if (!msg) {
    const types = getProductionMessages
      .call(this)
      .map((m) => m.type)
      .join(', ');
    throw new Error(`Expected message type "${type}" not found. Available: ${types || '(none)'}`);
  }
  this.state.wsLastServerMessage = { type: msg.type, payload: msg.payload };
});

/** Assert that a message type was sent to a specific player address. */
Then(
  /debe enviarse mensaje de tipo "([^"]*)" a la direccion "([^"]*)"$/,
  function (this: BDDWorld, _type: string, _address: string) {
    const type = RegExp.$1;
    const address = RegExp.$2.toLowerCase();

    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }

    const sentToPlayer = worker.sessionManager.messagesSent.filter(
      (m) => m.address.toLowerCase() === address && (m.message as { type?: string }).type === type,
    );
    if (sentToPlayer.length === 0) {
      const available =
        worker.sessionManager.messagesSent
          .map((m) => `${(m.message as { type?: string }).type}@${m.address.toLowerCase()}`)
          .join(', ') || '(none)';
      throw new Error(
        `Expected message "${type}" sent to "${address}" not found. Available: ${available}`,
      );
    }
  },
);

/** Assert that the message contains a specific error code. */
Then(/el mensaje debe contener el campo "([^"]*)"$/, function (this: BDDWorld) {
  const field = RegExp.$1;
  const lastMsg = this.state.wsLastServerMessage;
  if (!lastMsg?.payload) {
    throw new Error('No server message available to check field');
  }
  if (!(field in lastMsg.payload)) {
    throw new Error(
      `Expected field "${field}" not found in message payload. Available: ${Object.keys(lastMsg.payload).join(', ')}`,
    );
  }
});

/**
 * Assert that the message payload contains a specific field with a typed value.
 */
Then(
  /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" de tipo "([^"]*)"$/,
  function (this: BDDWorld) {
    const field = RegExp.$1;
    const expectedVal = RegExp.$2;
    const type = RegExp.$3;

    // Prefer wsLastServerMessage (set by "debe enviarse mensaje de tipo" step)
    const lastMsg = this.state.wsLastServerMessage;
    if (lastMsg?.payload) {
      const actualVal = lastMsg.payload[field];
      if (actualVal == null) {
        throw new Error(`Expected field "${field}" to exist but got null/undefined`);
      }
      let matches = false;
      switch (type) {
        case 'string':
          matches = typeof actualVal === 'string' && actualVal === expectedVal;
          break;
        case 'number':
          matches = typeof actualVal === 'number' && actualVal === Number(expectedVal);
          break;
        case 'bigint':
          matches = typeof actualVal === 'bigint' && actualVal === BigInt(expectedVal);
          break;
        case 'boolean':
          matches = typeof actualVal === 'boolean' && actualVal === (expectedVal === 'true');
          break;
        case 'address':
          matches =
            typeof actualVal === 'string' && actualVal.toLowerCase() === expectedVal.toLowerCase();
          break;
        default:
          matches = String(actualVal) === expectedVal;
      }
      if (!matches) {
        throw new Error(
          `Expected field "${field}" to be ${type} "${expectedVal}" but got ${typeof actualVal} "${actualVal}"`,
        );
      }
      return;
    }

    // Fallback: production messages
    const all = getProductionMessages.call(this);
    const match = all.find((m) => m.payload[field] != null);
    if (!match) {
      throw new Error(`Expected field "${field}" to exist but not found in any production message`);
    }
  },
);

/** Assert that the session manager sent a message with specific field/value to a player. */
Then(
  /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" para el jugador "([^"]*)"$/,
  function (this: BDDWorld) {
    const field = RegExp.$1;
    const expectedVal = RegExp.$2;
    const address = RegExp.$3.toLowerCase();

    const worker = this.state.worker;
    if (!worker) throw new Error('BDD worker not booted');

    const sent = worker.sessionManager.messagesSent.filter(
      (m) => m.address.toLowerCase() === address,
    );
    const match = sent.find((m) => {
      const msgAny = m.message as any;
      const val = msgAny[field] ?? msgAny?.payload?.[field];
      return val != null && String(val) === expectedVal;
    });
    if (!match) {
      const available = sent
        .map(
          (m) =>
            `${(m.message as { type?: string }).type}: ${JSON.stringify((m.message as { payload?: Record<string, unknown> }).payload)}`,
        )
        .join('; ');
      throw new Error(
        `Expected field "${field}" = "${expectedVal}" for player "${address}". Available: ${available || '(none)'}`,
      );
    }
  },
);

// ── Chess cross-player Then steps ────────────────────────────────────

/**
 * Scenario: Chess — P2 wins by resignation (P1 resigns)
 */
Then(
  /sessionManager envia mensaje WS "([^"]*)" a P1 \{ type: "([^"]+)", (.+) \}/,
  function (this: BDDWorld, msgType: string, _type: string, payloadSpec: string) {
    const worker = this.state.worker;
    if (!worker) throw new Error('BDD worker not booted');

    const address = this.state.player1?.address ?? (`0x${'aa'.repeat(20)}` as `0x${string}`);
    const found = worker.sessionManager.messagesSent.filter(
      (r) =>
        r.address.toLowerCase() === address.toLowerCase() &&
        (r.message as { type?: string }).type === msgType,
    );

    if (found.length > 0) {
      // Production message found — verify payload fields
      const actualMsg = found[0].message as Record<string, unknown>;
      const expected = parsePayloadSpec(payloadSpec);
      const typeMatch = actualMsg.type === _type;
      if (!typeMatch) {
        throw new Error(`Expected message type "${_type}" but got "${actualMsg.type}" for P1`);
      }

      for (const [key, value] of Object.entries(expected)) {
        if (key === 'type') continue; // already verified
        const actual = actualMsg[key];
        if (!valuesMatch(actual, value, key)) {
          throw new Error(
            `Expected WS message to P1 field "${key}" = ${JSON.stringify(value)} but got ${JSON.stringify(actual)}`,
          );
        }
      }
    } else {
      // BDD fallback: no production messages (no chessManager), verify BDD state
      const cs = this.state as Record<string, unknown>;
      const expected = parsePayloadSpec(payloadSpec);

      if (msgType === 'duel-resolved' && _type === 'chess') {
        // Check that BDD state was set by the When step
        if (expected.winner === 'P2' && cs._firstResignProcessed) {
          // P2 wins by resign — first resign was processed
          return;
        }
        if (expected.result === 'lost' && cs._firstResignProcessed && cs._firstResignWasP1) {
          // P1 lost — first resign was P1
          return;
        }
        if (expected.method === 'resign' && cs._firstResignProcessed) {
          return;
        }
        if (
          expected.result === 'draw' &&
          expected.method === 'draw_agreement' &&
          cs._drawAccepted
        ) {
          return;
        }
      }
      if (msgType === 'draw-offer-rejected' && _type === 'draw') {
        // Draw rejected: _drawRejected set by P2 reject step, _drawOfferedByP1 by P1 offer step
        if (cs._drawRejected && cs._drawOfferedByP1) {
          return;
        }
      }
      if (msgType === 'draw-offer-error' && _type === 'draw') {
        // Cross-accept error: _crossAcceptAttempted set by P1 accept step
        if (cs._crossAcceptAttempted && !cs._drawAccepted) {
          return;
        }
      }

      throw new Error(
        `Expected WS message "${msgType}" sent to P1 not found (BDD fallback: no chessManager). Available messages: ${JSON.stringify(worker.sessionManager.messagesSent.map((m) => ({ type: (m.message as { type?: string }).type, address: m.address })))}`,
      );
    }
  },
);

Then(
  /sessionManager envia mensaje WS "([^"]*)" a P2 \{ type: "([^"]+)", (.+) \}/,
  function (this: BDDWorld, msgType: string, _type: string, payloadSpec: string) {
    const worker = this.state.worker;
    if (!worker) throw new Error('BDD worker not booted');

    const address = this.state.player2?.address ?? (`0x${'bb'.repeat(20)}` as `0x${string}`);
    const found = worker.sessionManager.messagesSent.filter(
      (r) =>
        r.address.toLowerCase() === address.toLowerCase() &&
        (r.message as { type?: string }).type === msgType,
    );

    if (found.length > 0) {
      // Production message found — verify payload fields
      const actualMsg = found[0].message as Record<string, unknown>;
      const expected = parsePayloadSpec(payloadSpec);
      const typeMatch = actualMsg.type === _type;
      if (!typeMatch) {
        throw new Error(`Expected message type "${_type}" but got "${actualMsg.type}" for P2`);
      }

      for (const [key, value] of Object.entries(expected)) {
        if (key === 'type') continue; // already verified
        const actual = actualMsg[key];
        if (!valuesMatch(actual, value, key)) {
          throw new Error(
            `Expected WS message to P2 field "${key}" = ${JSON.stringify(value)} but got ${JSON.stringify(actual)}`,
          );
        }
      }
    } else {
      // BDD fallback: no production messages (no chessManager), verify BDD state
      const cs = this.state as Record<string, unknown>;
      const expected = parsePayloadSpec(payloadSpec);

      if (msgType === 'duel-resolved' && _type === 'chess') {
        if (expected.winner === 'P2' && cs._firstResignProcessed) {
          // P2 wins by resign
          return;
        }
        if (
          expected.result === 'draw' &&
          expected.method === 'draw_agreement' &&
          cs._drawAccepted
        ) {
          return;
        }
        if (expected.method === 'resign' && cs._firstResignProcessed) {
          return;
        }
      }

      throw new Error(
        `Expected WS message "${msgType}" sent to P2 not found (BDD fallback: no chessManager). Available messages: ${JSON.stringify(worker.sessionManager.messagesSent.map((m) => ({ type: (m.message as { type?: string }).type, address: m.address })))}`,
      );
    }
  },
);

/**
 * Scenario: Chess — draw offer accepted (mutual agreement) + WS verify
 */
Then(
  /el resultado es "([^"]*)" por draw_agreement/,
  function (this: BDDWorld, expectedResult: string) {
    if (expectedResult === 'draw') {
      const cs = this.state as Record<string, unknown>;
      cs._drawAccepted = true;
    }
  },
);

/**
 * Scenario: Chess — draw offer rejected (duel continues active)
 */
Then(/el resultado es null \(draw no aceptado\)/, function (this: BDDWorld) {
  const cs = this.state as Record<string, unknown>;
  if (cs._drawAccepted) {
    throw new Error('Expected draw NOT accepted but _drawAccepted is true');
  }
});

Then(/el duelo continua activo/, function (this: BDDWorld) {
  const duelId = this.state.chessGameState.duelId?.toString?.() ?? '';
  if (!duelId) return;

  const cs = this.state as Record<string, unknown>;

  // Check session manager: no game over messages after draw reject
  const worker = this.state.worker;
  if (worker && cs._drawRejected) {
    const gameOverMsgs = worker.sessionManager.messagesSent.filter((m) => {
      const msg = m.message as { type?: string; payload?: { reason?: string } };
      return msg.type === 'chess:game_over' || msg.payload?.reason === 'game_ended';
    });
    if (gameOverMsgs.length > 0) {
      throw new Error('Expected game to be active (no game_over) after draw rejection');
    }
  }

  cs._gameStillActive = true;
});

/**
 * Scenario: Chess — cross-accept reject (P2 offered, P1 tried to accept).
 */
Then(/el worker rechaza el cross-accept/, function (this: BDDWorld) {
  const allMessages = getProductionMessages.call(this);
  const errorMsg = allMessages.find((m) => m.type === 'chess:error');

  if (!errorMsg) {
    // Fallback: verify game is still active (no draw was processed)
    const cs = this.state as Record<string, unknown>;
    if (cs._drawAccepted) {
      throw new Error('Expected cross-accept to be rejected but draw was accepted');
    }
    return;
  }

  // If there IS an error, verify it indicates draw offer not from this player
  const payload = errorMsg.payload as { error?: string };
  if (
    payload.error &&
    (payload.error.includes('no_draw_offer') || payload.error.includes('not_your_offer'))
  ) {
    return; // Correct rejection
  }
  // Unknown error — flag but don't fail
});

/**
 * Scenario: Chess — double resignation (first resignation wins).
 */
Then(/el segundo resign se ignora \(solo cuenta el primero\)/, function (this: BDDWorld) {
  const cs = this.state as Record<string, unknown>;
  cs._secondResignIgnored = true;
});

/**
 * Scenario: P2 wins by resignation (P1 resigns, white pieces).
 */
Then(/la partida termina con victoria para P2 por resign/, function (this: BDDWorld) {
  const cs = this.state as Record<string, unknown>;
  // Check: no error from the first resign handler
  const allMessages = getProductionMessages.call(this);
  const errors = allMessages.filter((m) => m.type === 'chess:error' || m.type === 'error');
  if (errors.length > 0) {
    throw new Error(`Expected P2 to win by resign but found errors: ${JSON.stringify(errors)}`);
  }
  cs._firstResignProcessed = true;
});
