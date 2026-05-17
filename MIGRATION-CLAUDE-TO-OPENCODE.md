# Diseño multi-agente: Claude Code + OpenCode/OMO + NaN

**Estado:** Borrador v3 tras decisiones D1-D6 cerradas (D4 = OMO).
**Autor:** Equipo CryptoDuels.
**Fecha:** 2026-05-17.
**Objetivo:** Que CryptoDuels se desarrolle con la misma disciplina y resultado en Claude Code y OpenCode + NaN (vía oh-my-openagent), aprovechando la compat layer de OMO con Claude Code para minimizar reescritura. P4 (multi-agente perpetuo) se mantiene como aspiración a futuro — si llega un tercer agente, se reevalúa.

---

## 1. Resumen ejecutivo

El **código del producto** (`apps/`, `contracts/`, `packages/`) ya es agnóstico al agente IA: se compila, testea y deploya con `pnpm`, `hardhat`, `turbo`. Lo que está acoplado a Claude Code es la **capa de disciplina de desarrollo**: ~95 skills, 30+ hooks bash, slash commands (`/sdd-*`, `/enforce-skills`, `/enterprise-review`), output style y settings de permisos.

La estrategia adoptada (D4 = OMO) es **instalar `oh-my-openagent` en OpenCode y aprovechar su compat layer con Claude Code** — los hooks, skills, slash commands y MCPs existentes en `.claude/` deberían funcionar en OpenCode sin reescritura. Esto reduce el plan de 16 PRs a ~10 y de 10 días a ~7-8.

**Tradeoff aceptado por el director**: OMO viola P4 (multi-agente perpetuo) porque es plugin de OpenCode. Si en el futuro entra un tercer agente (Pi, Hermes, Codex CLI), habrá que reevaluar. Se prioriza velocidad de migración sobre portabilidad universal.

**Plan B**: si OMO no cumple su compat declarada en la fase de validación empírica (Fase 2.5), se vuelve al plan from-scratch documentado en Apéndice D.

**Criterio de éxito:** una misma tarea (añadir un juego, arreglar un bug) produce PRs cualitativamente equivalentes ejecutada en Claude Code o en OpenCode + OMO + NaN. Las reglas, los hooks y la estructura del PR son indistinguibles entre agentes.

## 1.5. Principios y su cumplimiento con OMO

Cuatro reglas que rigen las decisiones del plan, con análisis honesto de cómo OMO se relaciona con cada una:

| # | Regla | Cumplimiento con OMO |
|---|---|---|
| P1 | **Source of truth única, agnóstica.** Las reglas técnicas y de estilo viven SOLO en `AGENTS.md` (estándar abierto que leen todos los agentes serios). | **CUMPLIDO**. OMO también lee `AGENTS.md` (es plugin de OpenCode, que ya lo lee nativamente). Reglas en una sola ubicación. |
| P2 | **Lógica de guardrails en path neutral.** Los `.sh` que implementan las reglas viven en una ubicación canónica reutilizable. | **CUMPLIDO**. OMO consume `.claude/hooks/*.sh` directamente vía su compat layer (`executeHttpHook` y `dispatchHook` que mimican Claude Code). Sin duplicación de código. |
| P3 | **Skills como artefactos compartidos.** Las skills viven canónicamente en un solo path y se sincronizan a otros formatos cuando hace falta. | **CUMPLIDO**. OMO declara compat directa con `.claude/skills/*/SKILL.md` — sin sync script necesario. Si la compat falla en algún caso edge, el sync script del plan B aplica. |
| P4 | **Cambio de agente = cambio de configuración, no de codebase.** | **PARCIALMENTE CUMPLIDO — tradeoff aceptado**. OMO es plugin específico de OpenCode. Para un tercer agente (Pi, Hermes, Codex CLI) habría que evaluar si tiene su propio "OMO equivalente" o si toca implementar from-scratch. La disciplina sigue viviendo en `.claude/`, así que el coste de añadir un tercer agente es mayor que con plugin propio pero menor que reescribir desde cero. |

Estos cuatro principios son el corazón del diseño. P1-P3 se cumplen al 100% con OMO. P4 se posterga conscientemente: el director acepta atarse a OpenCode mientras esa sea su elección, sabiendo que un cambio futuro requerirá reevaluación.

---

## 2. Criterios de paridad

Cuando el plan se complete, ambos agentes (Claude Code Y OpenCode + NaN) deben cumplir **todos** estos puntos para considerarse paridad multi-agente:

| # | Criterio | Verificable mediante |
|---|---|---|
| C1 | OpenCode usa NaN (qwen3.6, gemma4) como provider; modelo concreto es configurable | `/models` lista NaN, sesión real consume créditos NaN |
| C2 | Ambos agentes cargan reglas de `AGENTS.md` (único source-of-truth) | `AGENTS.md` es el único archivo con reglas. Verificar comportamiento (idioma código en inglés, screaming architecture, USDC BigInt) en ambos |
| C3 | Los hooks de protección (`pnpm-enforcement`, `casino-terminology-guard`, `console-log-guard`, `hex-literal-detector`, `main-branch-guard`, `unlimited-approval-guard`, `randomness-source-guard`) bloquean en ambos agentes | Provocar cada violación intencional en Claude Code y en OpenCode → ambos bloquean |
| C4 | Hooks de pre-commit (security-audit, conventional-commit-check, biome-lint, todo-fixme-guard) corren ANTES de cada `git commit` en ambos | `git commit` con violación deliberada falla en ambos |
| C5 | Slash commands críticos disponibles en ambos: `/sdd-new`, `/sdd-apply`, `/sdd-verify`, `/enforce-skills`, `/enterprise-review`, `/ship` | Invocar cada uno produce comportamiento equivalente |
| C6 | **TODAS** las skills (~95) cargables y auto-invocables según contexto en ambos | Conteo idéntico de skills; tarea en cada dominio invoca skills correctas |
| C7 | Engram operativo en ambos (memoria persistente compartida) | `mem_search` y `mem_save` funcionan en ambos; las memorias guardadas en uno se leen en el otro |
| C8 | MCPs adicionales operativos: Playwright, Semgrep, Context7, agent-browser | Cada MCP responde en ambos |
| C9 | Output respeta estilo `cryptoduels` (español RAE, sin emojis, tablas, conciso) en ambos | Inspección visual de 3 sesiones en cada agente |
| C10 | Una misma tarea ejecutada en ambos agentes produce PRs cualitativamente equivalentes | PR comparativo en `MIGRATION-RETRO.md` |
| C11 | **Principio P4 cumplido**: añadir un tercer agente futuro requiere SOLO crear `<agente>/...` y un sync script — ningún archivo del producto cambia | Test conceptual: simular "añadir Codex CLI" sobre papel y verificar que el delta es solo aditivo |

---

## 3. Diagnóstico actual

Inventario de lo que existe hoy y su destino en OpenCode:

| Componente | Estado actual | Atado a Claude Code | Destino OpenCode |
|---|---|---|---|
| `apps/`, `contracts/`, `packages/` | Funcional | NO | Sin cambios — funciona idéntico |
| `AGENTS.md` | Existe, ~400 líneas, reglas técnicas | NO (estándar abierto) | **Source of truth final** — añadir reglas de estilo de `output-styles/cryptoduels.md` |
| `CLAUDE.md` (raíz proyecto) | Existe, ~50 líneas, duplica reglas | SÍ (formato) | **Reducir a puntero**: "Las reglas viven en AGENTS.md" |
| `CLAUDE.local.md` | Preferencias personales del director | SÍ (formato) | Mantener como `AGENTS.local.md` o `.opencode/AGENTS.md` (gitignored) |
| `.claude/skills/` (~95 skills) | Auto-loaded vía AGENTS.md | Formato Claude Code | **Portar TODAS** a `.opencode/skills/` (formato similar pero distinto) — auditar duplicados/obsoletos en el proceso, pero el conjunto completo migra |
| `.claude/settings.json` permisos | `allow`/`deny` granular por Bash | SÍ (formato exclusivo) | OpenCode usa otro modelo (permisos vía plugin) — **descartar**, usar permisos por defecto + plugin de guardrails |
| `.claude/settings.json` hooks (`PreToolUse`, `PostToolUse`, etc.) | Invoca scripts `.sh` con conditionals `if: "Bash(git commit *)"` | SÍ (formato + matchers) | **Plugin TypeScript** `.opencode/plugins/cryptoduels-guardrails.ts` que delega a los `.sh` actuales |
| `.claude/hooks/*.sh` (30+ scripts) | Bash agnóstico | NO (son shell puro) | **Reutilizables tal cual** desde el plugin TS |
| `.codex/` (Codex CLI port parcial) | Ya existe, hooks portados | Codex CLI | Útil como referencia — Codex usa formato similar a Claude pero NO igual a OpenCode |
| `.claude/output-styles/cryptoduels.md` | Estilo de respuesta (español, tablas, no emojis) | SÍ (concepto) | OpenCode NO tiene output styles — **embebir reglas en AGENTS.md** sección "Tone" |
| `.claude/statusline.sh` | Statusline del TUI | SÍ (concepto) | OpenCode no es customizable — descartar |
| Slash commands (`/sdd-*`, `/enforce-skills`, `/enterprise-review`, `/ship`) | Markdown con instrucciones complejas | SÍ (formato) | Portar a `.opencode/commands/*.md` con frontmatter OpenCode |
| Hookify rules (`.local.md`) | Plugin Claude Code | SÍ (concepto exclusivo) | No tiene equivalente — los guardrails van en el plugin TS |
| Engram (MCP) | Memoria persistente | NO (es MCP estándar) | Funciona idéntico — solo configurar en `opencode.json` |
| Playwright, Semgrep, Context7, agent-browser (MCP) | Funcionales | NO (MCPs estándar) | Configurar en `opencode.json` |
| Git hooks (`.husky/` o `.git/hooks/`) | NO existen actualmente | — | **Plan B importante**: mover hooks de pre-commit ahí para que corran independientes del agente |

---

## 4. Plan en 4 fases

Cada fase tiene entregables y validación. **No avanzar a la siguiente sin validar la actual.**

### Fase 1 — Consolidación de source-of-truth (Semana 1, días 1-2)

**Objetivo:** Aplicar P1-P3 — `AGENTS.md` única fuente de reglas; `.claude/hooks/` y `.claude/skills/` reconocidos como ubicación canónica del proyecto (no "de Claude Code").

| Tarea | Detalle | Validación |
|---|---|---|
| 1.1 | Auditar `AGENTS.md` vs `CLAUDE.md` — listar reglas duplicadas y únicas en cada uno | Output: lista exhaustiva |
| 1.2 | Mover a `AGENTS.md` toda regla técnica/persona/estilo que esté solo en `CLAUDE.md` | `diff` antes/después |
| 1.3 | Añadir a `AGENTS.md` la sección `## Output Style` con las reglas de `output-styles/cryptoduels.md` (español RAE, tablas, sin emojis, max 3 frases) | Revisión visual |
| 1.4 | Reducir `CLAUDE.md` a puntero (≤10 líneas): `"# CLAUDE.md — Las reglas técnicas, de estilo y de persona viven en AGENTS.md. Este archivo se mantiene SOLO por compat con Claude Code (que lee CLAUDE.md como fallback de AGENTS.md)."` | Verificar que Claude Code sigue funcionando |
| 1.5 | Crear `AGENTS.local.md` (gitignored) con el contenido de `CLAUDE.local.md` actual. Mantener también `CLAUDE.local.md` por inercia compat | `git status` confirma gitignore para ambos |
| 1.6 | Documentar en `AGENTS.md` (nueva sección `## Repository conventions`) que `.claude/hooks/` y `.claude/skills/` son **ubicación canónica del proyecto, no atada a Claude Code**. Cualquier agente puede consumirlos directamente o vía script de sync | Sección presente |
| 1.7 | Auditar `.claude/skills/` exhaustivamente: (a) detectar duplicados/obsoletos para limpiar antes de sincronizar, (b) inventariar el formato de frontmatter actual, (c) identificar las que tienen `references/`, `scripts/`, `checklists/`, `evals/` (estructuras anidadas que el sync debe preservar) | Lista completa con tags: `keep`, `merge`, `obsolete` |
| 1.8 | Crear `tools/README.md` documentando la convención multi-agente (P1-P4) y la ubicación de los scripts de sync (que se crearán en Fase 3) | README presente |

**Entregable:** PR `chore/consolidate-agents-md` con `AGENTS.md` autoritativo, `CLAUDE.md` y `CLAUDE.local.md` reducidos a punteros, `AGENTS.local.md` creado, y `tools/README.md` documentando la convención multi-agente.

**Validación:** Abrir Claude Code después del cambio y confirmar que sigue comportándose igual. Test: pedir "¿Qué reglas aplico a Solidity?" — debe responder reglas de `AGENTS.md`.

---

### Fase 2 — Setup OpenCode + NaN + OMO (Semana 1, día 3)

**Objetivo:** OpenCode arranca, instala OMO, conecta a NaN, MCPs operativos, y **valida empíricamente** la compat declarada de OMO con Claude Code.

| Tarea | Detalle | Validación |
|---|---|---|
| 2.1 | Instalar OpenCode globalmente vía pnpm: `pnpm add -g opencode-ai` | `opencode --version` responde |
| 2.2 | Crear `opencode.json` en raíz con provider NaN configurado (ver Apéndice A) | `opencode` arranca sin errores |
| 2.3 | Crear `.env.local` con `NAN_API_KEY` y añadir a `.gitignore` | `git status` confirma no trackeado |
| 2.4 | Instalar OMO: `bun install -g oh-my-opencode` (o lo que indique la doc oficial en mayo 2026) | `bunx oh-my-opencode doctor` reporta OK |
| 2.5 | **Validación empírica de compat OMO ↔ Claude Code (decision gate)**. Ejecutar batería de tests sin escribir nada nuevo, solo apuntando OMO a `.claude/` existente: ver checklist en sección 4.bis | Score: 8/10 tests pasan → continuar con OMO. <8/10 → FALLBACK a plan B (Apéndice D, plugin from-scratch) |
| 2.6 | Configurar MCPs (Engram, Playwright, Semgrep, Context7, agent-browser) en `opencode.json` | Cada `mcp__*` tool responde en sesión real |
| 2.7 | Verificar que OpenCode + OMO leen `AGENTS.md`: pedir "¿Qué convenciones de naming aplicas a TypeScript?" | Respuesta refleja reglas de AGENTS.md |
| 2.8 | Verificar lectura de NaN: pedir tarea trivial ("Lee `package.json` y lista deps principales") y comprobar que el modelo respondiendo es qwen3.6 o gemma4 | Respuesta correcta + log de OMO indica modelo NaN |

**Entregable:** OpenCode + OMO + NaN operativos. Compat con `.claude/` validada empíricamente (decision gate pasado).

**Validación:** Sesión real de 15 minutos con tarea pequeña (revisión de un test) — sin errores de tooling.

---

### Fase 2.bis — Checklist de validación empírica de OMO

Ejecutar ANTES de invertir tiempo en Fase 3. Si <8/10 puntos pasan, FALLBACK al plan B.

| # | Test | Cómo validar | Pasa si |
|---|---|---|---|
| V1 | OMO ejecuta hook `.sh` de `.claude/hooks/` | Editar archivo `apps/web/src/wallet/Test.tsx` añadiendo `bg-[#FF0000]` (viola `hex-literal-detector.sh`) en OpenCode | OMO bloquea con mensaje del hook |
| V2 | OMO ejecuta hook condicional `git commit *` | `git commit -m "test"` con `TODO` sin issue en código (viola `todo-fixme-guard.sh`) | OMO bloquea |
| V3 | OMO carga skill de `.claude/skills/defi-security/SKILL.md` | Pedir "¿qué regla aplica a reentrancy?" tras tocar `contracts/test.sol` | Respuesta cita defi-security |
| V4 | OMO carga skill con `references/` anidados | Pedir "¿qué dice frontend-web3 sobre tanto widget?" | Respuesta cita `references/tanto-widget-setup.md` |
| V5 | OMO ejecuta slash command custom `/enforce-skills` | Ejecutar `/enforce-skills "fix bug X"` en OpenCode | Responde con el pipeline de 15 pasos |
| V6 | OMO ejecuta slash command con argumentos `/sdd-new <change>` | Ejecutar `/sdd-new test-change` | Responde con flujo SDD |
| V7 | OMO respeta permisos de `.claude/settings.json` | Intentar ejecutar `Bash(rm -rf /)` (denegado) | OMO bloquea por permisos |
| V8 | OMO conecta MCPs declarados en `.claude/settings.json` | Verificar que `mcp__plugin_engram_engram__mem_save` responde | Save exitoso, observable en engram CLI |
| V9 | OMO respeta hookify rules (`.claude/hookify.*.local.md`) | Pedir cambio que viole `block-hex-colors.local.md` | OMO bloquea |
| V10 | OMO mantiene estado entre tool calls (no rompe sesión) | Sesión de 5 tool calls consecutivos editando 3 archivos | Sin pérdida de contexto |

**Score esperado** si OMO cumple su declaración: 10/10.
**Score realista** (algunas cosas suelen fallar en compat layers): 8-9/10.
**Score bajo** (<8) significa que OMO no es viable como base — activar plan B (Apéndice D).

---

### Fase 3 — Validar y completar capa de disciplina con OMO (Semana 1 día 4 + Semana 2 días 1-2)

**Objetivo:** Si Fase 2.bis pasó con score >=8/10, esta fase se reduce a **resolver los gaps específicos** que OMO no cubrió, NO a reescribir todo.

#### 3.1 — Resolver gaps de compat OMO (día 4 Semana 1)

Para cada test V1-V10 que falló en Fase 2.bis, implementar workaround específico:

| Tarea | Detalle | Validación |
|---|---|---|
| 3.1.1 | Listar los tests V1-V10 que fallaron en Fase 2.bis | Lista numerada |
| 3.1.2 | Por cada fallo, investigar la raíz: ¿config de OMO mal puesta? ¿bug de compat de OMO? ¿incompatibilidad real con OpenCode? | Tabla causa-raíz |
| 3.1.3 | Implementar workaround mínimo por gap: ej. si V9 (hookify rules) falla, crear plugin TS minúsculo que las invoque a mano | Workaround commiteable |
| 3.1.4 | Reportar issues genuinos de OMO upstream en `github.com/code-yeongyu/oh-my-openagent` (contribución al ecosistema) | Issues abiertos |

**Defense-in-depth obligatorio**: Independientemente de OMO, mover los hooks de pre-commit críticos a `.husky/pre-commit`. Esto garantiza que los guards corren incluso si OMO falla o si alguien usa otro agente sin OMO. Es protección de último recurso.

| Tarea | Detalle | Validación |
|---|---|---|
| 3.1.5 | Crear `.husky/pre-commit` que invoque: `security-audit-precommit.sh`, `conventional-commit-check.sh`, `todo-fixme-guard.sh`, `console-log-guard.sh`, `biome-lint-precommit.sh`, `main-branch-guard.sh` | `git commit` con violación falla aún sin OMO/Claude Code |
| 3.1.6 | Documentar en `tools/README.md` que `.husky/` es la red de seguridad universal — agente-agnóstica | README actualizado |

#### 3.2 — Validar skills por grupos con OMO (Semana 2 días 1-2)

Con OMO, las skills de `.claude/skills/` **deberían funcionar sin sync** (compat declarada). Esta fase NO migra skills — las **valida** grupo por grupo, y solo crea workarounds si alguna falla. Sigue D3 (por grupos) para que cada PR sea revisable.

**Grupos identificados** (definidos en `.claude/skills/update-skills/groups.yaml`):

| Grupo | Skills aprox | Prioridad |
|---|---|---|
| `frontend` | 23 (next-best-practices, tailwind-v4-shadcn, shadcn-ui, framer-motion, tanstack-query, gsap-*, etc.) | Alta |
| `web3` | 7 (frontend-web3, usdc-erc20-approval, siwe-authentication, rns-integration, ronin-waypoint, etc.) | Alta |
| `blockchain` | 11 (solidity-ronin, uups-proxy-patterns, defi-security, slither, aderyn, contract-invariant-testing, foundry-fuzz, gnosis-safe, subgraph, etc.) | Crítica |
| `backend` | 13 (ws-protocol, matchmaking-engine, redis-patterns, concurrency, resilience, operator-wallet, on-chain-event-listener, etc.) | Alta |
| `testing` | 11 (vitest-worker, react-component-testing, e2e-testing, playwright, foundry-fuzz, qa-visual, TDD, etc.) | Alta |
| `security` | 7 (defi-security, blockchain-game-security, security-hardening-app, vulnerability-scanner, self-security-audit, etc.) | Crítica |
| `devops` | 13 (turborepo, railway, deploy-ronin, deploy-to-vercel, deployment-strategies, github-actions, sentry, monitoring, etc.) | Media |
| `design` | 9 (soft-skill, taste-skill, apple-experience, landing-page, web-design-guidelines, accessibility, seo, redesign, brutalist, etc.) | Alta |
| `games` | 4 (add-game, framer-motion-game-animations, chess-anti-cheat, commit-reveal-games) | Crítica |
| `patterns` | 15 (clean-architecture, clean-code, error-handling, state-machine, idempotency, money-decimal, logging, etc.) | Alta |

Solapamientos entre grupos (ej: `defi-security` en blockchain Y security; `framer-motion-game-animations` en frontend Y games) son intencionales — el script de sync deduplica.

| Tarea | Detalle | Validación |
|---|---|---|
| 3.2.1 | Auditoría pre-validación: detectar skills duplicadas/obsoletas marcadas en Fase 1.7 y eliminarlas de `.claude/skills/` (source canónico) | Conteo final tras limpieza |
| 3.2.2 | Validar grupo `blockchain` (~11 skills) en OpenCode: editar archivo `.sol` ficticio y comprobar que OMO carga skills correctas (`defi-security`, `solidity-ronin`, etc.) | PR #4: `chore/validate-skills-blockchain` con checklist por skill |
| 3.2.3 | Validar grupo `security`, `games`, `web3`, `backend` con misma metodología | PRs #5-#8: uno por grupo |
| 3.2.4 | Validar grupo `frontend`, `patterns`, `testing` con misma metodología | PRs #9-#11 |
| 3.2.5 | Validar grupo `design`, `devops` con misma metodología | PRs #12-#13 |
| 3.2.6 | Si alguna skill falla auto-load en OMO: crear sync script puntual `tools/sync-skills.mjs` SOLO para esas skills (fallback al plan B parcial) | Script existe sólo si fue necesario |
| 3.2.7 | Validar que `AGENTS.md` (tabla de auto-invocación) sigue siendo válida en ambos agentes | Diff vs estado pre-migración == 0 |

**Crítica**: con OMO esta fase es VALIDACIÓN, no MIGRACIÓN. Si OMO cumple la compat, los PRs son cortos (un commit por grupo confirmando que funciona + actualizar checklist).

#### 3.3 — Validar slash commands con OMO (Semana 2 día 3)

OMO declara compat con slash commands de Claude Code. Esta fase valida command por command, NO los reescribe.

| Comando | Prioridad | Test |
|---|---|---|
| `/enforce-skills` | CRÍTICO | Ejecutar con tarea ficticia, verificar que aparecen los 15 pasos del pipeline |
| `/sdd-new` | CRÍTICO | `/sdd-new test-change`, verificar artifacts en Engram |
| `/sdd-apply` | CRÍTICO | Continuar el flujo SDD del comando anterior |
| `/sdd-verify` | ALTO | Verificar contra spec mock |
| `/enterprise-review` | ALTO | Sobre un PR de prueba |
| `/ship` | ALTO | Sobre branch ficticia con `--no-push` |
| `/learn` | MEDIO | Crear skill de prueba sobre tema trivial |
| `/update-skills` | MEDIO | Update skill ya existente |
| `/verify-skills` | MEDIO | Audit sobre skill conocido |

**Si algún comando falla**: investigar si es bug de OMO (reportar upstream) o incompatibilidad real (crear `.opencode/commands/<name>.md` con frontmatter OpenCode equivalente como fallback).

**Entregable Fase 3:** OpenCode + OMO validado en hooks, skills y slash commands. `.husky/pre-commit` activo como defense-in-depth. Cero o pocos workarounds custom.

**Validación:** Ejecutar `/enforce-skills "añadir validación de balance al deposit flow"` y comprobar que el flujo es comparable al de Claude Code.

---

### Fase 4 — Validación con tarea real (Semana 2 días 4-5)

**Objetivo:** Probar OpenCode + NaN en una tarea real de CryptoDuels y comparar PR con uno equivalente generado por Claude Code.

| Tarea | Detalle | Validación |
|---|---|---|
| 4.1 | Elegir un bug menor pendiente del backlog (~50-100 líneas de diff esperadas) | Issue identificado |
| 4.2 | Ejecutar el fix con OpenCode + NaN siguiendo `/enforce-skills` | PR creado |
| 4.3 | Revisar PR: ¿pasa `enterprise-review`? ¿GGA aprueba? ¿reglas de `AGENTS.md` respetadas? | Verdict cleared |
| 4.4 | Comparar contra un PR equivalente de Claude Code (último mes) | Tabla cualitativa |
| 4.5 | Documentar fricciones encontradas en `MIGRATION-RETRO.md` (a crear) | Doc creado |
| 4.6 | Decidir: ¿migración completa o híbrido? (Claude para arquitectura, NaN para mecánico) | Decisión registrada |

**Entregable:** PR mergeado generado 100% con OpenCode + NaN + decisión final documentada.

---

## 5. Checklist de paridad (validación final)

Antes de declarar la migración completa, **todos** estos items deben estar marcados:

### Infraestructura
- [ ] OpenCode instalado globalmente y operativo.
- [ ] `opencode.json` con provider NaN configurado (qwen3.6, gemma4).
- [ ] `NAN_API_KEY` en `.env.local`, gitignored.
- [ ] MCPs operativos: Engram, Playwright, Semgrep, Context7, agent-browser.

### Source of truth
- [ ] `AGENTS.md` contiene TODAS las reglas técnicas + de estilo + de persona.
- [ ] `CLAUDE.md` reducido a puntero.
- [ ] `AGENTS.local.md` reemplaza a `CLAUDE.local.md`.

### Guardrails
- [ ] Plugin `.opencode/plugins/cryptoduels-guardrails.ts` operativo.
- [ ] Cada uno de los 30+ hooks `.sh` invocado desde el plugin TS.
- [ ] Pre-commit guards movidos también a `.husky/pre-commit` (defense-in-depth).
- [ ] Provocar violación de cada guard crítico bloquea correctamente.

### Skills
- [ ] **TODAS las skills** portadas a `.opencode/skills/` (~90 tras limpieza de duplicados/obsoletos).
- [ ] `references/`, `scripts/`, `checklists/`, `evals/` migrados intactos por skill.
- [ ] Conteo: `ls .opencode/skills/ | wc -l` coincide con lista post-limpieza.
- [ ] Auto-load contextual funciona en 15 dominios distintos (contracts, web/wallet, web/games, worker, etc.).
- [ ] Tablas de auto-invocación en `AGENTS.md` siguen siendo válidas.

### Slash commands
- [ ] `/enforce-skills` operativo.
- [ ] `/sdd-new`, `/sdd-apply`, `/sdd-verify` operativos.
- [ ] `/enterprise-review` operativo.
- [ ] `/ship` operativo.

### Validación end-to-end
- [ ] PR real mergeado generado 100% con OpenCode + NaN.
- [ ] PR pasa `enterprise-review` con verdict CLEARED.
- [ ] PR cumple `AGENTS.md` sin excepciones.

---

## 6. Riesgos y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| qwen3.6 / gemma4 producen código de menor calidad que Opus 4.7 en tareas complejas | Alta | Alto | (1) Modelo híbrido: Claude para arquitectura, NaN para mecánico. (2) Reforzar disciplina vía hooks + `/enterprise-review` para compensar |
| Issue conocido de Pi #3168 (custom providers cuelgan) NO existe en OpenCode, pero pueden surgir otros | Media | Alto | Validar conexión NaN en Fase 2 antes de invertir tiempo en fases siguientes |
| Plugin TS de OpenCode tiene API diferente a Claude Code hooks — algunos hooks no son portables 1:1 | Alta | Medio | Plan B: `.husky/pre-commit` para los guardrails críticos. Si el plugin falla, los hooks de git protegen igual |
| Slash commands de OpenCode no soportan toda la lógica de los actuales (sub-agents, conditionals, etc.) | Media | Alto | Empezar con `/enforce-skills`. Si la pérdida es grande, evaluar `oh-my-opencode` como base |
| Skills no se auto-cargan igual en OpenCode/OMO — el agente "olvida" reglas | Media | Medio | Embebir reglas críticas directamente en `AGENTS.md` (no depender solo del auto-load de skills). Defensa: `.husky/pre-commit` |
| Skills con `scripts/` ejecutables (ej: `add-game/scripts/check-parity.ts`) tienen paths hardcoded a `.claude/skills/` | Media | Bajo | OMO consume `.claude/skills/` directamente — paths siguen siendo válidos |
| **OMO no cumple su compat declarada** (score <8/10 en Fase 2.bis) | Media | Alto | **Decision gate explícito en Fase 2.bis**: si <8/10, FALLBACK a plan B (Apéndice D). El director conoce el coste de antemano (+4-5 días) |
| OMO se actualiza y cambia comportamiento sin previo aviso ("you are at mercy of the plugin") | Media | Medio | Pinear versión exacta de OMO en `package.json`. Cambios de versión solo tras smoke test |
| License SUL-1.0 de OMO tiene cláusulas problemáticas para uso commercial | Baja | Alto | Revisar `LICENSE.md` de OMO antes de Fase 2. Si bloquea uso comercial, fallback a plan B |
| OMO depende de OpenCode, OpenCode podría ser bloqueado por Anthropic en el futuro | Baja | Alto (si pasa) | **No afecta a CryptoDuels** porque usamos NaN como provider, NO Anthropic. El bloqueo de enero 2026 es entre Anthropic y OpenCode, no entre OpenCode y otros providers |
| OMO añade overhead de tokens (modo ultrawork) que NaN podría limitar | Media | Medio | Desactivar modo ultrawork en `oh-my-opencode.json`. Usar solo orquestación básica |
| Engram (Go binary) tiene bug específico con OpenCode | Baja | Alto | Validar en Fase 2.7. Engram es agente-agnóstico por diseño, debería funcionar |
| El director descubre que Claude Code era mejor y quiere volver | Media | Bajo (al no haber cambiado el código del producto) | Mantener `.claude/` intacto durante toda la migración. Rollback = borrar `.opencode/` y volver |
| Context window de qwen3.6 (256K) insuficiente para sesiones SDD complejas | Media | Medio | Trabajar con changes más pequeños (chained PRs). Forzar `delivery_strategy: auto-chain` en SDD |
| 2 semanas es optimista — la realidad puede ser 3-4 | Alta | Bajo | Plan tiene hitos semanales. Si Fase 2 toma más de un día, replantear scope |

---

## 7. Decisiones del director (confirmadas + pendiente D4)

Estado final tras ronda de decisiones:

| # | Decisión | Resultado |
|---|---|---|
| D1 | ¿Mantenemos `.claude/` como fallback? | **CONFIRMADO: mantener indefinidamente** — es el source canónico de skills/hooks (P2, P3). No es "fallback de Claude Code", es la ubicación del proyecto. |
| D2 | ¿Híbrido o 100% NaN? | **CONFIRMADO: diseño multi-agente perpetuo** — CryptoDuels debe funcionar idéntico en cualquier agente. Hoy Claude Code + OpenCode/NaN, mañana lo que sea. Cuatro principios añadidos (sección 1.5: P1-P4). |
| D3 | ¿Skills big-bang o por grupos? | **CONFIRMADO: por grupos según `.claude/skills/update-skills/groups.yaml`** — 10 grupos: blockchain, security, games, web3, backend, frontend, patterns, testing, design, devops. Un PR por grupo. |
| D4 | ¿`oh-my-openagent` (OMO) o plugin from-scratch? | **CONFIRMADO: OMO**. Tradeoff aceptado: P4 se compromete a cambio de velocidad de migración (1-2 días vs 4-5). Plan B documentado en Apéndice D si OMO falla la validación empírica en Fase 2.bis. |
| D5 | ¿Modelo default NaN? | **DESCARTADO: modelo es irrelevante y configurable** — el plan no fija modelo, solo establece que NaN es el provider y los modelos disponibles (qwen3.6, gemma4, lo que venga) son intercambiables. |
| D6 | ¿Rama larga o PR por fase? | **CONFIRMADO: PR por fase** — Fase 1 = `chore/consolidate-agents-md`, Fase 2 = `chore/opencode-nan-setup`, Fase 3.1 = `chore/opencode-guardrails`, Fase 3.2 = 10 PRs por grupo de skills, Fase 3.3 = `chore/opencode-slash-commands`, Fase 4 = PR de validación con tarea real. |

### D4 — Análisis: `oh-my-openagent` (OMO) vs plugin from-scratch

Investigación completada. Tabla cruda con honestidad senior:

| Criterio | OMO (oh-my-openagent) | Plugin from-scratch + wrap .sh |
|---|---|---|
| **Compat con .claude/ existente** | Nativa según docs — *"every hook, command, skill, MCP, plugin from Claude Code works here unchanged"* (declaración oficial, NO verificada empíricamente todavía) | Manual — script de sync + wrapper plugin TS |
| **Tiempo de setup** | ~1-2 días si la afirmación de compat es real | ~4-5 días (script sync + plugin TS + tests) |
| **Reescritura de hooks** | 0 (usa `executeHttpHook` que mimica Claude Code) | Bajo — wrapper TS invoca `.sh` con `$\`bash ...\`` |
| **Reescritura de skills** | 0 (compat directo) | Bajo — script de sync transforma frontmatter |
| **Reescritura de slash commands** | 0 (compat directo) | Medio — formato OpenCode distinto |
| **Control del director sobre la disciplina** | Bajo — *"you are at mercy of the plugin"* (sus updates afectan tu comportamiento sin tu input) | Alto — todo el código es tuyo |
| **Coste de tokens** | Alto en modo ultrawork/parallel agents | Bajo — solo lo que invocas |
| **License** | SUL-1.0 (custom, no MIT) — revisar antes de production | N/A (código propio) |
| **Mantenimiento upstream** | Activo (v4.1.2 May 2026, 58.2k stars, releases frecuentes) | N/A |
| **Riesgo de bloqueo Anthropic** | Citado por Anthropic en enero 2026 como motivo para bloquear OpenCode — **no afecta a NaN** porque NaN no es Anthropic | N/A |
| **Multi-agente futuro (P4)** | Atado a OpenCode (es plugin de OpenCode) — no aplica a Codex CLI, Pi, Hermes | Universal — el script de sync soporta cualquier formato futuro |
| **Compromete principios P1-P4** | P2-P3 OK; **P4 NO** (OMO solo vive en OpenCode); P1 OK | Cumple los 4 |
| **Quita complejidad o la añade** | Quita en el corto plazo; añade dependencia y opacidad en el largo | Más esfuerzo inicial, complejidad propia y controlada |

**Recomendación honesta**:

Si el objetivo fuera solo *"migrar a OpenCode rápido"*, OMO ganaría por goleada — la compat declarada con Claude Code es el atajo perfecto. Pero el director acaba de elevar la barra a **multi-agente perpetuo (P4)**. OMO es un atajo que viola P4: te ata a OpenCode como agente, y si mañana querés probar Codex CLI o Hermes, la disciplina vive dentro de OMO y no es portable a esos otros agentes.

**Plug-in from-scratch (con wrap .sh) cumple P1-P4 limpiamente**. Es más trabajo (4-5 días vs 1-2), pero cada agente futuro reutiliza la misma infraestructura del proyecto (`.claude/skills/`, `.claude/hooks/*.sh`, `tools/sync-*.mjs`) y solo añade su wrapper específico.

**Punto intermedio razonable**: usar OMO como **referencia técnica** para entender el formato y mejores prácticas de plugins OpenCode (lo tienen muy bien resuelto), pero implementar nuestro propio plugin minimalista alineado con P1-P4. El doctor de OMO (`bunx oh-my-openagent doctor`) puede ser útil incluso sin instalar el plugin completo.

**Mi recomendación final**: **plugin from-scratch + wrap .sh** (manteniendo la confirmación previa). El coste extra de 2-3 días se paga la próxima vez que cambies de agente.

→ **Decisión requerida del director**: confirmar from-scratch o cambiar a OMO sabiendo el tradeoff de P4.

---

## 8. Cronograma (OMO confirmado)

Plan optimizado con OMO. Asume score >=8/10 en Fase 2.bis. Si falla, ver Apéndice D para cronograma alternativo (plan B from-scratch).

| Día | Fase | Entregable (PR) |
|---|---|---|
| L (día 1) | Fase 1 (consolidación) | Auditoría completa + lista de skills tageadas |
| M (día 2) | Fase 1 (consolidación) | PR #1 `chore/consolidate-agents-md` |
| X (día 3) | Fase 2 + 2.bis (setup + decision gate) | PR #2 `chore/opencode-omo-nan-setup` (opencode.json + OMO instalado + MCPs + checklist V1-V10 ejecutado y documentado) |
| J (día 4) | Fase 3.1 (gaps + defense-in-depth) | PR #3 `chore/opencode-gaps-and-husky` (workarounds para gaps de OMO + `.husky/pre-commit`) |
| V (día 5) | Fase 3.2 (validación skills grupo 1-3) | PR #4 blockchain + PR #5 security + PR #6 games |
| L (día 6) | Fase 3.2 (validación skills grupo 4-7) | PR #7 web3 + PR #8 backend + PR #9 frontend + PR #10 patterns |
| M (día 7) | Fase 3.2 (validación skills grupo 8-10) + Fase 3.3 (commands) | PR #11 testing + PR #12 design + PR #13 devops + PR #14 `chore/validate-slash-commands` |
| X (día 8) | Fase 4 (validación end-to-end) | PR #15 validación con tarea real + `MIGRATION-RETRO.md` |

**Total PRs estimados (con OMO):** 15 (1 consolidación + 1 setup OMO + 1 gaps/husky + 10 validación skills + 1 commands + 1 validación final).

**Duración total:** 8 días + 2 de buffer = **10 días totales** (mismo cronograma original pero con MUCHO menos riesgo de reescritura masiva).

**Si Fase 2.bis falla (score <8/10)** → activar Apéndice D, sumar 4-5 días para el plan from-scratch.

---

## Apéndice A — `opencode.json` propuesto

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "nan": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "NaN Builders",
      "options": {
        "baseURL": "https://api.nan.builders/v1",
        "apiKey": "{env:NAN_API_KEY}"
      },
      "models": {
        "qwen3.6": {
          "name": "Qwen 3.6 (NaN)",
          "limit": { "context": 256000, "output": 32000 }
        },
        "gemma4": {
          "name": "Gemma 4 (NaN)",
          "limit": { "context": 256000, "output": 32000 }
        }
      }
    }
  },
  "model": "nan/qwen3.6",
  "mcp": {
    "engram": { "type": "local", "command": ["engram", "mcp"] },
    "playwright": { "type": "local", "command": ["npx", "@playwright/mcp"] },
    "context7": { "type": "remote", "url": "https://mcp.context7.com/mcp" },
    "semgrep": { "type": "local", "command": ["semgrep", "mcp"] }
  },
  "plugin": ["oh-my-opencode"]
}
```

**Notas con OMO**:
- `"plugin": ["oh-my-opencode"]` carga OMO (npm package). OMO se encarga de leer `.claude/hooks/`, `.claude/skills/`, `.claude/commands/` vía su compat layer.
- NO se necesita `cryptoduels-guardrails.ts` propio en el caso feliz. Solo si Fase 2.bis revela gaps.
- Crear también `.opencode/oh-my-opencode.json` para customizar OMO (desactivar modo ultrawork si NaN limita tokens, ajustar agentes, etc.).

---

## Apéndice B — Esqueleto del plugin guardrails (PLAN B, solo si OMO falla)

```ts
// .opencode/plugins/cryptoduels-guardrails.ts
import type { Plugin } from "@opencode-ai/plugin"

const HOOKS_DIR = ".claude/hooks"

export const CryptoDuelsGuardrails: Plugin = async ({ $, project }) => {
  return {
    "tool.execute.before": async (input, output) => {
      // PreToolUse equivalent
      if (input.tool === "bash") {
        const cmd = output.args.command as string

        // Guard 1: always-on for any Bash
        await $`bash ${HOOKS_DIR}/bash-pretool-guard.sh`.text()
        await $`bash ${HOOKS_DIR}/inline-eval-guard.sh`.text()

        // Guard 2: conditional on git commit
        if (cmd.startsWith("git commit")) {
          await $`bash ${HOOKS_DIR}/main-branch-guard.sh`.text()
          await $`bash ${HOOKS_DIR}/console-log-guard.sh`.text()
          await $`bash ${HOOKS_DIR}/todo-fixme-guard.sh`.text()
          await $`bash ${HOOKS_DIR}/security-audit-precommit.sh`.text()
          await $`bash ${HOOKS_DIR}/conventional-commit-check.sh`.text()
          await $`bash ${HOOKS_DIR}/biome-lint-precommit.sh`.text()
        }

        // Guard 3: conditional on npm/yarn (force pnpm)
        if (cmd.startsWith("npm ") || cmd.startsWith("yarn ")) {
          await $`bash ${HOOKS_DIR}/pnpm-enforcement.sh`.text()
        }
      }

      if (input.tool === "edit" || input.tool === "write") {
        await $`bash ${HOOKS_DIR}/security-gate.sh`.text()
        await $`bash ${HOOKS_DIR}/casino-terminology-guard.sh`.text()
        await $`bash ${HOOKS_DIR}/hex-literal-detector.sh`.text()
        await $`bash ${HOOKS_DIR}/unlimited-approval-guard.sh`.text()
        await $`bash ${HOOKS_DIR}/randomness-source-guard.sh`.text()
        await $`bash ${HOOKS_DIR}/forward-ref-guard.sh`.text()
        await $`bash ${HOOKS_DIR}/bigint-math-order-guard.sh`.text()
        await $`bash ${HOOKS_DIR}/assert-mock-mode-guard.sh`.text()
      }
    },

    "tool.execute.after": async (input, output) => {
      // PostToolUse equivalent
      if (input.tool === "edit" || input.tool === "write") {
        await $`bash ${HOOKS_DIR}/convention-reminder.sh`.text()
        await $`bash ${HOOKS_DIR}/typecheck-on-save.sh`.text()
        await $`bash ${HOOKS_DIR}/biome-format.sh`.text()
        await $`bash ${HOOKS_DIR}/solhint-on-sol-edit.sh`.text()
        await $`bash ${HOOKS_DIR}/solidity-compile-check.sh`.text()
      }
    },

    "session.created": async () => {
      await $`bash ${HOOKS_DIR}/session-start-context.sh`.text()
    },

    "session.idle": async () => {
      await $`bash ${HOOKS_DIR}/notify-stop.sh`.text()
      await $`bash ${HOOKS_DIR}/scope-drift.sh`.text()
    },
  }
}
```

**Notas:**
- Los `.sh` deben leer `tool_name`, `tool_input` de stdin si necesitan contexto (adaptar si hace falta).
- Si un hook `exit 2` con mensaje en stderr, debe traducirse a `throw new Error(stderr)` en el plugin para bloquear.
- Probar cada hook individualmente antes de integrar todos.

---

## Apéndice C — Mapeo de eventos Claude Code → OpenCode (sólo plan B)

| Claude Code | OpenCode | Notas |
|---|---|---|
| `PreToolUse` | `tool.execute.before` | Equivalente directo |
| `PostToolUse` | `tool.execute.after` | Equivalente directo |
| `SessionStart` | `session.created` | Equivalente directo |
| `Stop` | `session.idle` | Equivalente directo |
| `UserPromptSubmit` | (sin equivalente nativo) | Workaround: `command.executed` puede servir para algunos casos |
| `matcher: "Bash"` con `if: "Bash(git commit *)"` | Lógica condicional dentro del handler TS | Implementación más expresiva en TS que en JSON |

---

## Apéndice D — Plan B (from-scratch si OMO falla)

Activar SOLO si Fase 2.bis arroja score <8/10 en compat OMO ↔ Claude Code.

**Cronograma alternativo (+4-5 días):**

| Día (alt) | Fase | Entregable |
|---|---|---|
| L+5 | Fase 3.1 (from-scratch) | Plugin TS con 50% hooks wrappeados (ver Apéndice B) |
| M+6 | Fase 3.1 (from-scratch) | PR alt-#3 `chore/opencode-guardrails-fromscratch` (plugin TS completo + `.husky/pre-commit`) |
| X+7 | Fase 3.2 (sync skills) | Script `tools/sync-skills.mjs` operativo + PR alt-#4 blockchain |
| J+8 | Fase 3.2 (sync skills) | PRs alt-#5 a alt-#13: el resto de grupos |
| V+9 | Fase 3.3 (commands) | PR alt-#14 portar slash commands (parte 1) |
| L+10 | Fase 3.3 (commands) | PR alt-#15 portar slash commands (parte 2) |
| M+11 | Fase 4 (validación) | PR alt-#16 validación con tarea real + `MIGRATION-RETRO.md` |

**Total PRs plan B:** ~16 (en lugar de ~15 con OMO). **Duración plan B:** 14-15 días (en lugar de 10 con OMO).

**Tradeoff explícito:** plan B cumple P1-P4 al 100%, OMO cumple P1-P3 y compromete P4. La elección es velocidad vs portabilidad universal.

---

## Next step

1. ~~Director revisa decisiones pendientes (sección 7) y responde D1-D6.~~ **HECHO**
2. Mover este doc a rama propia `chore/migration-plan-opencode-nan` (scope drift desde `feature/vault-emergency-timeout-configurable`).
3. Empezar Fase 1 con PR #1 `chore/consolidate-agents-md`.
4. Crear `MIGRATION-RETRO.md` al terminar Fase 4 con learnings.
