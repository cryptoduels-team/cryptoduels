/**
 * WsShell tests — conditional WebSocketProvider wrapper. Covers all 3 branches:
 *   1. IS_MOCK_MODE=true → passthrough (no provider).
 *   2. NEXT_PUBLIC_WS_URL='' (or undefined) → passthrough (no provider).
 *   3. Real mode + wsUrl set → WebSocketProvider wraps children.
 *
 * Uses the next/dynamic synchronous mock pattern established in WalletShell
 * test (engram #1284 — closes engram tech-debt #1255 originally deferred for
 * needing dynamic-import mocking).
 */

import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// === Mocks ===

const { mockEnv } = vi.hoisted(() => ({ mockEnv: { IS_MOCK_MODE: true } }));

vi.mock('@/shared/lib/env', async (importOriginal) => ({
  // Spread the real module so every export it gains stays available to the
  // component under test. Enumerating only the exports this test overrides is
  // what let a new export (assertMockMode) break unrelated suites silently.
  ...(await importOriginal<typeof import('@/shared/lib/env')>()),
  get IS_MOCK_MODE() {
    return mockEnv.IS_MOCK_MODE;
  },
}));

// next/dynamic synchronous stub — see WalletShell.test.tsx for full rationale.
vi.mock('next/dynamic', () => ({
  default: (loader: () => Promise<any>): React.ComponentType<{ children?: ReactNode }> => {
    let resolved: React.ComponentType<{ children?: ReactNode }> | null = null;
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

// Stub the WebSocketProvider as an observable identity — we only assert it
// renders, not its internal behaviour (that's WebSocketProvider's own test).
vi.mock('@/ws/WebSocketProvider', async (importOriginal) => ({
  // Spread the real module so every export it gains stays available to the
  // component under test. Enumerating only the exports this test overrides is
  // what let a new export (assertMockMode) break unrelated suites silently.
  ...(await importOriginal<typeof import('@/ws/WebSocketProvider')>()),
  WebSocketProvider: ({ children }: { children: ReactNode }) => (
    <div data-testid="ws-provider-branch">{children}</div>
  ),
}));

// === SUT (imported AFTER mocks) ===

import { WsShell } from '@/ws/WsShell';

const ORIGINAL_WS_URL = process.env.NEXT_PUBLIC_WS_URL;

beforeEach(() => {
  mockEnv.IS_MOCK_MODE = true;
  // Default to empty so the passthrough branch fires unless a test sets it.
  process.env.NEXT_PUBLIC_WS_URL = '';
});

afterEach(() => {
  process.env.NEXT_PUBLIC_WS_URL = ORIGINAL_WS_URL;
  vi.clearAllMocks();
});

describe('WsShell — passthrough branches', () => {
  it('WSH.1 — IS_MOCK_MODE=true: passthrough (no WebSocketProvider rendered)', () => {
    mockEnv.IS_MOCK_MODE = true;
    process.env.NEXT_PUBLIC_WS_URL = 'wss://example.test/ws'; // even with URL set
    render(
      <WsShell>
        <span data-testid="child">app</span>
      </WsShell>,
    );
    expect(screen.getByTestId('child')).toHaveTextContent('app');
    expect(screen.queryByTestId('ws-provider-branch')).not.toBeInTheDocument();
  });

  it('WSH.2 — IS_MOCK_MODE=false + wsUrl="": passthrough (URL guard fires)', () => {
    mockEnv.IS_MOCK_MODE = false;
    process.env.NEXT_PUBLIC_WS_URL = '';
    render(
      <WsShell>
        <span data-testid="child">app</span>
      </WsShell>,
    );
    expect(screen.getByTestId('child')).toHaveTextContent('app');
    expect(screen.queryByTestId('ws-provider-branch')).not.toBeInTheDocument();
  });

  it('WSH.2b — IS_MOCK_MODE=false + wsUrl undefined: passthrough (?? "" fallback)', () => {
    mockEnv.IS_MOCK_MODE = false;
    delete process.env.NEXT_PUBLIC_WS_URL;
    render(
      <WsShell>
        <span data-testid="child">app</span>
      </WsShell>,
    );
    expect(screen.getByTestId('child')).toHaveTextContent('app');
    expect(screen.queryByTestId('ws-provider-branch')).not.toBeInTheDocument();
  });
});

describe('WsShell — provider branch', () => {
  it('WSH.3 — IS_MOCK_MODE=false + wsUrl set: WebSocketProvider wraps children', async () => {
    mockEnv.IS_MOCK_MODE = false;
    process.env.NEXT_PUBLIC_WS_URL = 'wss://example.test/ws';
    render(
      <WsShell>
        <span data-testid="child">app</span>
      </WsShell>,
    );
    const wrap = await screen.findByTestId('ws-provider-branch');
    expect(wrap).toBeInTheDocument();
    expect(wrap).toHaveTextContent('app');
  });
});

describe('WsShell — children pass-through identity', () => {
  it('WSH.4 — multiple children rendered intact in passthrough branch', () => {
    mockEnv.IS_MOCK_MODE = true;
    render(
      <WsShell>
        <span data-testid="one">1</span>
        <span data-testid="two">2</span>
      </WsShell>,
    );
    expect(screen.getByTestId('one')).toHaveTextContent('1');
    expect(screen.getByTestId('two')).toHaveTextContent('2');
  });

  it('WSH.5 — multiple children rendered intact under WebSocketProvider', async () => {
    mockEnv.IS_MOCK_MODE = false;
    process.env.NEXT_PUBLIC_WS_URL = 'wss://example.test/ws';
    render(
      <WsShell>
        <span data-testid="one">1</span>
        <span data-testid="two">2</span>
      </WsShell>,
    );
    expect(await screen.findByTestId('ws-provider-branch')).toBeInTheDocument();
    expect(screen.getByTestId('one')).toHaveTextContent('1');
    expect(screen.getByTestId('two')).toHaveTextContent('2');
  });
});
