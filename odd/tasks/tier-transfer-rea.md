# Traspaso REA → CryptoDuels: Tiers 2-4 (settlement skill, decisiones de producto, bloqueos externos)

> 2026-12-05 · Documento de traspaso del programa completo (T0-T4). T0 y T1 están
> **implementados y commiteados** en esta sesión (ver commits al final). Este
> documento cubre lo que sigue: qué queda, quién lo decide, y el mapa de
> bloqueos externos. Fuente de evidencia: `rea-research/` (roadmap R1-R22
> completo, 43 estudios, 60+ patrones, cada estatua con snapshot SHA + gate).

## Estado del traspaso al cierre de sesión

| Tier | Alcance | Estado | Evidencia |
|---|---|---|---|
| T0.1 | Keeper como servicio Railway dedicado (ADR-0042) | **HECHO** (repo-side — falta `railway config apply` del director) | commit feat(worker) + `docs/runbooks/keeper-service.md` |
| T0.2 | B7 repo-side: suelo absoluto break-glass + 9 tests | **HECHO** (falta crear monitor en consola Axiom) | `apps/worker/src/operator/break-glass-gate.ts` |
| T0.3 | forge fmt gate (local + cron 4 días, sin minutos nuevos) | **HECHO** | `scripts/check-forge-fmt.mjs` + baseline 39 |
| T1 | Colusión: detector P-BW + reporte P-BX (ADR-0043) | **HECHO** | `collusion-detector.ts` / `collusion-report.ts` / wiring ambas colas; 3 filas de SECURITY.md §Colusión mitigan |
| T2 | Settlement de skill duels (A22 del gate) | **PENDING — spéc abajo** | `settleSkillDuel` existe con 13 tests; falta cliente+worker |
| T3 | Decisiones de producto con ADR-input listo | **PENDING — tabla abajo** | cada fila ya con estudio citado |
| T4 | Bloqueos externos con calendario | **PENDING — tabla abajo** | auditoría, multisig, legal |

## T2 — Settlement de skill duels (el próximo feature ODD grande)

La pieza on-chain existe (A22: `settleSkillDuel` en `CryptoDuelsVaultSkill.sol`
con 13 tests); falta el cliente y el worker. Las lecciones REA que aplican
directo (todas verificadas en vivo):

1. **P-B (Cambria, R1)** — el árbitro/juez como firmante del resultado, mismo
   patrón de confianza que nuestro atestador, verificado on-chain en la misma
   cadena. Estudio: `studies/duel-lifecycle/cambria-duel-arena.md` (gate jueces
   2 rondas).
2. **R6 Skillz 10-K** — la estructura de torneo/skill respalda arquitectura
   por-tier con atestación; el settlement es la parte con más distancia
   regulatoria (habilidad vs azar).
3. **ADR-0033** settle ladder — el skill path se integra como segunda rama de
   la escalera existente (VRF → blockhash → attestación), no como flujo
   paralelo.
4. **P-BX** — cuando exista el flujo de skill, la revisión cruzada aplica a
   su atestación: ninguna atestación de 1 agente.

**Spec de arranque (cuando se abra el feature ODD)**: `settleSkillDuel`
wired en el worker vía `SettlementController` (existe:
`apps/worker/src/config/settlement.ts`), cliente con `handleSettleReport`
(existe: `apps/worker/src/ws/commands/settle.ts`), y el hook de
collusion-check (T1) como señal de SOLO-REVISAR, nunca de bloqueo del
settlement (regla 5: el detector es telemetría).

## T3 — Decisiones de producto (cada una con su ADR-input listo)

| # | Decisión | Dónde está el estudio | Acción cuando decidas |
|---|---|---|---|
| 1 | **P-A handshake-deposit + acceptance** (el duelo nace de handshake persistente, no fire-and-forget) | `cambria-duel-arena.md` §P-A (R1), `platform-map.md` Rollbit | ADR-0044 + feature en WS saga; nota: ADR-0040 (ventana 90 s) ya dio el primer paso |
| 2 | **P-BL fee cap por tier** (escala póker: cap-en-BB, % plano no) | `poker-rake-tier-economy.md` (R18) | tabla en `ECONOMY.md` + `MAX_FEE_BPS` en contrato; cambio menor, gate pronto |
| 3 | **AOF en Railway** (ventana 60s→1s, con el procedimiento seguro del runbook) | `redis-loss.md` §4.1 + R21.5 (redis.io snapshot) | decisión: CONFIG SET en caliente → merge → persistir flag (NUNCA `--appendonly yes` desde cero) |
| 4 | **Sentry Crons** (complemento alerta-push del OTLP propio) | `platform-ops-map.md` §2 (R21) | elegir mantener solo OTLP+Pino+Axiom, o integrar Sentry como capa de push |
| 5 | **forge fmt estilo global** (Allman actual vs K&R de forge) | R21.3 (CI oficial de Foundry) | si director elige K&R: `forge fmt` + borrar baseline + cerrar ADR-input |
| 6 | **PostHog analytítica** (solo con VISION §5/§6 resuelta) | `platform-ops-map.md` §7 (R21) | decisión: mandar behaviour a un tercero behavior en un tercero, o no-track (hoy el repo no manda nada) |
| 7 | **Chess.com/Arkham residuales** (remain sin atribución) | R21.1 residuales | si algún día importan, re-verificar con round REA propio |
| 8 | **Mapa de ensamblaje**: ¿docs/product o skill? | `assembly-kit-map.md` (R22) | si el mapa alimenta el plan, decidir su home en `docs/product/` |

## T4 — Bloqueos externos (calendario, no código)

| # | Bloqueo | Qué falta | Quién | Cuándo |
|---|---|---|---|---|
| 1 | **A1 auditoría externa** | elegir firma + scope | director | Fase 2 gate; REA dejó la lista corta de firmas que auditan gambling-DeFi en producción (Azuro: 11 informes verificados en `bunkers-security-maps.md` §1) |
| 2 | **B1/B2 Safe como owner** | `railway-style` Safe + Protocol Kit (R20.2 ya verificó Safe en Ronin v1.3.0 sin tx-service) | director (multisig = decisión de goods) | PRs contra fases |
| 3 | **C1-C4 legal** | Términos, privacidad, aviso no-casino, jurisdicción | abogado | Fase 3; el patrón (attestation + anti-VPN + geoblocking) está capturado pero la selección de países es del abogado |
| 4 | **B21/B22 ERC-4337** | API key Pimlico con SLA + userOp real de prueba | director/hosting | Fase 3 |
| 5 | **Railway keeper apply** | `railway config plan` + `railway config apply` (T0.1 ya dejó el IaC listo) | director | próxima ventana de deploy de infra |
| 6 | **Axiom monitors apply** | crear los 2 monitores nuevos del spec (`operator-break-glass-low`, `collusion-report`) | director (consola o `scripts/sync-axiom-monitors.mjs --apply`) | tras el próximo deploy del worker que emita los 2 actions nuevos |

## Qué NO se está haciendo de propósito (anti-scope del traspaso)

- **Nada de lila copiado a apps/**: AGPL obliga a open-source el derivado
  (`assembly-kit-map.md` §2.2, NOTA NORMATIVA). El gate de hooks queda para el
  día real de copia — hoy la nota normativa basta (regla Ponytail).
- **FlipDuel como estatua de settlement**: su `Math.random()` en cliente es el
  anti-patrón P-N — el mapa la deja como referencia de Ciclo VISIBLE, nunca de
  resultado.
- **Defender de OpenZeppelin**: retirado oficialmente en 2026-07-01 (R20.6);
  el keeper propio corriendo como servicio dedicado (T0.1) es el reemplazo.
- **Ban automático por colusión**: prohibido por ADR-0043 — el detector emite
  evidencia; la escalera humana decide. Un falso ban es el único daño
  irreversible aquí y P-BX existe para evitarlo.

## Commits de esta sesión (r1 → familia)

- `feat(repo): feature doc collusion-detection` — odd/tasks (T1 specs)
- `feat(contracts): forge fmt gate en local + cron existente` + `fix(hooks)` — T0.3
- `feat(worker): keeper como segundo servicio Railway` + `feat(worker): keeper IaC y wiring` — T0.1 + ADR-0042
- `feat(worker): suelo absoluto de break-glass` — T0.2/B7 + alerta Axiom nueva
- `feat(worker): detector de colusión P-BW + reporte P-BX` — T1 + ADR-0043 + runbook

Cada uno con sus tests (46 files / 386 tests del paquete worker en verde),
suite alert-contract y test:hooks en verde, docs/README + índice sincronizado
por el doc-classifier gate del repo.
