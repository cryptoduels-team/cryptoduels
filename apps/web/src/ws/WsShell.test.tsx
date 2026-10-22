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

// next/dynamic synchronous stub — see WalletShell.test.tsx for full rationale.
// `next/dynamic` is stubbed to render its target synchronously. The real one
// resolves on a microtask, which is fine for a single module instance — but this
// suite reloads WsShell to switch IS_MOCK_MODE, and each reload builds a fresh
// closure whose resolved value starts null, so a synchronous render would see
// nothing. Rendering eagerly keeps the stub honest about WHICH component the
// dynamic import targets, which is what these tests assert.
vi.mock('next/dynamic', () => ({
  default:
    () =>
    ({ children }: { children?: ReactNode }) => (
      <div data-testid="ws-provider-branch">{children}</div>
    ),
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

import { importWithMockMode, resetMockMode } from '@/test/mock-mode';
import type { WsShell as WsShellType } from '@/ws/WsShell';

/**
 * The shell bound to the real IS_MOCK_MODE constant. WsShell also reads
 * NEXT_PUBLIC_WS_URL, so the caller sets that before loading.
 */
async function loadWsShell(mockMode: boolean) {
  const mod = await importWithMockMode<{ WsShell: typeof WsShellType }>('@/ws/WsShell', mockMode);
  return mod.WsShell;
}

const ORIGINAL_WS_URL = process.env.NEXT_PUBLIC_WS_URL;

beforeEach(() => {
  // Default to empty so the passthrough branch fires unless a test sets it.
  process.env.NEXT_PUBLIC_WS_URL = '';
});

afterEach(() => {
  process.env.NEXT_PUBLIC_WS_URL = ORIGINAL_WS_URL;
  vi.clearAllMocks();
  resetMockMode();
});

describe('WsShell — passthrough branches', () => {
  it('WSH.1 — IS_MOCK_MODE=true: passthrough (no WebSocketProvider rendered)', async () => {
    process.env.NEXT_PUBLIC_WS_URL = 'wss://example.test/ws'; // even with URL set
    const Shell = await loadWsShell(true);
    render(
      <Shell>
        <span data-testid="child">app</span>
      </Shell>,
    );
    expect(screen.getByTestId('child')).toHaveTextContent('app');
    expect(screen.queryByTestId('ws-provider-branch')).not.toBeInTheDocument();
  });

  it('WSH.2 — IS_MOCK_MODE=false + wsUrl="": passthrough (URL guard fires)', async () => {
    process.env.NEXT_PUBLIC_WS_URL = '';
    const Shell = await loadWsShell(false);
    render(
      <Shell>
        <span data-testid="child">app</span>
      </Shell>,
    );
    expect(screen.getByTestId('child')).toHaveTextContent('app');
    expect(screen.queryByTestId('ws-provider-branch')).not.toBeInTheDocument();
  });

  it('WSH.2b — IS_MOCK_MODE=false + wsUrl undefined: passthrough (?? "" fallback)', async () => {
    delete process.env.NEXT_PUBLIC_WS_URL;
    const Shell = await loadWsShell(false);
    render(
      <Shell>
        <span data-testid="child">app</span>
      </Shell>,
    );
    expect(screen.getByTestId('child')).toHaveTextContent('app');
    expect(screen.queryByTestId('ws-provider-branch')).not.toBeInTheDocument();
  });
});

describe('WsShell — provider branch', () => {
  it('WSH.3 — IS_MOCK_MODE=false + wsUrl set: WebSocketProvider wraps children', async () => {
    process.env.NEXT_PUBLIC_WS_URL = 'wss://example.test/ws';
    const Shell = await loadWsShell(false);
    render(
      <Shell>
        <span data-testid="child">app</span>
      </Shell>,
    );
    const wrap = await screen.findByTestId('ws-provider-branch');
    expect(wrap).toBeInTheDocument();
    expect(wrap).toHaveTextContent('app');
  });
});

describe('WsShell — children pass-through identity', () => {
  it('WSH.4 — multiple children rendered intact in passthrough branch', async () => {
    const Shell = await loadWsShell(true);
    render(
      <Shell>
        <span data-testid="one">1</span>
        <span data-testid="two">2</span>
      </Shell>,
    );
    expect(screen.getByTestId('one')).toHaveTextContent('1');
    expect(screen.getByTestId('two')).toHaveTextContent('2');
  });

  it('WSH.5 — multiple children rendered intact under WebSocketProvider', async () => {
    process.env.NEXT_PUBLIC_WS_URL = 'wss://example.test/ws';
    const Shell = await loadWsShell(false);
    render(
      <Shell>
        <span data-testid="one">1</span>
        <span data-testid="two">2</span>
      </Shell>,
    );
    expect(await screen.findByTestId('ws-provider-branch')).toBeInTheDocument();
    expect(screen.getByTestId('one')).toHaveTextContent('1');
    expect(screen.getByTestId('two')).toHaveTextContent('2');
  });
});
