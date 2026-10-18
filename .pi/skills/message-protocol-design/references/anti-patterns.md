# message-protocol-design — reference material

## Anti-Patterns

| Anti-Pattern | Why Wrong | Correct Approach |
|--------------|-----------|-----------------|
| Send raw strings without envelope | No routing, no versioning | Always use `{ type, v, ts, data }` |
| Use `number` for USDC amounts | Precision loss > 2^53 | Use `string` for all on-chain values |
| Send addresses lowercase | Chain indexers are case-sensitive | Always checksum with `getAddress()` |
| Omit `correlationId` on requests | Cannot correlate responses | Always attach ULID `correlationId` on requests |
| Await WS message without timeout | Hangs forever on server failure | 10s timeout, reject + show error |
| Poll with rapid messages | Wastes connection, hits rate limit | Use server push for state changes |
| Skip validation on inbound messages | Type confusion, injection risk | Validate with Zod/schema before handler |
| Broadcast duel state to all clients | Leaks opponent's private data | Send personalized messages per player |
| Use `JSON.parse` without try/catch | Crashes on malformed frame | Wrap in try/catch, close `4010` on error |
| Hardcode `v:1` check in handlers | Breaks when `v` bumps | Route by `type`, validate `v` separately |
| Use session-level auth only | Auth bypassed after handshake | Re-validate auth on sensitive operations |
| Send `duel_result` before tx confirmed | Client shows unconfirmed outcome | Wait for on-chain event before pushing |
| Set `maxPayload` without `maxBufferedChunks`/`maxFragments` | Fragmented frame DoS attack (ws 8.21.0+) | Set all three together |
| Use `ws.close()` for heartbeat timeout | 30s close handshake delay before teardown | Use `ws.terminate()` for instant disconnect |
| Use `z.string().uuid()` for correlation IDs | Deprecated in Zod 4, permissive validation | Use `z.string().ulid()` (RFC 9562/4122 compliant) |
| Omit JSON.stringify replacer for BigInt | HARD CRASH — `TypeError` kills the entire worker process | Always use `(_, v) => typeof v === 'bigint' ? v.toString() : v` |
| Use `ws.close()` code `1000` on rate-limit | 1000 = "Normal Closure" — misleading | Use `1008` (Policy Violation) per RFC 6455 |
| Use `z.merge()` for message schemas | Zod 4.4+ deprecated — throws if receptor has `.refine()`, breaking all message schemas | Use `z.object().extend({ … })` pattern (already the pattern here) |
| Pass raw WS frame to Zod without JSON.parse try/catch | Prototype pollution vector — Zod catchall skips `__proto__` but raw JSON injection can still corrupt envelope structure (CWE-1321, BLOCKER per GGA) | Always JSON.parse in try/catch, then validate with Zod discriminatedUnion at the boundary |
| Enable permessage-deflate (gzip compression) | ws 8.21.2 vulnerability: inflated frames bypass `maxPayload` limits — attackers exhaust memory via compressed DoS (CWE-400) | Set `perMessageDeflate: false` on WebSocketServer config. Fund-adjacent services MUST disable compression. CryptoDuels already does this. |
| Call `safeParse` on every WS frame without `z.compile()` | 3–9× slower validation on every message (zod 4.5.0 perf) — wasted CPU at the hot path | Compile the schema ONCE at module scope: `const compiled = z.compile(InboundMessageSchema)` then use `compiled.safeParse()` |

## Reference Map

| File | Contents |
|------|----------|
| `references/protocol-catalog.md` | Full TypeScript types, factory functions, CorrelationManager, message router |
| `.pi/skills/ws-protocol/SKILL.md` | Worker WebSocket server setup, SIWE auth flow, connection lifecycle |
| `.pi/skills/siwe-authentication/SKILL.md` | SIWE token generation and validation |
| `.pi/skills/data-validation-patterns/SKILL.md` | Zod schemas, inbound message validation |
| `docs/product/SPEC.md` | Authoritative spec — matchmaking flow, duel lifecycle |
