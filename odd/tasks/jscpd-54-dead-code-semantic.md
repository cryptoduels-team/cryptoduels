# Feature: jscpd 5.4 — dead-code, semantic clones y modernización del DRY gate

## Objetivo
Atender la recomendación del autor de jscpd (A. Kucherenko, 2026-09-30): adoptar las
capacidades nuevas de jscpd 5.3+/5.4 — `--dead-code` (archivos/exports/imports no
usados con score de confianza), `--semantic` (clones Type-4, experimental) y las
mejoras del gate DRY — manteniendo el cumplimiento de la política de supply-chain
del repo (gate 7 días + `minimumReleaseAge`).

## Contexto verificado antes de escribir (hechos, no supuestos)
1. Estado actual: `jscpd 5.2.1` (devDep raíz, pin exacto), config `.jscpd.json`
   (minTokens 100, minLines 10, threshold 5, reporters console, ignore list amplia).
   Scripts raíz: `test:dry` (scan completo) y `test:dry:diff` (diff-scan vs base).
   NO cableado a turbo.json ni a workflows de CI (solo hook de skill enforce-skills 10.5).
2. Última versión publicada: **5.4.0** (2026-09-30). Changelog oficial
   (rust/CHANGELOG.md) verificado: `--dead-code` (motor `basta`) con grafo de
   imports desde entry points + detección automática de ~50 frameworks (incluye
   Next.js, Vitest, Playwright, Hardhat, Cucumber, NestJS — todos presentes aquí);
   `--semantic` llegó en **5.3.3** (experimental, modelo CodeRankEmbed 548 MB vía
   `jscpd --semantic-download`, o API OpenAI-compatible vía `--semantic-url`);
   5.4.0 añade `--lsp`, `--compare` y regla SARIF `jscpd/similar-function`.
3. Fixes de 5.3.2 relevantes: posiciones CRLF corregidas (repo en Windows Y:\),
   conteo de líneas duplicadas ahora inclusivo (los totales suben ~1 línea por
   clone), stats de embedded code (markdown/vue) corregidas,
   `--min-duplicated-lines` deprecado (no lo usamos).
4. Política de dependencias: hook `check-new-deps` bloquea versiones publicadas
   hace <7 días salvo excepción justificada en
   `scripts/hooks/dependency-exceptions.txt` (precedente activo: `next@^16.3.8`).
   `minimumReleaseAge: 1440` en pnpm-workspace.yaml (24 h; 5.4.0 cumple).
   jscpd es devDependency de análisis estático: nunca llega a bundles de prod.
5. Historial (Engram #4630–#4635): el DRY gate se adoptó en PR #1118 con
   `dry-diff.mjs` alineado a enforce-skills Paso 10.5. Deuda conocida: clones
   ChessGame/PracticeChessGame, parse-errors, cancel-bot-duel/abi.
6. Framework detection de basta aplica por paquete del monorepo (cada dir con
   package.json se trata como proyecto propio) — importante para no reportar
   falsos positivos en apps/web (Next.js convenciones) ni apps/worker (Nest-like).

## Decisiones
- **Versión: 5.4.0** con excepción justificada en dependency-exceptions.txt
  (devDependency, análisis estático, fecha de remoción 2026-10-07). Si el
  director prefiere esperar, el fallback era 5.3.2 (sin `--semantic`).
- **`--dead-code`: adoptar como reporte consultivo** (no gate bloqueante en
  primera iteración): correr scoped por paquete, revisar hallazgos, ajustar
  entry points/ignores, recién evaluar umbral.
- **`--semantic`: adoptar como comando opt-in offline** (descarga 548 MB una vez,
  experimental, reporta pares "related" además de duplicados reales): NO en CI.
- **`--baseline --fail-on-new-clones`: evaluar** para el gate de CI (fallar solo
  por clones nuevos protege el reviewer sin bloquear deuda existente).

## Tareas
- [x] T1: Explorar estado y documentación oficial (jscpd.dev + GitHub + changelog).
- [x] T2: Upgrade jscpd 5.2.1 → 5.4.0 + excepción supply-chain.
- [x] T3: Baseline duplicados post-upgrade (test:dry) — comparar vs 5.2.1.
- [x] T4: Verificar `--dead-code` por paquete (web/worker/shared/contracts) y tunear config.
- [x] T5: Verificar `--semantic` (descarga modelo + scan scoped).
- [x] T6: Cablear scripts (`check:dead-code`, `check:semantic`) + docs.
- [x] T7: Cierre: reporte, commits work-unit.

## Evidencia de commits
- `25c4812f` chore(deps): upgrade jscpd 5.2.1 -> 5.4.0 with supply-chain exception
- `c440ca7b` feat(tooling): dead-code and semantic scans for jscpd 5.4

## Verificación punto por punto (evidencia)
- **Dup scan (test:dry)**: 250 clones / 2.51% tokens / 876 ms repo completo, exit 0
  (threshold 5). Sin regresión vs 5.2.1; totales de líneas subieron ~1/clone por el
  fix de conteo inclusivo documentado en el changelog 5.3.2.
- **dry-diff.mjs**: verificado con rango d8cd3ed6..origin/main (2 archivos TS, 0
  clones, exit 0) — la invocación por lista de archivos sigue compatible con 5.4.0.
- **--dead-code**: scan desde la RAIZ del monorepo (requisito: los imports
  cross-paquete son invisibles en scans por-paquete; `@cryptoduels/shared` resuelve
  a dist/, ignorado). Con frameworks detectados: cucumber, hardhat, next,
  playwright, vercel, vite, vitest. A 90% de confianza: 0 hallazgos. A default:
  238 hallazgos (todos ≤80%, razón unparsed-module en cascada); muestra auditada
  6/6 genuina (useWallet.ts, card.tsx, MatchmakingActivity.tsx, interpret-seed.ts,
  wallet/error.tsx, duel-columns-coverage.ts solo referenciados por tests o sin
  importadores). `check:dead-code` = advisory (min-confidence 75, threshold 100,
  exit 0 siempre).
- **--semantic**: modelo CodeRankEmbed 548 MB descargado y verificado por SHA-256
  (cache C:\Users\chris\AppData\Local\jscpd). Scan worker+shared: pares plausibles
  (chess↔pong handlers/resolvers 0.81–0.90; cancel-bot-duel↔setup-bot-wallet 0.71,
  deuda ya conocida). `check:semantic` = advisory opt-in, NO en CI (experimental,
  reporta pares related además de duplicados reales).
- **test:hooks**: 175/175 tras la entrada de excepción.

## Deuda detectada (reporte al director, fuera de alcance)
- ~100 módulos de apps/web solo referenciados por tests o sin importadores
  (`pnpm check:dead-code` para la lista completa). Limpieza candidata a backlog.
- Archivos scratch de raíz (`_cucumber-*.mjs`, `check.js`, `_scandeps/`)
  aparecen en el scan de dead-code.
- Evaluación pendiente: `--baseline --fail-on-new-clones` como gate de CI
  (fallar solo por clones nuevos, protegiendo al reviewer sin bloquear deuda).
- `.pi/skills/next-upgrade/_helper.py` y `tests/load/ws-matchmaking.ts` no
  parsean para el motor (references unknown) — informativo.
