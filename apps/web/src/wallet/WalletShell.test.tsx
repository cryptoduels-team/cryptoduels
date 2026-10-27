/**
 * WalletShell tests — root wallet provider router. Selects between the mock
 * provider (NEXT_PUBLIC_MOCK_MODE=true) and the real Web3 provider via a
 * single `IS_MOCK_MODE` env read. Both branches use `next/dynamic` so the
 * unused bundle is never downloaded.
 *
 * Engram tech-debt closed: engram #1255 originally deferred this file because
 * the dynamic-import branches required mocking `next/dynamic`. Pattern now
 * applied (consistent with the mock-and-capture approach established in
 * PR #349 for controlled-prop callbacks): we replace `next/dynamic` with a
 * synchronous stub so both branches are reachable from a render assertion.
 *
 * Coverage targets:
 *  - IS_MOCK_MODE=true → mock provider rendered, children passed through.
 *  - IS_MOCK_MODE=false → web3 provider rendered, children passed through.
 */

import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// === Mocks ===

// `next/dynamic` returns a lazy component. In jsdom the loader promise stays
// pending forever (no Suspense boundary in the page) so the dynamic component
// never renders. Replace with a synchronous identity factory that invokes the
// loader inline and returns whatever the loader returns. The loader here is
// `() => import(...).then(m => m.Component)` — Promise.then is fine because
// the inner module imports are also mocked below.
vi.mock('next/dynamic', () => ({
  // Synchronously resolve the loader's mocked module value via a render-time
  // Suspense-free shim. Vitest module cache makes the .then(m => …)
  // synchronous-after-evaluation: the awaited modules are already in cache
  // because we vi.mock'd both inner modules above.
  default: (loader: () => Promise<any>): React.ComponentType<{ children?: ReactNode }> => {
    let resolved: React.ComponentType<{ children?: ReactNode }> | null = null;
    // R3 cross-model MEDIUM: surface loader rejections instead of silently
    // returning null. Without `.catch`, a typo in the import string or a
    // future vi.mock factory that throws on evaluation would manifest as a
    // generic 4500ms timeout on findBy* with no actionable diagnostic.
    void loader()
      .then((c: React.ComponentType<{ children?: ReactNode }>) => {
        resolved = c;
      })
      .catch((err) => {
        console.error('[next/dynamic test stub] loader rejected:', err);
        throw err;
      });
    return function DynamicStub(props: { children?: ReactNode }) {
      if (!resolved) return null;
      const Resolved = resolved;
      return <Resolved {...props} />;
    };
  },
}));

// Stub both code-split branches as observable identities.
vi.mock('@/wallet/context/MockWalletShellInner', () => ({
  MockWalletShellInner: ({ children }: { children: ReactNode }) => (
    <div data-testid="mock-branch">{children}</div>
  ),
}));

vi.mock('@/wallet/providers/Web3Provider', () => ({
  Web3Provider: ({ children }: { children: ReactNode }) => (
    <div data-testid="web3-branch">{children}</div>
  ),
}));

// === SUT (imported AFTER mocks) ===

import { importWithMockMode, resetMockMode } from '@/test/mock-mode';
import type { WalletShell as WalletShellType } from '@/wallet/WalletShell';

type WalletShellModule = { WalletShell: typeof WalletShellType };

// IS_MOCK_MODE is a module-level constant, so the shell exists in two forms.
// Each test renders the one matching the mode it used to assign to the mock.
let WalletShellMock: typeof WalletShellType;
let WalletShellLive: typeof WalletShellType;

beforeEach(async () => {
  ({ WalletShell: WalletShellMock } = await importWithMockMode<WalletShellModule>(
    '@/wallet/WalletShell',
    true,
  ));
  ({ WalletShell: WalletShellLive } = await importWithMockMode<WalletShellModule>(
    '@/wallet/WalletShell',
    false,
  ));
});

afterEach(() => {
  vi.clearAllMocks();
  resetMockMode();
});

describe('WalletShell — IS_MOCK_MODE branch', () => {
  it('WS.1 — IS_MOCK_MODE=true: renders MockWalletShellInner branch with children', async () => {
    render(
      <WalletShellMock>
        <span data-testid="child">app</span>
      </WalletShellMock>,
    );
    // Wait a microtask for the dynamic loader stub to resolve.
    // R3 cross-model LOW: `findByTestId` is RTL's async query — it polls with
    // retries up to 4500ms. The previous manual `await Promise.resolve()`
    // ceremony was cargo-cult; the find* retry loop drains the microtask
    // queue naturally.
    const mockBranch = await screen.findByTestId('mock-branch');
    expect(mockBranch).toBeInTheDocument();
    expect(screen.getByTestId('child')).toHaveTextContent('app');
    // Web3 branch must NOT render in mock mode.
    expect(screen.queryByTestId('web3-branch')).not.toBeInTheDocument();
  });

  it('WS.2 — IS_MOCK_MODE=false: renders Web3Provider branch with children', async () => {
    render(
      <WalletShellLive>
        <span data-testid="child">app</span>
      </WalletShellLive>,
    );
    // R3 cross-model LOW: `findByTestId` is RTL's async query — it polls with
    // retries up to 4500ms. The previous manual `await Promise.resolve()`
    // ceremony was cargo-cult; the find* retry loop drains the microtask
    // queue naturally.
    const web3Branch = await screen.findByTestId('web3-branch');
    expect(web3Branch).toBeInTheDocument();
    expect(screen.getByTestId('child')).toHaveTextContent('app');
    // Mock branch must NOT render in real mode.
    expect(screen.queryByTestId('mock-branch')).not.toBeInTheDocument();
  });
});

describe('WalletShell — children pass-through identity', () => {
  it('WS.3 — multiple children rendered intact in mock branch', async () => {
    // Explicit precondition — matches WS.1/WS.2/WS.4 pattern (R3 cross-model
    // LOW: don't rely on beforeEach default implicitly).
    render(
      <WalletShellMock>
        <span data-testid="one">1</span>
        <span data-testid="two">2</span>
      </WalletShellMock>,
    );
    // R3 cross-model LOW: `findByTestId` is RTL's async query — it polls with
    // retries up to 4500ms. The previous manual `await Promise.resolve()`
    // ceremony was cargo-cult; the find* retry loop drains the microtask
    // queue naturally.
    expect(await screen.findByTestId('mock-branch')).toBeInTheDocument();
    expect(screen.getByTestId('one')).toHaveTextContent('1');
    expect(screen.getByTestId('two')).toHaveTextContent('2');
  });

  it('WS.4 — multiple children rendered intact in web3 branch', async () => {
    render(
      <WalletShellLive>
        <span data-testid="one">1</span>
        <span data-testid="two">2</span>
      </WalletShellLive>,
    );
    // R3 cross-model LOW: `findByTestId` is RTL's async query — it polls with
    // retries up to 4500ms. The previous manual `await Promise.resolve()`
    // ceremony was cargo-cult; the find* retry loop drains the microtask
    // queue naturally.
    expect(await screen.findByTestId('web3-branch')).toBeInTheDocument();
    expect(screen.getByTestId('one')).toHaveTextContent('1');
    expect(screen.getByTestId('two')).toHaveTextContent('2');
  });
});
