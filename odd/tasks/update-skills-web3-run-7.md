# update-skills web3 — run 7 (2026-10-13)

Source of truth: `.pi/automations/update-skills-web3.md` (6 fases, deep refresh semanal del grupo `web3`).
Branch: `cryptoduels-team/auto-a-skills-web3-run-7-20261013T0611`.
Contexto: 91 commits en los 7 días previos → precondition cumplida; grupo `web3` = 7 skills.

## Tasks

- [x] **Fase 0 — precondition + lectura de contexto.** Capa 1 (Context Reader) devolvió el resumen de proyecto de 500 palabras; `groups.yaml` válido, 7 skills en `web3`.
  Evidencia: despacho `gentle-ai-context-reader`; salida usada para las familias de investigación.
- [x] **Fase 1 — research por familia (4 researchers en paralelo).** Familias: `wallet-web3-stack`, `keyless-wallet-rns`, `siwe-auth`, `ws-react-client`. MCP Context7 sustituye a la API de Context7 (no `CONTEXT7_API_KEY`), mismo límite de 3 llamadas por pregunta.
  Evidencia: 4 deltas recibidos, todos con URL primaria por claim.
- [x] **Fase 2 — updaters en lotes de 4 (7 skills).** Lote A = frontend-web3, game-result-verification, rns-integration, ronin-waypoint-integration; lote B = siwe-authentication, usdc-erc20-approval-flows, websocket-client-react. Superficies de edición restringidas al directorio de cada skill + `AGENTS.md`.
  Evidencia: scores 75/100 (frontend-web3, game-result-verification, websocket-client-react), 85 (usdc), 90 (rns, siwe), 100 (ronin-waypoint).
- [x] **Fase 3 — normalización de consistencia.** Fixer delegado: viem `2.57.3 → 2.57.5`, TanStack Query `5.104.1 → 5.104.2`, fecha rns `2026-10-14 → 2026-10-13`; 13 sustituciones en 5 archivos.
- [x] **Fase 4 — consolidación + umbral de abort.** 7 actualizadas, 0 fallidas, 0 omitidas, 0 al día. Umbral (>5 fallos) no alcanzado.
- [x] **Fase 5 — gates + deuda preexistente.** `skill-sync --check` in sync; `validate:skills` fallaba por `group-orphan` introducido en #1462 → asignadas `agent-harness-construction` → `tooling` y `latency-critical-systems` → `backend` según su propio frontmatter `scope`. Gates finales: `validate:skills` 0, `test:skills` 0, `check:rules:gate` 0, `biome check scripts/skills skills` 0.
- [x] **Fase 6 — verify-skills + reporte versionado.** 2 verify-agents read-only (porción A = 4 skills, B = 3): 92 reglas, 0 violations, 0 drift, 3 NOT_IMPL adjudicadas una a una. Reporte: `.pi/automations/verify-reports/verify-web3.md`.
- [x] **Cierre — revisión nativa + delivery.** 3 candidatos revisados y aprobados (ver abajo), push y PR.

## Work-unit commits (evidencia)

| SHA | Tipo | Qué |
|---|---|---|
| `8a1ea48f` | `chore(skills)` | Refresh de las 7 skills del grupo + `groups.yaml` + reporte de verificación (18 archivos, 237+/181−) |
| `6785d421` | `fix(skills)` | Falso claim de `@sky-mavis/tanto-widget` 0.0.6 en npm → `latest` real 0.0.5 |
| `12336fd9` | `fix(skills)` | Fecha real de viem 2.57.5 (2026-10-12) en 6 sitios + cierre de fila de tabla, newline final y token corrupto |
| `6bfadfe9` | `docs(pi)` | Registro de la tercera corrida de revisión nativa en el reporte |

## Native review (RDD on)

| Ronda | Lineage | Candidato | Outcome |
|---|---|---|---|
| 1 | `review-3978c334c8c09ea6` | `8a1ea48f` | approved, 18 hallazgos informational; 1 error factual → `6785d421` |
| 2 | `review-6ad934d92e6f8c51` | `6785d421` | approved, 20 informational; errores de fecha viem → `12336fd9` |
| 3 | `review-58b45d0ac0b1a1bd` | `12336fd9` | approved, 11 informational, sin errores factuales de versión restantes |

Cada `approved` se acusó recibo exactamente (autoridad consumida). En la ronda 2 la captura del lente `review-reliability` fue rechazada en admisión (`evidence_path_out_of_scope`); STATUS reofreció ese único slot y la captura reintentada se admitió sin consumir el slot. `docs(pi)` (`6bfadfe9`) se clasificó `passive` con `reviewDue: false`: readback estructural como verificación completa.

## Follow-ups no bloqueantes (dejan el branch cerrado)

- [ ] `rns-integration/SKILL.md:296`/`:312`: atribución del breaking 2.57.x y veredicto de bump (`^2.56.7` vs `^2.57.0`) en aparente conflicto con `usdc` §1.5.4 — unificar el criterio en el próximo run.
- [ ] `game-result-verification`: tensión en `SKILL.md:136` con la nota de deprecación de Waypoint; `references/hook-implementation.md:55`/`:57-62` estado del polling terminal sin aviso explícito.
- [ ] `usdc-erc20-approval-flows`: errata `patrion` en `:193`; claims de código en `:190-196` sin `path:line`.
- [ ] `frontend-web3/SKILL.md:51-52` deprecación cruzada de TanStack; `references/rules.yaml:71-73` semántica de la regla retargeteada.
- [ ] `rns-input-resolution`: NOT_IMPL genuino — el componente `RnsAddressInput` aún no existe (trabajo de UI futuro, no de documentación).
- [ ] Deuda estructural de `groups.yaml`: el invariante de no-solapamiento no lo aplica ningún gate; hay 20 overlap WARN preexistentes que la corrección de `group-orphan` aumenta en 2. Decisión pendiente: gate de disjunción o relax formal del invariante.

## Notas de entorno (para el próximo run)

- `contracts/generated/**` está gitignored: en un worktree limpio el gate de pre-push `type-check` falla con TS2307 hasta ejecutar `hardhat compile`.
- El stash es compartido entre worktrees del mismo clone: nunca `git stash pop` a ciegas (aquí aplicó un WIP ajeno de `fix/review-advisories`, recuperado con reset a HEAD; la entrada sigue en `stash@{0}`).
- `npm` está bloqueado por `hooks-guard`; usar `pnpm`.
