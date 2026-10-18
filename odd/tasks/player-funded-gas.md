# Feature: gas y VRF a cuenta del jugador (sin cripto de la plataforma)

**Creado:** 2026-10-18 · **Rama:** `design/v2-redesign` (documentación) · **Origen:** decisión del director, ver Log L1.

## Specs

- **S1** — "Nosotros como creadores del proyecto no tenemos que estar pagando RON ni USDT."
- **S2** — "el jugador es el que tiene que pagar todo. Todo corre a cuenta del jugador y es una manera de cortar un vector de ataque"
- **S3** — "es razonable que el jugador tenga que introducir tanto un poco de RON … y luego del USDT y ya con eso ir pagando los duelos"
- **S4** — "después de eso, por supuesto que simplemente la opción D" (account abstraction con session keys)

## Tasks

| ID | Tarea | Specs | Evidencia |
| --- | --- | --- | --- |
| T1 | ADR-0022 con la decisión: RON fuera del vault, creación permissionless en dos fases, VRF a cargo del jugador, operator solo break-glass, AA | S1, S2, S4 | `docs/adr/0022-player-funded-gas-and-account-abstraction.md` |
| T2 | `ECONOMY.md`: tabla «quién paga qué» sustituye a la de coste operacional del operator | S1, S2 | `docs/product/ECONOMY.md` |
| T3 | `RONIN.md`: el patrocinio pasa a campaña opcional; se documenta AA (4337, 7702) y bundler | S3, S4 | `docs/product/RONIN.md` |
| T4 | `ARCHITECTURE.md`: estado actual vs estado objetivo del flujo de duelo + capa AA | S2, S4 | `docs/product/ARCHITECTURE.md` |
| T5 | `PRE-MAINNET-CHECKLIST.md`: items nuevos (invariante del vault, consentimiento, bundler, RON en UI) | S1, S2 | `docs/product/PRE-MAINNET-CHECKLIST.md` |
| T6 | Índice `docs/README.md` con el ADR nuevo y fechas de verificación | — | `docs/README.md` |
| T7 | Copia del rediseño: «2 firmas en total» → «1 autorización + RON» (pendiente de la implementación) | S3, S4 | `design/cryptoduels-master.pen`, `design/HANDOFF-v2.md` |
| T8 | Spike de Ronin: EntryPoint, bundler y estado real de EIP-7702 | S4 | ADR-0022 §Verificación hecha |
| T9 | ADR-0023: resolución de skill duels sin operator | S1, S2 | `docs/adr/0023-skill-duel-result-claimed-by-winner.md` |
| T10 | Contrato: `settleSkillDuel` con atestación EIP-712 y role gate (slice 1) | S1, S2 | commit `7cc56acf`; `contracts/test/skill-settlement-attestation.test.ts` |
| T11 | Verificación independiente del slice 1 | S1, S2 | `gentle-ai-verify`: PASS, 0 blockers, 1 aviso menor |
| T12 | Aviso del verificador: aserción explícita de firma malformada (`ECDSAInvalidSignature`) | S2 | pendiente |

## Log

**L1** (verbatim) — "Pues realmente con las opciones que me estás comentando, creo que lo más razonable es añadir un espacio donde el jugador no solamente pueda ingresar USDT, sino también pueda ingresar RON. … Nosotros como creadores del proyecto no tenemos que estar pagando RON ni USDT. … Creo que es razonable que el jugador tenga que introducir tanto un poco de RON … y luego del USDT y ya con eso ir pagando los duelos. Y después de eso, por supuesto que simplemente la opción D que comentaste".

**L2** — Corrección del director sobre mi propuesta anterior: el modelo no es «patrocinar el onboarding», es «el jugador paga todo». El patrocinio queda como campaña opcional, nunca como arquitectura.

**L3** — Ajuste aceptado por el director: **el RON no entra al contrato**. Vive en la cuenta del jugador (EOA o smart account). El vault custodia solo USDC. Evita un segundo libro mayor, transferencias nativas en el vault y un honeypot de RON.

**L4** — Cierre documental 2026-10-18: ADR-0022 escrito; ECONOMY, RONIN, ARCHITECTURE y PRE-MAINNET actualizados; índice sincronizado. **No se modificó código ni maquetas** en ese cierre: la copia del rediseño (T7) se actualiza una sola vez, cuando arranque la implementación.

**L5** — Spike del 2026-10-18 (lectura y sondas, sin transacciones de valor):
EntryPoint v0.6/v0.7/v0.8 desplegados en mainnet y Saigon; el endpoint público de
Pimlico responde para la chain 2020; **EIP-7702 descartado** porque Ronin rechaza
la codificación final del tipo `0x04` (`rlp: too few elements for types.SetCodeTx`).
Se implementa 4337 con smart account. ADR-0022 actualizado con la tabla de
resultados.

**L7** — El director rechaza ADR-0023: nada puede quedar pendiente de la firma del perdedor después de entrar al matchmaking. Se escribe ADR-0024 (atestación pre-autorizada, envío permissionless) y el 0023 queda marcado como superseded.

**L8** — Slice 1 implementado (commit `7cc56acf`). El worker entregó primero una versión que verificaba con doble envoltorio `personal_sign` sobre el digest: habría roto la compatibilidad con `signTypedData` (cliente, worker y session keys). Corregido a EIP-712 puro y blindado con un test negativo. 591 tests verdes, `storage:check` intacto. Verificación independiente: PASS, 0 blockers; queda el aviso de añadir la aserción explícita de firma malformada (T12).

**L6** — ADR-0023 escrito: el ganador reclama con la firma del rival y, si no
llega, expiración con reembolso íntegro. `resolveSkillDuel` deja de ser del
operator y deja de confiar en él (hoy no verifica el resultado:
`CryptoDuelsVaultSkill.sol:178-197`).
