> [!NOTE] Referencias de versiones antiguas: v1.60-1.62 en [playwright-v1-60-1-62.md](playwright-v1-60-1-62.md)

### v1.63 (Sep 2026) — Features nuevas

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| **Test locks** | `test("duelo", { lock: "matchmaking-queue" })` — previene acceso concurrente a recursos compartidos entre workers. Critico para tests que comparten estado de matchmaking o operator wallet en CI paralelo |
| **`locator.visible()`** | Locators que solo matchean elementos visibles — reemplaza `:visible` CSS pseudo. Util para verificar que modales de wallet (Tanto Widget) estan visibles antes de interactuar |
| **Aria + screen snapshots en traces** | `trace: { snapshots: { dom: true, aria: true, screen: true } }` — debugging de accesibilidad directo desde traces. Combinar con axe-core para auditorias a11y en CI |
| **Perfetto reporter** | Trace Event Format exportable a Perfetto UI / `chrome://tracing` — analisis de performance de tests con herramientas estandar de Chrome DevTools |
| **`page.frameLocator()` sin selector** | Busca cualquier frame en subtree — util para tests de Tanto Widget que abre iframes de wallet sin selector fijo |
| **`locator.ariaSnapshotJSON()`** | JSON en lugar de YAML — parsing programatico de snapshots de accesibilidad, integrable con CI assertion pipelines |
| **`page.on("dialogclosed")`** | Evento para detectar cuando un dialog se cierra — util para tests de confirmacion de transacciones on-chain |
| **Typed API responses** | `request.get<User>("/api/users")` con `.json()` tipado — type-safe API testing en fixtures de wallet/duel |
| **`--add-reporter` CLI** | Agregar reporter sin reemplazar — combinar HTML + list reporter en CI sin modificar config |

**Breaking 1.63**: Ubuntu 20.04 ya no soportado. `@playwright/experimental-ct-*` packages marcados EOL — usar `fixtures.mount()` stories model (ya documentado en 1.62).

### Playwright Test Agents — generar tests con AI (v1.62)

```bash
# Generar agent definitions para cada framework de IA
npx playwright init-agents --loop=claude    # Claude Code
npx playwright init-agents --loop=vscode   # Visual Studio Code
npx playwright init-agents --loop=opencode # OpenCode

# Agent definitions generadas:
# - 🎭 planner: explora app y produce un Markdown test plan
# - 🎭 generator: transforma el plan Markdown en archivos Playwright
# - 🎭 healer: ejecuta test suite y repara tests que fallan automaticamente
```

Las agent definitions son definitions optimizadas para cada modelo. Después de generarlas, el agente (Claude, VSCode, opencode) puede: explorar una feature -> generar tests -> ejecutar -> reparar failures automaticamente. Para CryptoDuels, adaptar los fixtures Web3 post-generacion.

---

> [!IMPORTANT]
> **Windows**: pin a **1.65.0** exacto (lo que el repo tiene); upstream ya está en **1.65.1** (2026-11-13, 2 bugfixes, sin breaking).
> **Node**: Playwright 1.65 deja de testear Node 20 — usar 22, 24 o 26 (repo: `engines: node 24.x`); las imagenes Docker oficiales pasan a Node 26. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0
> **Verificar version**: `pnpm exec playwright --version` debe devolver `1.65.0` — coincide con `@playwright/test` en `apps/web/package.json`.
> **Playwright MCP**: bundleado desde 1.62 — `npx playwright mcp` y `npx playwright cli` disponibles sin instalaciones extra.

### Synpress / Auth / a11y — ver referencia

Para evitar inflar este SKILL.md, best practices de `storageState` (incluyendo `indexedDB: true` para SIWE), integracion Synpress para MetaMask real, y patrones de accesibilidad axe-core viven en:

**[advanced/playwright-1-59-features.md](advanced/playwright-1-59-features.md)** — Lectura obligatoria si vas a:

- Setup `storageState` para SIWE con tanto-widget (atencion: `indexedDB: true`)
- Integrar Synpress para tests con MetaMask real (suite de release)
- Activar `@axe-core/playwright` en CI para WCAG 2.2 AA

> **agent-browser a11y (v0.34+)**: para auditorias de accesibilidad ad-hoc, usar `agent-browser a11y [url]` en lugar de `agent-browser exec "axe.run()..."`. Soporta WCAG tag filtering (`--wcag aa`). `find role` (v0.32.4) ahora coincide con implicit ARIA roles y browser-computed accessible names.

> **agent-browser WebRTC (v0.32+)**: security hardening — domain allowlists bloquean WebRTC bypasses. Verificar que las URLs de test esten en la allowlist.

Recordatorio de defaults para CryptoDuels:

- `failOnFlakyTests: !!process.env.CI` — siempre activado en CI
- `toContainClass` (v1.58) en lugar de regex sobre `className`
- Auth state en `playwright/.auth/` (NUNCA commitear, agregar a `.gitignore`)
- agent-browser DEFAULT para QA visual; Playwright SOLO tests CI

---

## Guia de referencia por actividad

Consultar estos archivos segun la tarea:

### Escribiendo tests nuevos

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **Tests E2E** | [test-suite-structure.md](core/test-suite-structure.md), [locators.md](core/locators.md), [assertions-waiting.md](core/assertions-waiting.md) |
| **Tests de componentes** | [component-testing.md](testing-patterns/component-testing.md) |
| **Tests de API** | [api-testing.md](testing-patterns/api-testing.md) |
| **Visual regression** | [visual-regression.md](testing-patterns/visual-regression.md) |
| **Page Object Model** | [page-object-model.md](core/page-object-model.md) |
| **Fixtures y hooks** | [fixtures-hooks.md](core/fixtures-hooks.md), [test-data.md](core/test-data.md) |
| **Autenticacion** | [authentication.md](advanced/authentication.md), [authentication-flows.md](advanced/authentication-flows.md) |
| **Date/time mocking** | [clock-mocking.md](advanced/clock-mocking.md) |
| **Archivos (upload/download)** | [file-operations.md](testing-patterns/file-operations.md) |
| **Formularios** | [forms-validation.md](testing-patterns/forms-validation.md) |
| **Accesibilidad** | [accessibility.md](testing-patterns/accessibility.md) |
| **Seguridad (XSS, CSRF)** | [security-testing.md](testing-patterns/security-testing.md) |
| **Annotations y tags** | [annotations.md](core/annotations.md), [test-tags.md](core/test-tags.md) |
| **iFrames** | [iframes.md](browser-apis/iframes.md) |
| **Canvas/WebGL** | [canvas-webgl.md](testing-patterns/canvas-webgl.md) |
| **i18n** | [i18n.md](testing-patterns/i18n.md) |

### Mobile y responsive

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **Device emulation** | [mobile-testing.md](advanced/mobile-testing.md) |
| **Touch gestures** | [mobile-testing.md](advanced/mobile-testing.md) |
| **Viewport/breakpoints** | [mobile-testing.md](advanced/mobile-testing.md) |

### Real-time y browser APIs

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **WebSocket/real-time** | [websockets.md](browser-apis/websockets.md) |
| **Geolocation/permisos** | [browser-apis.md](browser-apis/browser-apis.md) |
| **Multi-tab/popup** | [multi-context.md](advanced/multi-context.md) |
| **Service workers/PWA** | [service-workers.md](browser-apis/service-workers.md) |

### Debugging y troubleshooting

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **Fallos generales** | [debugging.md](debugging/debugging.md), [assertions-waiting.md](core/assertions-waiting.md) |
| **Tests flaky** | [flaky-tests.md](debugging/flaky-tests.md) |
| **Selectores rotos** | [locators.md](core/locators.md), [debugging.md](debugging/debugging.md) |
| **Timeouts** | [assertions-waiting.md](core/assertions-waiting.md) |
| **Errores de consola** | [console-errors.md](debugging/console-errors.md) |

### Multi-usuario (duelos P2P)

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **Dos jugadores en un test** | [multi-user.md](advanced/multi-user.md) |
| **Colaboracion real-time** | [multi-user.md](advanced/multi-user.md), [websockets.md](browser-apis/websockets.md) |

### Arquitectura

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **POM vs fixtures** | [pom-vs-fixtures.md](architecture/pom-vs-fixtures.md) |
| **Seleccion tipo de test** | [test-architecture.md](architecture/test-architecture.md) |
| **Mock vs servicios reales** | [when-to-mock.md](architecture/when-to-mock.md) |

### Framework (Next.js)

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **Testing Next.js 16** | [nextjs.md](frameworks/nextjs.md) |
| **Testing React 19** | [react.md](frameworks/react.md) |

### Infraestructura y CI/CD

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **Configuracion Playwright** | [configuration.md](core/configuration.md) |
| **CI/CD pipelines** | [ci-cd.md](infrastructure-ci-cd/ci-cd.md) |
| **GitHub Actions** | [github-actions.md](infrastructure-ci-cd/github-actions.md) |
| **Docker** | [docker.md](infrastructure-ci-cd/docker.md) |
| **Paralelismo/sharding** | [parallel-sharding.md](infrastructure-ci-cd/parallel-sharding.md) |
| **Performance** | [performance.md](infrastructure-ci-cd/performance.md) |
| **Coverage** | [test-coverage.md](infrastructure-ci-cd/test-coverage.md) |
| **Reporting** | [reporting.md](infrastructure-ci-cd/reporting.md) |

---

## Quick decision tree

```
Que necesitas hacer?
|
+-- QA visual rapido, smoke check?
|   --> agent-browser (CDP 9222, sin escribir test)
|   --> Skill: agent-browser, qa-visual
|
+-- Test E2E automatizado?
|   +-- Requiere wallet/SIWE?
|   |   --> Fixture web3 con window.ethereum mock
|   |   --> Skill: frontend-web3, siwe-authentication
|   |
|   +-- Requiere 2 jugadores simultaneos?
|   |   --> Playwright multi-context (browser.newContext x2)
|   |   --> Skill: e2e-testing-patterns
|   |
|   +-- Flujo USDC (deposit/withdraw)?
|   |   --> Mock RPC + verificar eventos on-chain
|   |   --> Skill: frontend-web3
|   |
|   +-- Matchmaking WebSocket?
|   |   --> page.waitForEvent('websocket') + frame assertions
|   |
|   +-- Test E2E standard (UI sin Web3)?
|       --> Patterns estandar de Playwright
|       --> Skill: e2e-testing-patterns
|
+-- Test unitario / componente?
|   --> Vitest + React Testing Library (NO Playwright)
|   --> Skill: react-component-testing, vitest
|
+-- Debugging test flaky?
|   --> debugging/flaky-tests.md
|   --> Activar failOnFlakyTests en CI
|
+-- Verificar clases CSS?
|   --> toContainClass (v1.58+), NO regex en className
|
+-- Inspeccionar localStorage/sessionStorage?
|   --> page.localStorage() / page.sessionStorage() (v1.61+)
|
+-- Capturar video en reintentos?
|   --> video: 'on-all-retries' (v1.61+)
|
+-- Verificar headers de seguridad en respuestas?
|   --> apiResponse.securityDetails() (v1.61+)
|
+-- Medir timing de API responses?
|   --> apiResponse.timing() (v1.62+)
|
+-- Esperar animaciones Framer Motion antes de assert?
|   --> locator.waitForFunction() (v1.62+)
|
+-- Test flaky en CI (VRF/duel lifecycle)?
|   --> testConfig.retryStrategy: 'isolated' (v1.62+)

+-- Tests comparten recursos entre workers?
|   --> test locks: { lock: "resource-name" } (v1.63+) — matchmaking, operator wallet
|
+-- Verificar visibilidad de modales wallet?
|   --> locator.visible() (v1.63+) — reemplaza :visible CSS
|
+-- Debugging a11y desde traces?
|   --> trace: { snapshots: { aria: true, screen: true } } (v1.63+)
|
+-- Analizar performance de tests en Chrome DevTools?
|   --> Perfetto reporter (v1.63+) — npx playwright test --reporter=perfetto
|
+-- Parsing programatico de aria snapshots?
|   --> locator.ariaSnapshotJSON() (v1.63+) — JSON en lugar de YAML
|
+-- Screenshot visual mas pequeno?
|   --> WebP format: screenshot: { format: 'webp' } (v1.62+)
|
+-- Auditoria a11y ad-hoc?
|   --> agent-browser a11y [url] (v0.34+) — axe-core nativo
|
+-- Timeout custom en operaciones?
|   --> AbortSignal.timeout(ms) (v1.62+)
|
+-- Evitar auto-scroll que intercepta clicks?
|   --> scroll: 'none' en click actions (v1.62+) — critico para wallet UIs
|
+-- Persistir WebAuthn passkeys entre tests?
|   --> credentials en storageState (v1.62+)
|
+-- Generar tests con AI?
    --> npx playwright init-agents --loop=claude
    --> Adaptar fixtures Web3 manualmente post-generacion

+-- Ver solo fallos y retries exitosos en CI?
    --> --reporter=failures (v1.65) — imprime solo tests problematicos

+-- Test que no puede correr en paralelo?
    --> { lock: '-exclusive-' } (v1.65) — test corre solo sin concurrentes

+-- CDP operation con timeout?
    --> cdpSession.send() con { timeout, signal } (v1.65) — debugging avanzado Web3

+-- test.skip sin funcion vacia?
    --> test.skip('razon') directo (v1.65) — skip condicional sin callback
```

> [!CAUTION]
> **Playwright 1.65 breaking changes CRITICOS para CryptoDuels:**
> - **`inert` blocks clicks**: si los tests intentan clickar elementos con `inert` (loading/disabled), fallaran. Verificar con `locator.isEnabled()` antes de interactuar.
> - **Texto no renderizado excluido de aria**: `getByRole()` con `name` y `ariaSnapshot()` seran mas estrictos. Revisar tests con texto oculto en shadow DOM o slots.
> - **Sharded run**: usar `--pass-with-no-tests` en CI sharded para evitar fallos si un shard no tiene tests.
> Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0

## Validacion de tests

Despues de escribir o modificar tests:

```bash
# Ejecutar tests (pnpm, NO npm)
pnpm exec playwright test --reporter=list

# Si fallan: revisar trace
pnpm exec playwright show-trace

# Verificar flakiness (critico antes de merge)
pnpm exec playwright test --repeat-each=5

# Con failOnFlakyTests en CI
CI=true pnpm exec playwright test
```

## Skills relacionados

| Skill | Cuando usarlo |
|-------|--------------|
| [e2e-testing-patterns](../e2e-testing-patterns/) | Estrategia general E2E, patterns de test |
| [qa-visual](../qa-visual/) | QA visual con agent-browser |
| [agent-browser](../agent-browser/) | Automatizacion browser via CDP |
| [frontend-web3](../frontend-web3/) | Wallet connection, USDC flows, Wagmi v2 |
| [siwe-authentication](../siwe-authentication/) | Autenticacion SIWE (EIP-4361) |
| [react-component-testing](../react-component-testing/) | Tests de componentes con Vitest + RTL |
| [vitest](../vitest/) | Configuracion y patterns Vitest |
