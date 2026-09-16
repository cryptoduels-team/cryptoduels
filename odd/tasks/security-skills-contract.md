# ODD — Port del contrato de hallazgos de Cloudflare a las skills de seguridad

## Objetivo

Extraer **solo el delta** del skill `cloudflare/security-audit-skill` (MIT) y **integrarlo en las
skills de seguridad que ya existen**, sin instalar el paquete como skill nueva.

## Restricción que define el alcance

El director descartó la instalación completa porque los validadores del upstream
(`validate-findings.cjs`, `validate-coverage-ledger.cjs`) **fallan cerrada fuera de Linux**:

```
Failed to read findings JSON: OS no-follow and nonblocking input protection is unavailable
```

`readFileWithinLimit()` exige `fs.constants.O_NOFOLLOW` y `O_NONBLOCK`, que valen `0`/`undefined`
en win32, y se niega a leer si no puede garantizarlos (defensa TOCTOU contra symlink/FIFO).
Medido: 46 tests pass, 7 fail (exactamente los que invocan el CLI), 12 skip. Requiere WSL.

→ **Se porta la metodología, no la maquinaria de validación.**

## Fuente auditada

| Dato | Valor |
|---|---|
| Origen | `cloudflare/security-audit-skill` (org real, no fork) |
| Licencia | MIT (Copyright 2025-2026 Cloudflare, Inc.) |
| Commit | `c1c8a8c1` (2026-09-14) |
| Integridad | tarball `sha256 ac0b527b4a588e13566a68b7e3bc15adf17eaccec5ae7c366a016b3898662f2f` |
| Copia local | `/tmp/cf-skill/security-audit-skill-main` (fuera del repo, solo lectura) |

**Auditoría de supply-chain (limpia)**: solo built-ins de Node; cero módulos de red; cero `eval`/
`new Function`/`vm`; cero lecturas de `process.env`/`homedir`/`~/.ssh`/`~/.aws`; cero dependencias
(sin `package.json`); `child_process`/`writeFile`/`rmSync` confinados a los 2 `.test.cjs`.

## Delta real (calculado leyendo ambos lados, no inferido)

Comparado contra `self-security-audit` (que ya tiene triage por severidad, cross-tool dedupe,
12 vectores, 4 invariantes, pre-deploy gate y toolchain mejor y más actualizado que el upstream).

### SÍ se porta — no existe en el repo

| # | Delta | Por qué falta hoy |
|---|---|---|
| 1 | **Taxonomía de veredictos** `confirmed`/`needs_validation`/`rejected` con severidad SOLO en `confirmed` | El triage del repo es severity-first; no separa certeza de prioridad, y no tiene estado para "hipótesis bloqueada por un hecho no visible" |
| 2 | **Test de admisibilidad de 6 campos** (principal de menor confianza, entrada/acción, control pretendido, frontera cruzada, principal/recurso afectado, resultado concreto) | No hay test formal de admisibilidad; el repo tiene vectores y anti-patrones de código, no una puerta de entrada al hallazgo |
| 3 | **Anclas de severidad calibradas + discriminador high/medium** ("¿derrota por completo un control explícito con consecuencias reales, o solo lo debilita?") | El triage del repo tiene ejemplos de una línea, sin anclas ni discriminador |
| 4 | **Prioridad ≠ certeza** (la severidad no puede exceder el impacto demostrado) | Ausente |
| 5 | **Respeto a la visibilidad de fuente**: controles de deploy/proxy/provider son controles reales; si faltan del repo, NO asumir presencia ni ausencia → `needs_validation` con el hecho exacto faltante | El repo **asume** estados en su gap analysis ("Cubierto", "GAP") sin poder ver Vercel/Railway/Ronin RPC/Safe threshold desde el repo |
| 6 | **Evidencia local acotada**: parar en el efecto mínimo; no extender la comprobación a persistencia, post-fallo o material de ocultación | Ausente; relevante porque el repo ejecuta worker y contratos |
| 7 | **El fix más pequeño en el último punto de decisión confiable**; la auditoría describe fixes, no modifica fuente | El repo da mitigaciones, pero no el principio del último punto confiable |
| 8 | **Fingerprint estable del root cause** (sin línea, wave, agente, severidad ni veredicto) | Ausente; el cross-tool dedupe del repo compara por descripción |
| 9 | **Verificación independiente que intenta REFUTAR** cada candidato (verificador fresco por candidato) | El repo tiene dedupe entre herramientas deterministas, no disproof adversarial **en la auditoría**: el procedimiento existe en `bountyforge/references/judging.md` Gate 1, pero `self-security-audit` no lo aplica ni lo referencia |
| 10 | **Afirmación de cobertura**: el ledger es la afirmación; un resumen de arquitectura, un conteo de agentes o la frase "auth revisado" NO son evidencia de cobertura | La tabla "Coverage targets por skill domain" se mide por exit code de herramienta: dice que la herramienta corrió, no qué superficie se miró |
| 11 | **Anti-patrones de reporte** (desviación de checklist presentada como vulnerabilidad; consejo de defense-in-depth sin frontera alcanzable; adivinar comportamiento de provider; resultado en prosa que no se puede deduplicar) | Ausente |

### NO se porta — con justificación

| Descartado | Motivo |
|---|---|
| `.cjs` validators + `report-schema.json` como máquina de validación | Fallan cerrada en Windows (necesitan WSL). La convención se porta; el validador no |
| `coverage_id` con codificación RFC 3986 + tabla de estados exacta + archivo de intentos | Sobre-ingeniería para la escala del repo; su validador es el que no corre. Se porta el **concepto** (estado por unidad), no el encoding |
| `MEMORY-SAFETY-AND-BINARY.md` | No hay código nativo: TypeScript gestionado + Solidity sobre EVM |
| `DESKTOP-MOBILE-AND-LOCAL-IPC.md` | No hay app nativa ni IPC local |
| `CLOUD-AND-DEPLOYMENT.md` (IaaS) | Vercel + Railway son PaaS; no hay IAM/VPC/K8s propios |
| `PROTOCOLS-RPC-AND-MESSAGING.md` (gRPC/protobuf) | El repo usa JSON sobre WebSocket |
| `SUPPLY-CHAIN-AND-RELEASE.md` | Ya cubierto, y con más detalle 2026, por `vulnerability-scanner` + pre-deploy gate |
| Toolchain / versiones del upstream | El del repo es más nuevo y correcto (Slither 0.11.6, Foundry v1.8.1, OZ 5.7.0) |

## Mapeo a skills existentes

| Destino | Cambio |
|---|---|
| `self-security-audit` | **2 referencias nuevas** (`findings-contract.md`, `coverage-claims.md`) + wiring mínimo en `SKILL.md` |
| `bountyforge` | **SIN CAMBIOS** — verificado: su `references/judging.md` ya implementa la refutación (**Gate 1 — Refutation**: "Find the guard that kills the attack", con refutación concreta → REJECTED vs. especulativa → pasa) y ya exige víctima identificable con daño material (**Gate 4 — Impact**). Duplicarlo crearía dos dueños de la misma regla; el contrato apunta a él en lugar de reenseñarlo |

`self-security-audit` es el dueño natural: es la skill de metodología de auditoría y de triage.
No se crea skill nueva, así que no hay solapamiento de triggers ni entradas nuevas en
`update-skills/groups.yaml`.

## Restricciones de implementación

- `self-security-audit/SKILL.md` está en **442 de 500 LoC** → el wiring debe ser mínimo; el
  contenido va en `references/`.
- References en **español** (convención del fichero destino), con el encabezado `# Título — CryptoDuels`.
- `references/rules.yaml` **no se toca**: sus reglas son claims de stack verificables por
  `verify-skills`; este contenido es metodología, no assertion sobre el código.
- Retención de procedencia: se cita el origen MIT, el commit y el motivo de exclusión de los
  validadores, para que un lector futuro no intente ejecutarlos en Windows.

## Tareas

1. `references/findings-contract.md` — veredictos, test de 6 campos, anclas de severidad,
   prioridad≠certeza, visibilidad de fuente, evidencia acotada, fix mínimo, fingerprint,
   refutación independiente, anti-patrones de reporte.
2. `references/coverage-claims.md` — unidad de cobertura, estados, qué NO es evidencia de
   cobertura, y el formato mínimo de la afirmación.
3. Wiring en `SKILL.md`: triage + tabla de coverage + lista de referencias.
4. ~~Puntero de una línea en `bountyforge/references/judging.md`.~~ **Cancelado tras verificar**: ese delta ya está cubierto por los Gates 1 y 4 de `bountyforge`. El contrato lo referencia en su lugar.
5. Verificación: `validate:skills`, `test:skills`, `check:file-size`, `verify-skills` (no debe
   reportar reglas nuevas) y recuento de LoC del SKILL.md.

## Verificación

- [ ] `pnpm run validate:skills` — sin errores nuevos
- [ ] `pnpm run test:skills` — sin regresiones
- [ ] `pnpm run check:file-size` — SKILL.md ≤ 500 LoC, referencias ≤ 400
- [ ] Las rutas citadas en `SKILL.md` existen
- [ ] Ninguna afirmación sobre el código introducida sin regla en `rules.yaml`
