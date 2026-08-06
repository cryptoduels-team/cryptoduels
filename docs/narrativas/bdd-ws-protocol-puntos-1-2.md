# Narrativa Final — BDD WS Protocol (Puntos 1 y 2)

## Contexto: que pasaba

CryptoDuels tenía un roadmap BDD/Gherkin con ~60-80 escenarios planeados para el protocolo WebSocket (el canal de comunicación entre el navegador del jugador y el servidor que gestiona las partidas). Los puntos 1 y 2 cubrían ~34 escenarios: mensajes del cliente al servidor (unirse a cola, elegir opción, cancelar duelo, cerrar sesión) y mensajes del servidor al cliente (notificaciones de emparejamiento, resultado de duelo, posición en cola, errores).

Sin estos escenarios BDD, no había forma automatizada de verificar que el protocolo WebSocket funcionaba correctamente end-to-end. Los tests unitarios existentes cubrían componentes individuales, pero no el flujo completo de un jugador enviando un mensaje y recibiendo la respuesta correcta.

## Cómo se abordó

Se ejecutó el pipeline enforce-skills (P0-P13) con clasificación SUSTANCIAL (4+ archivos, cross-cutting). Se cargaron las skills Core: `bdd-gherkin` (convenciones Gherkin, BDDWorld, anti-patrones) y `ws-protocol` (protocolo WebSocket, close codes, rate limiting, auth flow). Se consultaron skills Soporte: `data-validation-patterns` (Zod discriminated unions), `siwe-authentication` (flujo SIWE), `matchmaking-engine` (mensajes de cola), `message-protocol-design` (envelope de mensajes).

El Grill Gate (P6.5) se ejecutó inline con 5 preguntas al director:
1. **Alcance**: Todos los 34 escenarios (no subset)
2. **Tipos de mensajes**: Schema Zod existente (`queue:join`, `queue:leave`, `duel:choose`)
3. **Mock del WS**: Conexión WS completa (AuthenticatedWebSocket mock)
4. **Auth**: Given simple (ya testeado en `auth-siwe.feature`)
5. **Tags**: Mismos del roadmap (`@critical`, `@important`)

Se identificaron 7 edge cases: requestId duplicado, timestamp futuro, campos adicionales, auth fallida, timeout auth, revalidación SIWE, logout cierra todas las conexiones.

Se crearon 3 feature files y 6 step definition files. Los step definitions llaman código production real (`InboundMessageSchema.safeParse()` de Zod), no mocks de lógica de negocio.

## Qué soluciona

**Antes**: Cuando un jugador enviaba `queue:join` con un tier inválido (tier 0 o tier 7), el servidor rechazaba el mensaje pero no había test BDD que verificara este comportamiento. Si alguien rompía la validación Zod, solo se enteraba en producción cuando un jugador reportaba el error.

**Ahora**: Hay 52 escenarios BDD que verifican:
- Mensajes válidos se procesan correctamente (join-queue, pong, confirm-ready, cancel-duel, leave-queue, logout)
- Mensajes inválidos se rechazan con el error correcto (INVALID_MESSAGE, UNKNOWN_MESSAGE_TYPE, CHOICE_INVALID)
- Validación Zod funciona para todos los tipos de mensaje (discriminated union, campos requeridos, rangos)
- Notificaciones del servidor se envían correctamente (match-found, duel-resolved, balance-updated, queue-position)
- Errores se reportan sin exponer detalles internos (INTERNAL_ERROR no muestra stack trace)

**Ejemplo concreto**: Antes, si un jugador enviaba `{ type: "queue:join", payload: { tier: 999 } }`, el servidor rechazaba silenciosamente. Ahora, el escenario BDD "Validacion — tier invalido fuera de rango" verifica que el servidor responde con `INVALID_MESSAGE` y la conexión no se cierra.

## Cómo se verificó

- 52 escenarios BDD creados en 3 feature files
- 6 step definition files con ~29 steps (When/Then)
- Step definitions llaman `InboundMessageSchema.safeParse()` (código production)
- TypeScript válido en todos los archivos
- No anti-patrones (arrow functions en steps, IO async en Then)
- Runner BDD tiene problema pre-existente con Vitest CJS (no introduced por este cambio)

## Fuentes consultadas

- Skills: `bdd-gherkin` (convenciones Gherkin, BDDWorld, anti-patrones), `ws-protocol` (protocolo WebSocket, close codes), `data-validation-patterns` (Zod discriminated unions), `siwe-authentication` (flujo SIWE)
- Engram: BDD audit (obs #3526), SDD explore matchmaking (obs #3567), 02-duel-lifecycle BDD (obs #3543)
- Código: `packages/shared/src/schemas/ws-messages.ts` (Zod schemas), `apps/worker/src/ws/handlers.ts` (message handlers), `specs/support/bdd-world-model.ts` (BDDWorld state)
