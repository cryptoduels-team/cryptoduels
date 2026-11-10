# test-driven-development — material de referencia

## Cross-References

| Skill | Relación | Cuándo leer |
|---|---|---|
| `testing-patterns` | AAA pattern, mocking strategies, test pyramid | Estructurar tests TDD |
| `solidity-testing` | TDD con Hardhat 3 + node:test para contratos (viem typed, HH3 EDR) | Bugs en contratos |
| `contract-invariant-testing` | Property-based TDD para invariantes del vault | Tests de contratos críticos |
| `foundry-fuzz-testing` | Fuzz/invariant en Foundry para Solidity | Alternativa robusta a Hardhat |
| `e2e-testing-patterns` | TDD de flujos completos connect→deposit→duel | Features full-platform |
| `vitest-worker-testing` | Vitest 4.1 setup worker, **shared WS harness** (PR-A/B/C), Chicago mock policy | Tests del worker WS |
| `react-component-testing` | Vitest + RTL React 19 para componentes Next.js 16 | Component tests frontend |
| `systematic-debugging` | Root cause antes de escribir test de regresión | Al corregir un bug |
| `verification-before-completion` | **Failing Tests Policy** (§ "No `.skip` sin issue"), verificar antes de cerrar | Pre-commit/PR |
| `enforce-skills` | Pipeline TDD + SDD para tareas grandes | Features con múltiples archivos |

## Mapa de Contenido

| Archivo | Descripción | Cuándo leer |
|---|---|---|
| `testing-anti-patterns.md` | Mock pitfalls, test-only methods, incomplete mocks | Writing/reviewing mocks, especialmente código generado por LLM |
| `references/ai-assisted-tdd.md` | TDD como guardrail vs LLM hallucinations, hard reset pattern, TDD prompting paradox | **CRÍTICO**: antes de iterar con LLM o delegar a sub-agente |
| `references/tdd-per-layer.md` | Per-layer test config, mocks, fixtures, gaps actuales | Setting up tests en worker/contracts/frontend |
| `references/property-based-testing.md` | fast-check 4.9+ setup, breaking changes v4, CryptoDuels invariants, `chainUntil`, `entityGraph` | Adding property tests a pure functions |
| `references/mutation-testing.md` | Stryker 10.0.0+ + Gambit config, CI nightly, targets críticos | Measuring/improving test quality |
| `references/playwright-breaking-1.65.md` | Playwright 1.65 breaking changes (inert, RFC 6265 cookies, aria snapshots, etc.) | Migrando E2E tests a Playwright 1.65+
