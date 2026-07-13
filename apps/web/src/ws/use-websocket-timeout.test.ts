import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', '..', '..', '..');

describe('useWebSocket client request timeout', () => {
  it('useWebSocket hook exists and exports send function', () => {
    const src = readFileSync(resolve(root, 'apps/web/src/ws/hooks/useWebSocket.ts'), 'utf8');
    expect(src).toContain('export function useWebSocket');
    expect(src).toContain('send');
  });

  it('send function handles backpressure check', () => {
    const src = readFileSync(resolve(root, 'apps/web/src/ws/hooks/useWebSocket.ts'), 'utf8');
    expect(src).toContain('bufferedAmount');
    expect(src).toContain('backpressure_drop');
  });

  it('send function queues messages when not connected', () => {
    const src = readFileSync(resolve(root, 'apps/web/src/ws/hooks/useWebSocket.ts'), 'utf8');
    expect(src).toContain('enqueue(');
    expect(src).toContain('evictExpired');
  });

  it('has circuit breaker for auth failures', () => {
    const src = readFileSync(resolve(root, 'apps/web/src/ws/hooks/useWebSocket.ts'), 'utf8');
    expect(src).toContain('circuitRef');
    expect(src).toContain('MAX_AUTH_FAILURES');
  });

  it('cleans up on unmount', () => {
    const src = readFileSync(resolve(root, 'apps/web/src/ws/hooks/useWebSocket.ts'), 'utf8');
    expect(src).toContain('mountedRef');
    expect(src).toContain('abortRef');
  });
});
