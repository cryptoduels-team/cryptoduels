# playwright-best-practices — material de referencia

## Playwright 1.60–1.62 — Novedades y breaking changes

### v1.61 (Jun 2026) — Features nuevas

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| WebAuthn passkeys (`browserContext.credentials`) | Testing de login con biométrico / passwordless (futuro Ronin Waypoint) |
| `apiResponse.securityDetails()` / `serverAddr()` | Verificar headers de seguridad (CSP, HSTS) en respuestas HTTP mockeadas |
| Video modes `on-all-retries`, `retain-on-first-failure` | Captura de video solo cuando importa — sin ruido en tests que pasan |
| `fullConfig.argv` / `fullConfig.failOnFlakyTests` | Acceder a flags CLI y config fraky desde `fullConfig` dentro de specs |
| `-G` shorthand | Abre Playwright Codegen con `-G` (mas rapido para QA ad-hoc) |
| HAR+trace incluyen WebSocket requests | Debug de matchmaking/WS ahora tiene coverage full en traces |

### v1.60 (May 2026) — Breaking changes

**Opciones removidas (deja de funcionar):**

| Removido | Reemplazo |
|----------|-----------|
| `Locator.ariaRef()` | Usar `getByRole()` directamente, o `locator.ariaSnapshot()` para snapshots de accesibilidad |
| `handle` option en `exposeBinding()` | Pasar datos via `page.evaluate()` |
| `logger` option en `connect()`/`connectOverCDP()` | Configurar logging a nivel de `playwright.config.ts` |
| `videosPath` / `videoSize` context options | Usar `video` en `use` de `playwright.config.ts` |

> **Impacto en CryptoDuels**: si el test suite tiene llamadas a `ariaRef()`, `exposeBinding({ handle })`, o `newContext({ videosPath })`, fallara al actualizar a 1.60+.

### v1.59 (Apr 2026) — Recall

Screencast API (`page.screencast`), `browser.bind()` para sesiones compartidas Playwright-CLI/MCP, CLI debugger (`--debug=cli`), CLI trace analysis (`npx playwright trace`), async disposables (`await using`), `browserContext.setStorageState()`, AI-optimized accessibility snapshots.

### v1.62 (Jul 2026) — Features nuevas

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| **AbortSignal en operaciones y assertions** | Timeout custom en tests de wallet / RPC calls largos: `page.goto(url, { signal: AbortSignal.timeout(30_000) })`, `expect(locator).toBeVisible({ signal: AbortSignal.timeout(10_000) })` |
| **WebP screenshots** | Cambiar snapshots visuales de `.png` a `.webp` para reducir espacio en CI: `screenshot: { format: 'webp' }`, `toHaveScreenshot('homepage.webp')` |
| **WebStorage API** (`page.localStorage`/`page.sessionStorage`) | Inspeccionar/inyectar datos de auth session en page sin `addInitScript` — útil para debug de SIWE token tras autenticacion |
| `testConfig.retryStrategy: 'isolated'` | Reintento de tests flaky al final en un solo worker — ideal para flaky tests de VRF/duel lifecycle que no compiten en parallelismo |
| `locator.waitForFunction()` | Esperar until element function returns truthy — util para Framer Motion animations antes de hacer assertions |
| `Reporter.preprocess()` | Marcar tests como skipped desde reporter, util para skip condicional basado en entorno (ej. skip accessibility si no se puede cargar axe) |
| `apiResponse.timing()` | Timing info for API responses — mide latencia real de RPC/mocks, util para debug de perf en tests USDC |
| **Playwright MCP + CLI bundleados** | `npx playwright mcp` (MCP server) + `npx playwright cli` (CLI agentic). Controlar test suite desde CLI/MCP — uso ad-hoc para QA rapida. Se integra con agent-browser flow |
| **`credentials` en storageState** | Persistir WebAuthn passkeys entre browser contexts via `browserContext.storageState({ credentials: [...] })` — útil para testear Ronin Waypoint passkey login en el futuro |
| **Scroll action option (`'auto'`/`'none'`)** | Desactivar auto-scroll de Playwright en acciones — critico para wallet UIs donde el auto-scroll puede interceptar clicks de botones de approve/deposit. Usar: `{ scroll: 'none' }` |
| `mergeFiles` reporter option | Group test steps by file in HTML report instead of by test — useful for CI reports with hundreds of small component tests |
| **Component testing estable** (`mount()` fixture) | Component testing integrado en `@playwright/test` (reemplaza `@playwright/experimental-ct-*` removidos). Ver `testing-patterns/component-testing.md` para migrate |

**Breaking 1.62**: Debian 11 no soportado mas. `@playwright/experimental-ct-react`/`-vue`/`-svelte` **REMOVED** — usar `import { test, expect } from '@playwright/test'` con fixture `mount()` integrado (component testing estable).

> **Parche 1.62.1 (2026-07-30)**: fixes de accessibility snapshots relevantes para auditorias a11y — #41985 (nombre de button perdido cuando el texto esta anidado en spans con SVG `aria-hidden`) y #42013 (elementos accionables de tipo image no presentados en el snapshot). Fuente: https://github.com/microsoft/playwright/releases/tag/v1.62.1


### v1.64 (Oct 2026) — Features nuevas

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| **WebMCP** (`page.webmcp()` / `frame.webmcp()`) | Testear tools que la página registra vía la API experimental WebMCP. Playwright MCP los expone como `webmcp_<tool>`. Opt-out: `--no-webmcp`. playwright-cli: `webmcp-list` / `webmcp-call`. Relevante para integración con agent-browser (Agentation toolbar registra tools via WebMCP — ver [agent-browser](../agent-browser/)). |
| **Video `style` CSS** (reemplaza `fontSize`) | CSS in-line para personalizar point/highlight/title en videos: `video: { style: 'font-size: 12px; background: rgba(0,0,0,0.6)' }`. `fontSize` ahora DEPRECATO. Ideal para grabar duel flows en CI con tipografía legible. |
| **Video `fps` custom** | Control de framerate en video config: `video: { fps: 15 }`. Reducir framerate para archivos mas pequeños en CI. |
| **`testProject.default`** | Proyectos configurados pero sin ejecutarse por defecto. Ideal para setup mobile-vs-desktop: definir project mobile con `{ testMatch: '*.mobile.spec.ts' }` y `{ default: true }` para no ejecutar mobile si no se quiere. |
| **Video `on-first-failure`** | Nuevo mode: video solo se graba al primer fallo, no en retries. Reduce artefactos en CI sin perder debug capability. |

> **BREAKING note**: `fontSize` en video config es DEPRECATO en 1.64.0 — migrar a `style` CSS. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0

### v1.64.1 (Oct 2026) — Bugfixes

1.64.1 (2026-10-14): sin breaking changes, sin nuevas features — solo bugfixes y mejoras menores. Ver [release notes](https://github.com/microsoft/playwright/releases/tag/v1.64.1).

### v1.65 (Nov 2026) — Estable con 10 notable changes

1.65.1 (2026-11-13) es la ultima estable: patch, 2 bugfixes, sin features ni breaking. 1.65.0 (2026-11-05) trae 10 notable changes y nuevas features. Ver [release notes 1.65.1](https://github.com/microsoft/playwright/releases/tag/v1.65.1) y [1.65.0](https://github.com/microsoft/playwright/releases/tag/v1.65.0).

**Breaking changes:**

| Cambio | Impacto CryptoDuels |
|--------|---------------------|
| **TypeScript `useDefineForClassFields`**: se respeta el flag. Inicializadores que leen params del constructor fallan. | Revisar fixtures de test que usen class fields con `this` en inicializadores. |
| **Acciones esperan `inert`**: `locator.click()` timeout si el elemento tiene `inert`. | Botones con `inert` (loading, disabled visual) ya no se pueden clickar. Verificar elementos interactivos no tengan `inert` durante interaccion. |
| **Cookie matching RFC 6265**: `browserContext.cookies()` ya no retorna host-only cookies para subdominios. | Si los tests verifican cookies de subdominios, ajustar expectations al RFC 6265 estricto. |
| **Proxy credentials**: ya no se envían a websites. | Si se usan proxies en tests, las credenciales ya no se envian a los sites. |
| **Texto no renderizado excluido de aria snapshots y accessible names**. | **CRITICO**: `getByRole()` con `name` y `ariaSnapshot()` pueden cambiar resultados si hay texto oculto en shadow DOM o slots. Revisar todos los tests que dependen de nombres accesibles con texto oculto. |
| **CSS/SCSS imports en tests**: ahora se cargan como módulos vacíos. El archivo DEBE existir. | Asegurarse que todos los archivos importados en tests existan. |
| **Sharded run**: falla con "No tests found" si ningún shard tiene tests. | Usar `--pass-with-no-tests` en CI sharded. |

**Nuevas features:**

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| **`failures` reporter** | `--reporter=failures`: imprime solo fallos y retries con exito. Ideal para CI. |
| **`lock: '-exclusive-'`** | Test que corre solo sin concurrentes. Util para tests que no pueden correr en paralelo. |
| **`cdpSession.send()` con `timeout` y `signal`** | Control CDP directo con timeout y AbortSignal. Util para debugging avanzado Web3. |
| **`test.skip()`/`test.fail()` solo con descripcion** | `test.skip('razon')` sin funcion callback. Mas limpio para skips condicionales. |

### v1.64 — Notas de breaking changes adicionales

- **`--update-snapshots=missing` ahora PASA el run**: peligroso en CI. No usar este flag en pipelines CI. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0
- **Iframes ocultos**: elementos dentro cuentan como hidden. Ajustar selectors o visibilidad de iframes en tests. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0
- **`screen` en device descriptors**: `window.screen` cambia con emulacion. Ajustar expectations si los tests usan `window.screen` dimensions. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0

---

