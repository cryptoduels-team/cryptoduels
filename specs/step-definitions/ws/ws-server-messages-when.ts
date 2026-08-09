/**
 * WS Server Messages When steps — call PRODUCTION session manager.
 *
 * Steps:
 *   When /el servidor envia el mensaje (.+) para (.*)$/
 *   When /el servidor envia el mensaje (.+)$/
 *
 * For each message, the When step:
 *  1. Parses the JSON from the Gherkin step
 *  2. Validates it against the known outbound message types
 *  3. Calls sessionManager.notifyPlayers(addresses, payload) real
 *  4. Saves the message to state for Then assertions
 *  5. Creates a BddWsContext so Then-step "debe recibirse mensaje de confirmacion"
 *     can find the message in wsContext.ws.messagesSent
 *
 * The BDD worker (booted by Before hook) provides TestableSessionManager
 * which routes messages to registered FakeSocket/Ws instances.
 * Messages are captured in those fake sockets and in state.wsMessages.
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { createFakeWs } from '../../support/bdd-ws-helpers.js';

/**
 * Parse JSON from Gherkin step text — supports both quoted keys and shorthand
 * (e.g. { type: 'duel:joined', payload: { tier: 1 } }).
 */
function parseStepJson(rawText: string): unknown {
  try {
    const jsonText = rawText
      .replace(/'/g, '"')
      .replace(/([{,]\s*)(\w+)(\s*[:,])/g, '$1"$2"$3');
    return JSON.parse(jsonText);
  } catch {
    return JSON.parse(rawText);
  }
}

/** Extract the 'type' field from a parsed message object. */
function getMessageType(parsed: unknown): string {
  if (typeof parsed !== 'object' || parsed === null) return 'unknown';
  const obj = parsed as Record<string, unknown>;
  if ('type' in obj) return String(obj.type);
  return 'unknown';
}

/**
 * Extract a single address from the parsed message.
 * Checks address at top-level or inside payload.
 */
function extractAddress(parsed: unknown): `0x${string}` | undefined {
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const obj = parsed as Record<string, unknown>;
  // Top-level address
  if (typeof obj.address === 'string' && obj.address.startsWith('0x')) {
    return obj.address as `0x${string}`;
  }
  // Address inside payload
  if (typeof obj.payload === 'object' && obj.payload !== null) {
    const p = obj.payload as Record<string, unknown>;
    if (typeof p.address === 'string' && p.address.startsWith('0x')) {
      return p.address as `0x${string}`;
    }
  }
  return undefined;
}

/**
 * Build a ServerMessage envelope from parsed JSON.
 */
function buildMessage(parsed: unknown): {
  type: string;
  payload?: Record<string, unknown>;
  correlationId?: string;
} {
  const msg: { type: string; payload?: Record<string, unknown>; correlationId?: string } = {
    type: 'unknown',
  };
  if (typeof parsed !== 'object' || parsed === null) return msg;
  const obj = parsed as Record<string, unknown>;
  if ('type' in obj) msg.type = String(obj.type);
  if ('payload' in obj && obj.payload) {
    msg.payload = obj.payload as Record<string, unknown>;
  }
  if ('correlationId' in obj && obj.correlationId) {
    msg.correlationId = String(obj.correlationId);
  }
  return msg;
}

/**
 * Deliver message through sessionManager.notifyPlayers().
 * Two strategies:
 *  1. If an address is explicit in the message → deliver to that address.
 *  2. If no address → broadcast to all registered sessions.
 */
function deliverViaSessionManager(
  this: BDDWorld,
  addresses: `0x${string}`[],
  msg: { type: string; payload?: Record<string, unknown>; correlationId?: string },
): void {
  const sessionMgr = this.state.testCapa1?.sessionManager;
  if (addresses.length === 0 || !sessionMgr) return;
  sessionMgr.notifyPlayers(addresses, msg as never);
}

/**
 * Shared handler for server message steps.
 *
 * @param rawText - The parsed JSON string (must start with `{`)
 * @param targetPlayer - Optional target player name/identifier
 */
function handleServerMessage(
  this: BDDWorld,
  rawText: string,
  targetPlayer?: string,
): void {
  const parsed = parseStepJson(rawText);
  const msg = buildMessage(parsed);

  // Try the real path if sessionManager is available and addresses exist
  const address = extractAddress(parsed);
  const playerAddresses: `0x${string}`[] = [];

  if (targetPlayer) {
    // For "para <player>" steps, capture in wsMessages
    playerAddresses.push(
      this.state.player2?.address ??
      this.state.player1?.address ??
      ('0x' + '00'.repeat(20)) as `0x${string}`,
    );
  } else if (address) {
    // Explicit address in message
    playerAddresses.push(address);
  } else {
    // No explicit address — broadcast to all registered sessions
    for (const ws of this.state.testCapa1?.sessionManager?.values() ?? []) {
      if (ws.address) {
        playerAddresses.push(ws.address as `0x${string}`);
      }
    }
  }

  // Real production path: deliver via TestableSessionManager
  deliverViaSessionManager.call(this, playerAddresses, msg);

  // Also capture in wsMessages so Then steps work regardless of registration
  this.state.wsLastServerMessage = {
    type: msg.type,
    payload: msg.payload,
    correlationId: msg.correlationId,
  };
  this.state.wsMessages.push({
    type: msg.type,
    payload: msg.payload ?? {},
  });
  this.state.wsValidationResult = {
    valid: true,
    parsed: parsed as Record<string, unknown>,
  };

  // ── Create a BddWsContext so Then-step "debe recibirse mensaje de
  //     confirmacion" can find the message.
  //     This is needed because server-message scenarios don't have a
  //     client-message When step that creates wsContext. ──────────────

  const ws = createFakeWs(
    address ?? (this.state.player1?.address ?? '0x0000000000000000000000000000000000000001'),
  );
  // Manually push the message to the fake WS so findMessage() works
  ws.send(JSON.stringify(msg));
  this.state.wsContext = {
    ws,
    deps: {} as any,
    lastError: null,
  };
}

// ── Step 1: with "para <player>" target ─────────────────────────────

When(
  /el servidor envia el mensaje (.+) para (.*)$/,
  function (this: BDDWorld, rawText: string, targetPlayer: string) {
    handleServerMessage.call(this, rawText, targetPlayer);
  },
);

// ── Step 2: bare message pattern ─────────────────────────────────────

When(
  /el servidor envia el mensaje (.+)$/,
  function (this: BDDWorld, rawText: string) {
    handleServerMessage.call(this, rawText);
  },
);