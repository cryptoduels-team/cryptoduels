/**
 * WS Server Messages When steps — call PRODUCTION TestableSessionManager.
 *
 * Every message is delivered through TestableSessionManager.notifyPlayers()
 * which routes to registered FakeSockets. Messages are captured in
 * sessionManager.messagesSent (audit log) and FakeSocket.messagesSent.
 *
 * Steps:
 *   When /el servidor envia el mensaje (.+) para (.*)$/
 *   When /el servidor envia el mensaje (.+)$/
 *
 * NO BDD state simulation: wsMessages/wsValidationResult are replaced by
 * real TestableSessionManager.messagesSent audit log.
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { createFakeSocket } from '../../../apps/worker/tests/bdd-fake-ws.js';

/**
 * Deliver message through production TestableSessionManager.notifyPlayers().
 * Messages are captured in sessionManager.messagesSent (audit) and
 * through FakeSocket.send() in registered connections.
 */
function deliverViaProductionSessionManager(
  this: BDDWorld,
  addresses: `0x${string}`[],
  msg: { type: string; payload?: Record<string, unknown>; correlationId?: string },
): boolean {
  const worker = this.state.worker;
  if (!worker || addresses.length === 0) return false;

  worker.sessionManager.notifyPlayers(addresses, msg as never);
  return true;
}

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
  if (typeof obj.address === 'string' && obj.address.startsWith('0x')) {
    return obj.address as `0x${string}`;
  }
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
 * Shared handler for server message steps.
 * Uses production TestableSessionManager — no BDD state simulation.
 */
function handleServerMessage(
  this: BDDWorld,
  rawText: string,
  targetPlayer?: string,
): void {
  const parsed = parseStepJson(rawText);
  const msg = buildMessage(parsed);

  const worker = this.state.worker;
  if (!worker) {
    throw new Error('BDD worker not booted — ensure @bdd tag is present');
  }

  const sessionMgr = worker.sessionManager;

  // Determine target addresses
  const address = extractAddress(parsed);
  const playerAddresses: `0x${string}`[] = [];

  if (targetPlayer) {
    // Use player1 (from ws-given.ts registration)
    const addr = this.state.player1?.address
      ?? this.state.player2?.address
      ?? ('0x' + '00'.repeat(20)) as `0x${string}`;
    playerAddresses.push(addr);
  } else if (address) {
    // Explicit address in message
    playerAddresses.push(address);
  } else {
    // Broadcast to all registered sessions
    for (const [addr, _ws] of sessionMgr.entries()) {
      playerAddresses.push(addr);
    }
  }

  // Production path: deliver via TestableSessionManager
  const delivered = deliverViaProductionSessionManager.call(this, playerAddresses, msg);

  // If not delivered, create a fresh FakeSocket and deliver directly
  // so Then-step assertions on FakeSocket.messagesSent still work
  if (!delivered && playerAddresses.length > 0) {
    const targetAddr = playerAddresses[0];
    const socket = createFakeSocket();
    socket.address = targetAddr;
    sessionMgr.register(targetAddr, socket);

    // Re-deliver so the FakeSocket captures it
    sessionMgr.notifyPlayers([targetAddr], msg as never);
  }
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