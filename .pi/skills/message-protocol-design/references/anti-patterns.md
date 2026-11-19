# message-protocol-design — reference material

## Anti-Patterns

| Anti-Pattern | Why Wrong | Correct Approach |
|--------------|-----------|-----------------|
| Enviar `{ type, v, ts, data }` | Ese envelope no existe: sin `payload`, el gate rechaza el mensaje | `{ type, v?, correlationId?, payload }` (§ Message Envelope) |
| Confiar en `duelId`/`seed` en hex | El wire los manda como **decimal string de un bigint**; parsear hex produce basura silenciosa | `BigInt(payload.duelId)` sobre decimal; `DuelIdSchema` (bytes32 hex) es un type brand, no el wire |
| Enviar un `bigint` suelto | `JSON.stringify` lanza `TypeError` y **mata el proceso del worker**, no la conexión | `(_, v) => typeof v === 'bigint' ? v.toString() : v` en el borde |
| Usar `number` para USDC | Pérdida de precisión > 2^53 | `string` en raw units (6 decimales) en todo el wire |
| Checksum obligatorio en toda address | Un address all-lowercase o UPPERCASE no lleva checksum que verificar: rechazarlo rompe clientes válidos | Identidad en lowercase (`normalizeAddress`); si el input es mixto, validarlo con `getAddress` y rechazar checksum inválido |
| Asumir `correlationId` ULID-only en el gate | El gate acepta UUID (con o sin guiones) **o** ULID, 1-64 chars | `CorrelationId` de `packages/shared/src/schemas/ws-messages.ts` |
| Omitir `correlationId` en requests con estado | Reintento tras reconexión = doble `queue:join` | `correlationId` en todo request mutante; dedup `playerId:correlationId`, TTL 5 min |
| Await sin timeout | Se cuelga para siempre si el server no responde | `CLIENT_REQUEST_TIMEOUT_MS = 10_000` + rechazo con error visible |
| Cerrar la conexión al primer mensaje inválido | Un bug de cliente no es un ataque; cerrar en el primero convierte un typo en un drop | Contar `rateLimitViolations` y cerrar `4003` a la **tercera** (`MAX_VIOLATIONS = 3`) |
| Cerrar con `4010` por JSON inválido o versión | `4010` es `CONNECTION_THROTTLED` (y close `AUTH_EXPIRED`); no existe código de "version mismatch" | `error` `4000` (`PROTOCOL_ERROR`) para JSON roto, `4002` para schema inválido |
| Cerrar con `4008` por heartbeat | `4008` es `POLICY_VIOLATION` **como close code**; el heartbeat cierra `4004` | `close(4004, 'heartbeat timeout')` + `terminate()` a 1 s |
| `close()` en el heartbeat | Handshake de cierre con `closeTimeout` (30 s) de espera | `terminate()` para heartbeat; `close(4009)` solo en apagado graceful |
| Validar solo `maxPayload` | Miles de fragmentos diminutos pasan el límite y agotan memoria al ensamblar | `maxBufferedChunks: 1024` + `maxFragments: 256` junto a `maxPayload` |
| Creer que el rate limiter cubre los control frames | Ping/Pong los atiende `ws` antes de `JSON.parse`: no consumen bucket | `maxPendingAutoPongs` (ws 8.23.0+) o `autoPong: false` + heartbeat ([release](https://github.com/websockets/ws/releases/tag/8.23.0)) |
| Activar `permessage-deflate` | Compresión + datos secretos ≈ CRIME/BREACH; el throughput extra es irrelevante en un juego P2P | `perMessageDeflate: false` ([OWASP](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)) |
| `z.string().uuid()` / `z.string().email()` | Deprecados en Zod 4 | `z.uuid()`, `z.email()` ([changelog](https://zod.dev/v4/changelog)) |
| `.merge()` entre schemas | Lanza si el receptor tiene refinements (Zod 4.4.0) | `.extend({ … })` ([release](https://github.com/colinhacks/zod/releases/tag/v4.4.0)) |
| `JSON.parse` sin try/catch | Excepción no capturada en el handler | try/catch → `error` `4000` + una violación |
| Documentar `z.compile()` como implementado | No está en producción; el repo solo tiene un test que prueba equivalencia | `ClientMessageSchema.safeParse` es la ruta real ([zod.dev/compile](https://zod.dev/compile) para cuando se active) |
| Reutilizar el tipo `DuelId` del brand en el wire | `DuelId` es bytes32 hex; el wire es decimal | Convertir en el borde, no reinterpretar |
| Validar auth solo en el handshake | La sesión caduca y el socket sigue | Re-validar en `FUND_CRITICAL_TYPES` (`4010`) y cada 30 min (`4001`) |

## Reference Map

| File | Contents |
|------|----------|
| `references/protocol-catalog.md` | Payloads exactos inbound/outbound, dedup/retry, pairing en el cliente |
| `.pi/skills/ws-protocol/SKILL.md` | Worker WebSocket server setup, SIWE auth flow, connection lifecycle, matriz de versiones de `ws` |
| `.pi/skills/siwe-authentication/SKILL.md` | SIWE token generation and validation |
| `.pi/skills/data-validation-patterns/SKILL.md` | Zod schemas, inbound message validation |
| `docs/product/SPEC.md` | Authoritative spec — matchmaking flow, duel lifecycle |
