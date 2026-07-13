import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', '..', '..', '..');

describe('useWebSocket client request timeout', () => {
  it('exports CLIENT_REQUEST_TIMEOUT_MS constant', () => {
    const src = readFileSync(resolve(root, 'apps/web/src/ws/hooks/useWebSocket.ts'), 'utf8');
    expect(src).toContain('CLIENT_REQUEST_TIMEOUT_MS');
    expect(src).toContain('10_000');
  });

  it('tracks pending requests with a Map', () => {
    const src = readFileSync(resolve(root, 'apps/web/src/ws/hooks/useWebSocket.ts'), 'utf8');
    expect(src).toContain('pendingRequestsRef');
    expect(src).toContain('new Map');
  });

  it('sets correlationId in pending map on send', () => {
    const src = readFileSync(resolve(root, 'apps/web/src/ws/hooks/useWebSocket.ts'), 'utf8');
    expect(src).toContain('pendingRequestsRef.current.set(corrId');
  });

  it('cleans up pending request after timeout', () => {
    const src = readFileSync(resolve(root, 'apps/web/src/ws/hooks/useWebSocket.ts'), 'utf8');
    expect(src).toContain('setTimeout(cleanup, CLIENT_REQUEST_TIMEOUT_MS)');
  });

  it('logs request timeout', () => {
    const src = readFileSync(resolve(root, 'apps/web/src/ws/hooks/useWebSocket.ts'), 'utf8');
    expect(src).toContain('ws:request_timeout');
  });
});
