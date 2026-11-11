# Incident Response — clasificación, escalación y catálogo de runbooks

> **Clase: R (recetario)**

Playbook maestro de respuesta a incidentes de CryptoDuels. Este documento es el
punto de entrada: clasifica la severidad, asigna roles, enlaza el runbook
ejecutable por tipo de fallo y define la cadencia de drills. El detalle
ejecutable vive en cada archivo de este directorio.

Formato y reglas para los runbooks individuales: skill `incident-response`
(`.pi/skills/incident-response/SKILL.md`). Ciclo completo alineado con
**NIST SP 800-61 Rev.3 / CSF 2.0** (preparación → detección → respuesta →
recuperación → lessons learned).

## Clasificación de severidad

| Severidad | Definición | Respuesta | Escalación |
|---|---|---|---|
| **SEV1** | Fondos en riesgo o perdiéndose (double payout, USDC bloqueado, ganador incorrecto pagado) | Inmediata; congelar matchmaking vía `pause()` si la divergencia se propaga; el operador deja de enviar txs | Owner inmediatamente; acciones on-chain requieren multisig (`gnosis-safe-multisig`) |
| **SEV2** | Flujo degradado (matchmaking parado, depósitos no acreditados, auth WS caída) | En 30 min; seguir el runbook correspondiente; status page honesta | Owner + backup maintainer |
| **SEV3** | Cosmético/no bloqueante (glitch UI, leaderboard desactualizado) | Siguiente día laborable; trackear como issue | Solo issue tracker |

**Regla de triage**: ante la duda, caer al lado severo. Descubrir después que
"no era nada" es sano; subestimar y dejar correr es lo peor que puede pasar.

## Roles (definidos por rol, no por persona)

| Rol | Quién | Facultad preotorgada |
|---|---|---|
| **Incident Commander (IC)** | Owner por defecto; si no responde en 5 min, backup maintainer | Decide severidad, orden de mitigación, y aprueba cada escritura on-chain del runbook |
| **Responde técnico** | Guardia de turno | Ejecuta pasos de runbook secos (diagnóstico, verificación, logs) |
| **Escriba (scribe)** | Quien detecta primero (si distinto del IC) | Mantiene la línea de tiempo UTC del postmortem desde el minuto 0 |

Una persona puede cubrir varios roles; lo prohibido es que un SEV1 arranque sin
alguien decidida a mandar y alguien anotando. **Nunca improvisar escrituras
on-chain bajo presión**: toda acción SEV1 sale de un paso de runbook o de una
decisión explícita del owner, registrada.

## Primeros 5 minutos (SEV1/SEV2)

1. **Triage**: ¿fondos en riesgo? → SEV1. Clasificar y anunciar severidad.
2. **Nombrar IC** (si no eres tú) y empezar la línea de tiempo (hora UTC, evento, fuente).
3. **Abrir el runbook** de la tabla de abajo — no improvisar.
4. **Contener primero**: radio de impacto → pausar entrada → después diagnosticar.
5. **Comunicar**: anuncio inicial en el canal de status con qué deben hacer los jugadores.

## Detección y observabilidad

- **Worker (Railway)**: logs JSON a stdout → Axiom OTLP (retención 30 días, verificado 2026-10-08). Queries: `['cryptoduels-worker'] | where attributes.action == "..."` — ver `log-shipping-axiom.md`. Live tail: `railway logs --service worker --tail N`.
- **Web (Vercel)**: Runtime Logs, retención **1 hora** (sin drain — gap conocido). Si el incidente es web, capturar logs ya.
- **Alertas**: ninguna SEV1 depende de alerta programada hoy — la detección puede ser manual (reporte de usuario, observación propia). Cada detección cuenta con su `## Detección` en el runbook.
- **On-chain**: `totalEscrow` / `accumulatedFees` (estafa o drift), eventos `DuelCreated` vs `DuelResolved`.

## Catálogo de runbooks

### Playbooks de incidente (ejecutables, fund-touching)

| Runbook | Escenario | Severidad | Última prueba |
|---|---|---|---|
| [mass-cancel.md](mass-cancel.md) | Cancelación masiva / incidente sistémico | SEV1 | 2026-08-31 (tabletop) |
| [operator-wallet-down.md](operator-wallet-down.md) | Wallet del operador caída/agotada/comprometida | SEV2 (SEV1 si tx de fondos atascada) | 2026-08-31 (tabletop) |
| [vrf-callback-stuck.md](vrf-callback-stuck.md) | Callback VRF atascado | SEV2 (SEV1 sistémico) | 2026-08-31 (tabletop) |
| [vrf-coordinator-mismatch.md](vrf-coordinator-mismatch.md) | Coordinador VRF desalineado: el worker no arranca o deja de firmar | SEV1 (arranque) / SEV2 (firma pausada) | — (sin prueba registrada) |
| [duel-expiration.md](duel-expiration.md) | Duelo que nunca se resuelve → refund permissionless | SEV2/SEV3 | — (sin prueba registrada) |
| [SAFE-RUNBOOK.md](../product/SAFE-RUNBOOK.md) | Emergencias de la multisig Safe (owner comprometido, upgrade malicioso) | SEV1 | — (sin prueba registrada) |

### Procedimientos operativos (no son incidentes)

| Runbook | Cuándo | Última prueba |
|---|---|---|
| [bot-consent-flip.md](bot-consent-flip.md) | Flipear `BOT_CONSENT_ENABLED=true` en producción (Property #8) | 2026-08-04 |
| [engine-detection-calibration.md](engine-detection-calibration.md) | Salir del shadow mode de detección de motores | — (sin prueba registrada) |
| [stockfish-provisioning.md](stockfish-provisioning.md) | Provision/upgrade del binary de Stockfish | — (sin prueba registrada) |
| [qa-saigon-railway-setup.md](qa-saigon-railway-setup.md) | Setup de QA en Saigon (worker + bot) | 2026-08-24 |

### Referencia y configuración

| Documento | Cubre |
|---|---|
| [logging-and-log-querying.md](logging-and-log-querying.md) | Dónde viven los logs y cómo consultarlos |
| [log-shipping-axiom.md](log-shipping-axiom.md) | Envío de logs worker → Axiom (OTLP) |
| [performance-measurement.md](performance-measurement.md) | Medir p95 antes/después: trazas, métricas, SLOWLOG y calibración de k6 |
| [railway-sealed-variables.md](railway-sealed-variables.md) | Qué variables de Railway van sealed y por qué |
| [ci-runners.md](ci-runners.md) | Política de runners de CI (schedule-only) |
| [ci-exit-code-channel.md](ci-exit-code-channel.md) | Registro del defecto de exit codes + canary (estado: defecto resuelto, ver header) |

### Históricos / retirados

| Documento | Estado |
|---|---|
| [wsl-setup.md](wsl-setup.md) | **RETIRED (2026-09-28)** — WSL y runners self-hosted eliminados. Solo valor histórico. |

### Plantilla

| Documento | Uso |
|---|---|
| [postmortem-template.md](postmortem-template.md) | Postmortem blameless — obligatorio ≤48h para todo incidente que toque fondos (SEV1/SEV2) |

## Cadencia de drills (tabletop)

Sin práctica, un runbook es una hipótesis. Cadencia comprometida:

- **Fund runbooks** (mass-cancel, operator-wallet-down, vrf-callback-stuck, vrf-coordinator-mismatch, SAFE-RUNBOOK): **mensual pre-mainnet**, trimestral post-mainnet. Rotar cuál se ejercita; siempre empezar por su sección de detección (¿la reconoceríamos hoy?).
- **Procedimientos operativos**: al ejecutarlos de verdad cuentan como prueba; si pasan 90 días sin uso real, tabletop.
- Registrar cada prueba en la línea "Última prueba" del runbook con fecha y tipo (tabletop / real / dry-run).

## Después del incidente

1. **Postmortem ≤48h** si tocó fondos: `postmortem-template.md`. Captura **MTTD** (detección → primera alerta) y **MTTR** (inicio → mitigado) en la línea de tiempo.
2. **Actualizar el runbook** que se usó (pasos desactualizados, comandos rotos) mientras el dolor está fresco.
3. **Hooks regulatorios**: si hubo vulneración RGPD (72h) o vulnerabilidad CRA explotada activamente, clasificarlo *dentro* del postmortem — ver `docs/compliance.md` R5/C5.
4. Cerrar las acciones del postmortem con owner y fecha; "ser más cuidadosos" no es acción.
