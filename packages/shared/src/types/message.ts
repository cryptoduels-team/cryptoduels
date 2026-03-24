import type { GameType } from './duel';

// Client → Server
export type ClientMessage =
  | { readonly type: 'auth:siwe'; readonly payload: { message: string; signature: string } }
  | { readonly type: 'queue:join'; readonly payload: { gameType: GameType; tier: number } }
  | { readonly type: 'queue:leave' }
  | { readonly type: 'ping' };

// Server → Client
export type ServerMessage =
  | { readonly type: 'auth:success'; readonly payload: { address: `0x${string}` } }
  | { readonly type: 'auth:error'; readonly payload: { reason: string } }
  | {
      readonly type: 'queue:joined';
      readonly payload: { gameType: GameType; tier: number; position: number };
    }
  | { readonly type: 'queue:left' }
  | {
      readonly type: 'match:found';
      readonly payload: {
        duelId: bigint;
        opponent: `0x${string}`;
        gameType: GameType;
        entryAmount: bigint;
      };
    }
  | { readonly type: 'duel:resolving'; readonly payload: { duelId: bigint } }
  | {
      readonly type: 'duel:resolved';
      readonly payload: { duelId: bigint; seed: bigint; winner: `0x${string}` };
    }
  | { readonly type: 'error'; readonly payload: { code: string; message: string } }
  | { readonly type: 'pong' };
