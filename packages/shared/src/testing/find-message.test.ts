import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '../types/message.js';
import { findMessageOrFail } from './find-message.js';

const PLAYER: `0x${string}` = '0x0000000000000000000000000000000000000001';

const queueJoined: ServerMessage = {
  type: 'queue:joined',
  correlationId: 'cid-1',
  payload: { tier: 1, position: 1, gameType: 0 },
};

const errorMsg: ServerMessage = {
  type: 'error',
  payload: { code: 'INVALID_TIER', message: 'bad tier' },
};

const matchFound: ServerMessage = {
  type: 'match:found',
  correlationId: 'cid-2',
  payload: {
    duelId: '42',
    opponent: PLAYER,
    gameType: 0,
    entryAmount: '1000000',
  },
};

describe('findMessageOrFail', () => {
  it('returns the matched message narrowed to the specific variant', () => {
    const messages: ServerMessage[] = [queueJoined, errorMsg];

    const found = findMessageOrFail(messages, 'queue:joined');

    // Narrowing: TS knows payload has `tier` and `position` here.
    expect(found.type).toBe('queue:joined');
    expect(found.payload.tier).toBe(1);
    expect(found.payload.position).toBe(1);
    expect(found.correlationId).toBe('cid-1');
  });

  it('returns the FIRST message when multiple of the same type exist', () => {
    const second: ServerMessage = {
      type: 'queue:joined',
      correlationId: 'cid-second',
      payload: { tier: 2, position: 5, gameType: 1 },
    };
    const messages: ServerMessage[] = [queueJoined, second];

    const found = findMessageOrFail(messages, 'queue:joined');

    expect(found.correlationId).toBe('cid-1');
    expect(found.payload.tier).toBe(1);
  });

  it('throws with the seen types when the message is not found', () => {
    const messages: ServerMessage[] = [queueJoined, errorMsg];

    expect(() => findMessageOrFail(messages, 'match:found')).toThrowError(
      /Expected message of type "match:found" not found\. Saw: \[queue:joined, error\]/,
    );
  });

  it('throws with "(none)" when the messages array is empty', () => {
    expect(() => findMessageOrFail([], 'queue:joined')).toThrowError(
      /Expected message of type "queue:joined" not found\. Saw: \[\(none\)\]/,
    );
  });

  it('handles messages with no payload (e.g. pong)', () => {
    const pong: ServerMessage = { type: 'pong' };
    const messages: ServerMessage[] = [pong, queueJoined];

    const found = findMessageOrFail(messages, 'pong');

    expect(found.type).toBe('pong');
  });

  it('narrows correctly for messages with optional payload (queue:left)', () => {
    const left: ServerMessage = {
      type: 'queue:left',
      payload: { tier: 1, gameType: 0 },
    };
    const messages: ServerMessage[] = [left];

    const found = findMessageOrFail(messages, 'queue:left');

    expect(found.type).toBe('queue:left');
    // payload is optional in queue:left; if present, fields are typed.
    expect(found.payload?.tier).toBe(1);
  });

  it('preserves narrowing through Extract for match:found', () => {
    const messages: ServerMessage[] = [matchFound];

    const found = findMessageOrFail(messages, 'match:found');

    expect(found.payload.duelId).toBe('42');
    expect(found.payload.opponent).toBe(PLAYER);
    expect(found.payload.entryAmount).toBe('1000000');
  });
});
