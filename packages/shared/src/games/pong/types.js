/**
 * Shared Pong types — `PongStateSnapshot` is the server → client broadcast
 * payload; `PongInput` and `PongReplayEntry` describe client → server intent
 * and the deterministic replay log used to compute `replayHash` on resolve.
 *
 * `duelId` is `string` (not template-literal `0x${string}`) because the wire
 * format must survive `JSON.stringify` round-trips and the on-chain BigInt
 * conversion happens at the resolver boundary, not here.
 *
 * Field shape matches design §6 exactly. Any change here requires
 * a corresponding Zod schema update in the worker and a protocol version
 * bump in `message.ts` envelopes.
 */
export {};
//# sourceMappingURL=types.js.map
