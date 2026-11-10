---
name: react-component-testing
description: >-
  React component testing with Vitest 5.1 + RTL for CryptoDuels. Vitest 5.1:
  --last-failed, --since-last-run, testCase.attempts(), stepFrames,
  vi.waitFor message. Vitest 5: test tags, mockThrow, clearMocks, toMatchTextContent,
  visual regression. jsdom 31.0.0 breaking documented. React 19.3: ViewTransition,
  Fragment Refs. Motion 14: stepFrames. Next.js 16.4.x. Triggers on test component,
  render, userEvent, @testing-library, hook test, QueryClientProvider, fireEvent,
  waitFor, getByRole, renderHook, vitest tags, toMatchScreenshot, RSC,
  --last-failed, --since-last-run, stepFrames. Triggers on test component, render,
  screen, userEvent, @testing-library, hook test, QueryClientProvider, fireEvent,
  waitFor, act, getByRole, findByText, renderHook, vi.mock motion.
scope: frontend
auto_invoke:
  - "Use when relevant: React component testing with Vitest 5.1 + React Testing Library for CryptoDuels Next.js 16.4 App Router"
---

# React Component Testing — CryptoDuels

## Norma vinculante (anti-slop)

La norma del repo es `docs/testing/TESTING-GUIDELINES.md` (reglas T1-T12) y la operativa es `.pi/skills/writing-tests/SKILL.md`; esta skill no las contradice. Principio: *ejercitar el nivel más alto que puede observar el comportamiento, con la mínima cantidad de mocks posible*.

- Se mockea solo el **borde de transporte**: MSW para HTTP, un fake EIP-1193 (`request({ method })`) inyectado en un `WagmiConfig` real para la wallet.
- Prohibido mockear nuestro propio código (`@/wallet/hooks/*`, `@/ws/WebSocketProvider`, `@/shared/lib/*`) y los hooks de wagmi (`useAccount`/`useWriteContract`/`useReadContract`): se renderiza el árbol real de providers y se aserta lo que ve el jugador. El router de framework (`next/navigation`, `next/link`) sí es un borde legítimo.
- Se aserta el efecto observable (elemento en pantalla, estado derivado, mensaje al usuario), nunca `expect(spy).toHaveBeenCalled*` como única aserción.
- Cuerpo de 30-45 líneas, DAMP, un comportamiento por test; si un flujo toca dinero o autenticación de punta a punta, su lugar es Playwright, no jsdom.
- Gate: `pnpm test:hygiene`.

> Verificado: 2026-11-10

## Stack

- Vitest **5.1.x** (stable, 2026-11-02), `@testing-library/react` **16.3.3**, `@testing-library/user-event` **14.6.9**, `@testing-library/jest-dom` **7.0.1**
- Environment: `jsdom` **30.1.3** (repo: `^30.1.3`), globals enabled. Requires Node **22+** (jsdom 30 / jest-dom 7 hard requirement). CryptoDuels runs on Node 24 ✅.
- `@vitest/coverage-v8` **5.x** — V8 provider (not istanbuljs).
- Tailwind **4.x** (pinned), `@shadcn/ui` latest — tokens via CSS variables, zero hex literals
- Next.js **16.4.x** App Router + RSC (stable actual **16.4.3**). Motion v13.x (rebrand of framer-motion, zero React API changes). Framer Motion 14.x available — see Motion 14 section.

> **jsdom 30 — Node.js compatibility** (CRITICO para CryptoDuels): jsdom 30.x requiere Node **>= 22.22.2** (`^22.22.2 || >=26.0.0`). CryptoDuels ejecuta en Node 24 ✅.

## Breaking Changes — jsdom 31.0.0 (CRITICO)

> **jsdom 31.0.0** (2026-11-05, CRITICAL breaking) — [GitHub release](https://github.com/jsdom/jsdom/releases/tag/v31.0.0)

**NO actualizar a jsdom 31 en CryptoDuels aún.** Las siguientes migraciones son necesarias:

1. **Backend de canvas e imágenes**: `canvas` → `@napi-rs/canvas` v1.0.13+. `@napi-rs/canvas` como peer dep, WebP serialization soportado.
2. **CSS parsing, selector matching y computed styles reescritos**: cascade layers, `@nesting`, `@scope`, `@property`, `@font-face`, typed `attr()`, `if()`, `:host`, `::slotted()`, `::part()`, `document.adoptedStyleSheets`. Computed values ahora "live".
3. **HTML/XML parsing asíncrono**: `JSDOM` constructor, `JSDOM.fromURL()`, `JSDOM.fromFile()` pueden retornar documentos PARCIALMENTE parseados. Tests que asumen `document` completo pueden romperse. Workaround: esperar `DOMContentLoaded` o `window.load`.

Mientras tanto, mantén `jsdom@^30.1.3` en package.json. Para migrar a 31: instala `@napi-rs/canvas` como devDependency, actualiza setup.jsdom para usar `DOMParser` asíncrono si es necesario.

## Breaking Changes — Framer Motion 13→14 (MAJOR)

> **Framer Motion 14.x** — [motion CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)

- v14.0.0 removió internal APIs que se restauraron en 13.5.1 para compatibilidad con 13.0-13.4. **Las APIs internas removidas en 14.x NO volverán**.
- CryptoDuels usa motion mock con alias `motion/react` → `src/test/__mocks__/motion.tsx`. Los mocks actuales siguen compatibles con 13.x.
- **No actualizar a 14.x** hasta verificar que los mocks y animaciones de tests no usan APIs removidas.

## Vitest 5.1 — Nuevas Features (2026-11-02)

> [v5.1.0 release](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) (2026-11-02)

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| `--last-failed` | `vitest run --last-failed` — ejecutar solo tests que fallaron en run anterior (CI flaky guard) |
| `--since-last-run` | `vitest run --since-last-run` — ejecutar tests afectados desde última run (CI incremental) |
| `testCase.attempts()` | Acceder al numero de intentos por caso de test en reporters personalizados |
| `vi.waitFor` con `message` | Mensaje descriptivo en waits: `vi.waitFor(() => ..., { message: 'espera X' })` |
| fakeTimers para `node:timers` | Fake timers ahora soportan `node:timers` y `node:timers/promise` (no solo `setTimeout`) |
| Temporal.Instant en `vi.setSystemTime()` | Soporte para Temporal.Instant como tiempo base |
| capture aria snapshot en trace view | aria snapshots ahora aparecen en el trace viewer de Playwright |

## Motion 14.6+ — stepFrames para tests de animación

> [motion CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md) — v14.6.0

```tsx
// Avanza la animación de una fase completa sin esperar frames reales
test('coin flip lands on heads', async () => {
  render(<CoinFlipCoin />);
  const coin = screen.getByRole('img');
  
  // Iniciar animación
  coin.style.transform = 'rotateY(0deg)';
  await stepFrames(360); // gira una vuelta completa
  
  expect(coin.style.transform).toBe('rotateY(360deg)');
});
```

## React 19.3 — ViewTransition, Fragment Refs, browser()

> [React 19.3.0 release](https://github.com/facebook/react/releases/tag/v19.3.0), [19.3.1](https://github.com/facebook/react/releases/tag/v19.3.1)

- **`<ViewTransition />`**: Transiciones entre states sin re-mount. Para tests RTL: verificar que la transición se ejecuta y no causa re-renders inesperados.
- **Fragment Refs**: `React.createRef()` en fragments para referenciar múltiple children sin wrapper.
- **`browser()` API**: Detectar features del navegador en tests (SSR-safe). Útil en tests donde se simula `isBrowser()`.
- **Transiciones independientes (no encadenadas)**: No-enclosed transitions en React 19.3+ — cada transición es independiente.

## Next.js 16.4.x

> Stable actual: **16.4.3** (CryptoDuels) — [Next.js releases](https://github.com/vercel/next.js/releases)

- Security release v16.4.5: 7 moderate advisories (use cache, Cache Components, Edge cookie exposure, Image Optimization, self-hosted pipelining). CVEs en `next/og` (RCE via GHSA-vcvr-r3jv-pc5j) y SSRF en Image Optimization (LOW — branding estático).
- PPR y Cache Components estables — no cambios en tests RTL.

### React & Next.js

- React **19.3.1** (latest) + **React Compiler 1.0 stable** — NO `useMemo`/`useCallback`/`React.memo` in tests or tested code
- Next.js **16.4.x** (stable actual 16.4.3) App Router + RSC + PPR

### Compatibility Matrix

> **Compatibility matrix** (CRITICO para CryptoDuels):
>
> | Package | Version actual (repo) | Ultima estable (ecosistema) | Node ≥ requirement | Match? |
> |---------|---------------|----------------|--------------------|--------|
> | Vitest | **5.0.5** (apps/web, apps/worker, packages/shared) | **5.1.x** | 22+ | ✅ delta 5.1: --last-failed, --since-last-run, stepFrames, testCase.attempts |
> | jsdom | **30.1.3** (apps/web/package.json: `^30.1.3`) | **30.1.3** | **22.22.2+** (30.x) | ✅ latest 30.x — NO 31.x aún |
> | @testing-library/react | **16.3.3** | **16.3.3** | 18+ | ✅ latest |
> | @testing-library/jest-dom | **7.0.1** | **7.0.1** | 22+ (7.0+) | ✅ latest |
> | @testing-library/user-event | **14.6.8** (repo) | **14.6.9** (latest) | 18+ | ✅ sin breaking delta (patch) |

> **@testing-library/react 16.3.3** (2026-08-27): evita el `act()` re-entrant al despachar eventos — reduce los warnings `act(...)` durante `userEvent` dispatch. CryptoDuels actualizado a 16.3.3 (fuente: [RTL v16.3.3 release](https://github.com/testing-library/react-testing-library/releases/tag/v16.3.3), PR [#1468](https://github.com/testing-library/react-testing-library/pull/1468))

### Vitest 5.0.2 — Patch changes vs 5.0.1

| Fix | Impact | Source |
|-----|--------|--------|
| **`expect.toMatchObject` with asymmetric matchers** (#11100) | `expect(actual).toMatchObject({ name: expect.objectContaining(...) })` now works correctly — fixes a long-standing gap in asymmetric matcher support for `toMatchObject` | [PR #11100](https://github.com/vitest-dev/vitest/pull/11100) |
| **Spy stack overflow on `Set.prototype.add`** (#11299) | Spying on `Set.prototype.add` (or other prototype methods) no longer causes infinite recursion — relevant for component tests that instrument Set operations | [PR #11299](https://github.com/vitest-dev/vitest/pull/11299) |
| **Reporter `hanging-process` uses entrypoint ESM** (#11316) | The hanging-process reporter now resolves ESM entrypoints correctly — fix for ESM-first projects |
| **Bind `process` when global is overwritten** (#11343) | When a test overwrites `globalThis.process`, Vitest binds to the real one — prevents crashes in tests that mock `process` |
| **jsdom `Request` with `Blob` body** (#11295) | `new Request(url, { body: blob })` works in jsdom 28+ — relevant for fetch tests in component tests that mock network calls with blobs | [PR #11295](https://github.com/vitest-dev/vitest/pull/11295) |

### Vitest 5.0.1 — Patch changes vs 5.0.0

| Feature | Impact |
|---------|--------|
| **Test locks** — `test.lock()` serializes tests, preventing race conditions on shared state (file-system, network, database) | New: use for tests that touch shared resources (DB, file system, network) |
| **Playwright trace UI improvements** — trace attempts selector moved to viewer header; focused trace view layout mode (PRs [#11189](https://github.com/vitest-dev/vitest/issues/11189), [#11190](https://github.com/vitest-dev/vitest/issues/11190)) | UI polish for Playwright trace debugging |
| **`vitest list` exits 1 on collection failure** + keeps parse error details in static collection (PRs [#11145](https://github.com/vitest-dev/vitest/issues/11145), [#11150](https://github.com/vitest-dev/vitest/issues/11150)) | Better error reporting in CI |
| **Avoid recursive prototype in automocking** (PR [#11195](https://github.com/vitest-dev/vitest/issues/11195)) | Bug fix — prevents infinite loops in deep automock scenarios |
| **Snapshot: report obsolete keys next to skipped tests** (PR [#11157](https://github.com/vitest-dev/vitest/issues/11157)) | Snapshot debugging: obsolete keys shown next to skipped tests |
| **fakeTimers: force `queueMicrotask`/`nextTick` in `toNotFake`** (PR [#11261](https://github.com/vitest-dev/vitest/issues/11261)) | Bug fix — fake timers no longer hijack native microtasks |
| **`toMatchAriaSnapshot` return value fixed** (PR [#11208](https://github.com/vitest-dev/vitest/issues/11208)) | Bug fix — matcher now correctly returns boolean |
| **`deepMerge` prototype handling fixed** (PR [#11215](https://github.com/vitest-dev/vitest/issues/11215)) | Bug fix — prototype pollution avoided in config merging |

### Vitest 5.0.5 — Patch changes vs 5.0.4

| Change | Impact | Source |
|--------|--------|--------|
| **Keep vite default fs.deny with api token file** | Vitest's default `fs.deny` list now preserves `api_token` files — prevents false-positive denial in test runner file access. CryptoDuels API token mocks now work without config override. | [v5.0.5 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.5) |
| **Handle quoted file names in --changed** (#11395) | `vitest run --changed` now correctly handles filenames with spaces or quotes. Useful for CI workflows that reference test files. | [v5.0.5 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.5) |
| **Skip builtin loading in async leak detector** | The async leak detector (`--detect-async-leaks`) skips Node.js builtin modules — faster detection for tests with WS/timer code. | [v5.0.5 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.5) |
| **Run hook cleanups when a later hook fails** (#11366) | `afterEach`/`aroundEach` cleanup hooks now run even when a later test hook fails — critical for resource cleanup (DB connections, temp files). | [v5.0.5 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.5) |
| **Release mocks of finished test files** (#11367) | Mock state is released when a test file finishes — prevents memory leaks in long test suites (CI runs with many test files). | [v5.0.5 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.5) |
| **Abort all running tests on cancel** (#11368) | Ctrl+C now immediately aborts all running tests instead of waiting — faster interactive dev experience. | [v5.0.5 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.5) |
| **Browser: ignore synthetic pagehide events** (#11370) | Browser tests no longer trigger on synthetic `pagehide` events — prevents false navigation in Puppeteer/Playwright browser tests. | [v5.0.5 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.5) |

### Vitest 5.0.4 — Patch changes vs 5.0.3

| Change | Impact | Source |
|--------|--------|--------|
| **`fsModuleCache` enabled by default** | Filesystem module cache now on by default — faster test runs with cached module resolution. No config change needed. | [v5.0.4 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) |
| **`test.ui.theme` experimental** | Experimental config for trace viewer theming. Does not affect test behavior. | [v5.0.4 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) |
| **Highlight selector on multi-match** | Trace viewer now highlights all matched selectors when multiple elements match. Improves debugging of ambiguous queries. | [v5.0.4 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) |
| **`--changed` counter** | Shows count of affected tests when using `--changed`. Useful in CI for understanding test scope. | [v5.0.4 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) |
| **`cache-deps` option** | Experimental option to cache dependencies. | [v5.0.4 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) |
| **Fit/Zoom in trace viewer** | Trace viewer now supports fit-to-screen and zoom controls. | [v5.0.4 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) |
| **Run fails on git/location filter errors** | Fixed: `git` filter with no git repo, or `location` filter with invalid range, now fails the run cleanly instead of hanging. | [v5.0.4 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) |

### Vitest 5.0.3 — Patch changes vs 5.0.2

> ⚡ **CRITICAL for CryptoDuels**: These two fixes address flaky test behavior in `--repeats` and `test.fails` scenarios.

| Fix | Impact | Source |
|-----|--------|--------|
| **`result.status` isolated between `--repeats` runs** (#11218) | Each repeated run now gets an isolated result status — fixes false positives in flaky test detection when running with `--repeats`. CryptoDuels uses `--repeats` in CI to detect race conditions. | [PR #11218](https://github.com/vitest-dev/vitest/pull/11218) |
| **No retry when `test.fails` expected fails** (#11219) | When `test.fails` expects a failure but the test actually fails, Vitest no longer retries and masks the failure. Critical: previously a broken `test.fails` assertion could silently pass. | [PR #11219](https://github.com/vitest-dev/vitest/pull/11219) |
| **Cache key generators scoped per project** | Multi-project setups now get correct cache isolation. Not applicable to single-project CryptoDuels, but protects future monorepo scaling. | [v5.0.3 release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.3) |

### Vitest 5.0.0 — Breaking changes (all audited ✅, migrated 2026-09-15)

All 5.0.0 breaking changes audited and handled during migration (commit db098455):

1. **Node 22 + Vite 6.4+** — ✅ CryptoDuels on Node 22.23.2
2. **`toHaveTextContent` strict exact match** → use `toMatchTextContent` for substring matching
3. **`vi.mock` hoisting: top-level only** — already follows convention ✅
4. **`clearMocks: true` default** — explicitly set to `false` in config (see below) ✅
5. **`vitest list` static parsing** — adopted ✅
6. **Reporters → `.vitest/` directory** — internal, no action needed ✅
7. **`@vitest/runner` inlined** — no direct imports ✅
8. **`@vitest/coverage-v8`** — new coverage provider (not istanbuljs) ✅
9. **`expect.poll` fails when function didn't resolve in time** — timeout behavior change
10. **`webdriverio` package removed**
11. **Remove deprecated entry points** — import paths can change
12. **Remove sequential test/suite options** in favor of concurrent
13. **Benchmark public API rewritten**
14. **Coverage provider switched to `@vitest/coverage-v8`** — ✅ adopted
15. **Async assertions NOT awaited now FAIL** — audited ✅

> **`clearMocks: false`**: Vitest 5 defaults `clearMocks` to `true`, which also clears module-load mock calls (production-leak guard tests assert calls made at import time). CryptoDuels explicitly sets `clearMocks: false` to preserve import-time assertions. See [PR #10613](https://github.com/vitest-dev/vitest/pull/10613) for the default change. 5.0.5: no changes to this behavior.

### React 19 updates

> **React 19.2.7 form deprecation**: `FormEvent` is deprecated in favor of `SubmitEvent` for form handler types. When typing form onSubmit callbacks:
> ```tsx
> // ❌ Deprecated in 19.2.7
> function MyForm({ onSubmit }: { onSubmit: (e: React.FormEvent) => void }) {}
> // ✅ Use SubmitEvent
> function MyForm({ onSubmit }: { onSubmit: (e: React.SubmitEvent) => void }) {}
> ```
> Note: this is a type deprecation only — it doesn't affect runtime behavior in tests.

> **React 19.2.7 Server Actions FormData fix** (#36566): Missing `FormData` entries in Server Actions was a regression introduced in 19.2.6. Fixed in 19.2.7. When testing Server Actions that receive FormData, ensure the mock properly constructs `FormData` with all expected keys. Tests using `vi.mock('next/actions', ...)` should verify the FormData payload matches what the browser sends — the fix ensures `formData.get()` / `formData.getAll()` return correct values.

> **React 19.2.8 RSC performance** (#37087): Performance improvements when decoding in React Server Components (FlightReply). This is a backend optimization for the RSC protocol — no test behavior changes, but test runs with heavy Server Component rendering may be slightly faster.

> **React Compiler compliance**: Do NOT use `useMemo`, `useCallback`, or `React.memo` in test helpers or test wrappers. The compiler handles memoization automatically.

> **`act` in React 19**: Import from `@testing-library/react` or `react` — NOT from `react-dom/test-utils` (deprecated). React 19 downgrades unwrapped-update warnings from `console.error` → `console.warn`. `render`, `renderHook`, and `fireEvent` are already wrapped in `act` by RTL — only use explicit `act()` for imperative state updates inside `renderHook`.

## 1. Setup

### Install

```bash
pnpm add -D vitest @testing-library/react @testing-library/user-event @testing-library/jest-dom @vitest/coverage-v8 jsdom @vitejs/plugin-react
```

### `apps/web/vitest.config.mts`

```ts
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      'motion/react': path.resolve(import.meta.dirname, 'src/test/__mocks__/motion.tsx'),
    },
  },
  test: {
    clearMocks: false,           // preserve import-time mock assertions
    environment: 'jsdom',
    globals: true,
    pool: 'forks',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['**/*.property.test.{ts,tsx}'],
    css: false,
    env: { NEXT_PUBLIC_MOCK_MODE: 'true' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'node_modules/', 'dist/', '.next/',
        '**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}',
        '**/*.property.test.{ts,tsx}',
        '**/*-test-harness.{ts,tsx}',
        '**/types.ts', 'src/test/**', 'src/**/*.d.ts',
      ],
      thresholds: {
        statements: 87.76,
        branches: 83.82,
        functions: 88.06,
        lines: 89.38,
      },
    },
  },
});
```

> **GATE-A**: Coverage thresholds are enforced in CI. Baseline: stmts 87.76 / branches 83.82 / funcs 88.06 / lines 89.38. Floors = baseline − 2pp. Floors may only be raised by dedicated PRs, never lowered.

> **Motion mock**: `src/test/__mocks__/motion.tsx` replaces `motion/react` via `resolve.alias`. Strips motion-only props, preserves `style`, exposes `LazyMotion`/`MotionConfig` as data-attributes, provides `useMotionValue`/`useTransform`/`useSpring`. No separate Framer Motion mock boilerplate needed.

### `src/test/setup.ts`

```ts
import '@testing-library/jest-dom';
```

## 2. File Conventions

- Unit: `src/lobby/ui/GameCard.test.tsx` (next to component)
- Integration: `src/wallet/__tests__/deposit-flow.test.tsx` (multi-component)
- Shared test utils: `src/test/render-utils.tsx`
- Motion mock: `src/test/__mocks__/motion.tsx`
- Property tests: `src/**/*.property.test.{ts,tsx}` (excluded from main config, has separate config)
- Multi-test-config setup: `apps/web/vitest.config.mts` (unit), `apps/web/vitest.property.config.ts` (property-based), `apps/worker/vitest.config.ts` (unit), `apps/worker/vitest.integration.config.ts` (integration)

## 3. Basic Patterns

### render + screen

```tsx
import { render, screen } from '@testing-library/react';
import { GameCard } from '@/lobby/ui/GameCard';

it('renders game name and marks active state', () => {
  render(<GameCard game={mockGame} isActive={true} onClick={vi.fn()} />);

  expect(screen.getByRole('button', { name: /cara o cruz/i })).toBeInTheDocument();
  expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
});
```

### userEvent (prefer over fireEvent)

```tsx
import userEvent from '@testing-library/user-event';

it('calls onClick when clicked', async () => {
  const onClick = vi.fn();
  const user = userEvent.setup();
  render(<GameCard game={mockGame} onClick={onClick} />);

  await user.click(screen.getByRole('button'));
  expect(onClick).toHaveBeenCalledOnce();
});
```

### Async: findBy / waitFor / toMatchTextContent

```tsx
// findBy = getBy + waitFor — use for elements that appear after async ops
const heading = await screen.findByRole('heading', { name: /saldo/i });

// waitFor for assertions that need polling
await waitFor(() => {
  expect(screen.getByText('100.00')).toBeVisible();
});

// toMatchTextContent for substring matching (Vitest 5+)
// toHaveTextContent requires exact match in Vitest 5
expect(screen.getByRole('heading')).toMatchTextContent(/balance/i);
```

### Test locks (Vitest 5.0.1)

For tests that touch shared resources (file system, network, database):

```tsx
test('serial test with lock', { lock: true }, async () => {
  // ... test body
});
```

### mockThrow (Vitest 5.0)

```tsx
const sendTx = vi.fn();
sendTx.mockThrowOnce(new Error('User rejected'));
```

### Test tags (Vitest 5.0)

```tsx
describe('lobby', { tags: ['frontend', 'ui'] }, () => {
  test('renders game card', { tags: ['quick'] }, () => {});
  test('filters by tier', { tags: ['ui'] }, () => {});
});

// Run subsets
// vitest run --tags frontend,ui
// vitest run --tags quick
// vitest run --exclude-tags db
```

### aroundEach / aroundAll with test.extend (Vitest 5.0)

```tsx
const test = baseTest.extend({
  db: async ({}, { onCleanup }) => {
    const db = await createTestDatabase();
    onCleanup(() => db.close());
    return db;
  },
});

test.aroundEach(async (runTest, { db }) => {
  await db.transaction(runTest);
});
```

### detect-async-leaks

Run with `vitest --detect-async-leaks` or `detectAsyncLeaks: true` in config. Catches promises/timers resolving after test ends — critical for WS/timer code.

### --repeats CLI

```bash
vitest run --repeats 5
```

## 4. CryptoDuels Component Examples

### TierCard — selection state

```tsx
it('shows prize pool and fee', () => {
  render(<TierCard tier={tier} isSelected={false} onClick={vi.fn()} />);
  expect(screen.getByText(/ganar 1\.94/i)).toBeInTheDocument();
});

it('aria-pressed reflects selection', () => {
  const { rerender } = render(<TierCard tier={tier} isSelected={false} onClick={vi.fn()} />);
  rerender(<TierCard tier={tier} isSelected={true} onClick={vi.fn()} />);
  expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
});
```

### BalanceCard — Link rendering

```tsx
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: React.ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

it('renders balance and action links', () => {
  render(<BalanceCard balance="50.00" />);
  expect(screen.getByText('50.00')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /depositar/i })).toHaveAttribute('href', '/wallet/deposit');
});
```

## 5. Hook Testing

```tsx
import { renderHook, act } from '@testing-library/react';

it('tracks selected game', () => {
  const { result } = renderHook(() => useGameSelection('coin-flip'));
  expect(result.current.selectedId).toBe('coin-flip');

  act(() => {
    result.current.select('dice');
  });

  expect(result.current.selectedId).toBe('dice');
});

// Async hook
it('loads data asynchronously', async () => {
  const { result } = renderHook(() => useMyAsyncHook(), { wrapper: TestProviders });
  await waitFor(() => expect(result.current.isLoaded).toBe(true));
});
```

## 6. TanStack Query

### Reusable test wrapper (`src/test/render-utils.tsx`)

```tsx
function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

function TestProviders({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={makeQueryClient()}>{children}</QueryClientProvider>;
}

export function renderWithQuery(ui: React.ReactElement, options?: RenderOptions) {
  return render(ui, { wrapper: TestProviders, ...options });
}
```

### Usage

```tsx
it('displays balance from query', async () => {
  renderWithQuery(<BalanceCard balance="42.00" />);
  expect(screen.getByText('42.00')).toBeInTheDocument();
});

// Hook + Query
it('fetches duel history', async () => {
  const { result } = renderHook(() => useDuelHistory(), { wrapper: TestProviders });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toHaveLength(3);
});
```

## 7. Accessibility

```tsx
screen.getByRole('button', { name: /conectar wallet/i });
screen.getByRole('dialog', { name: /depositar usdc/i });
screen.getByRole('status');

expect(element).toBeVisible();
expect(element).toHaveAccessibleName('Depositar');
expect(element).toHaveFocus();
expect(element).toBeDisabled();

// Keyboard navigation
await user.keyboard('{Tab}');
expect(screen.getByRole('button', { name: /depositar/i })).toHaveFocus();
```

### jest-dom 7.0 matchers

```ts
// Multiple element query matchers
expect(screen.container).toContainAnyByRole(['img', 'button']);
expect(screen.getByRole('status')).toContainOneByRole('alert');

// toMatchAriaSnapshot — fixed return value in 5.0.1 (PR #11208)
expect(element).toMatchAriaSnapshot(`
  - button: "Connect Wallet"
    - img
`);
```

## 8. Server Components & Server Actions

| Layer | How to test |
|-------|-------------|
| Async Server Component | Skip — use Playwright E2E |
| Sync Server Component | Render directly with RTL |
| Client children | Extract and test with RTL |
| Data-fetching logic | Test the `async function` directly |
| `'use server'` action | Test as plain async function; mock from client tests |

```tsx
// DON'T: render(<Page />) where Page is async
// DO: test the client child
render(<LobbyContent games={mockGames} onSelect={vi.fn()} />);
```

### Mock next/navigation

```tsx
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/lobby',
  useSearchParams: () => new URLSearchParams(),
}));
```

## Reference material

Contenido avanzado (secciones 9–15) en [`references/web3-rsc-testing.md`](references/web3-rsc-testing.md): Viem/Wagmi mocking, Motion, coverage gates, multi-config, RSC/testing, jsdom 30, visual regression, anti-patterns.