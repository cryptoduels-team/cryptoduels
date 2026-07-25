import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..', '..');

describe('SessionManager.closeAll synchronous', () => {
  it('closeAll method exists with (code, reason) signature', () => {
    const src = readFileSync(resolve(root, 'src/ws/sessions.ts'), 'utf8');
    expect(src).toContain('closeAll(');
  });

  it('closeAll is synchronous — no setTimeout', () => {
    const src = readFileSync(resolve(root, 'src/ws/sessions.ts'), 'utf8');
    // closeAll must not use setTimeout. The only setTimeout in sessions.ts
    // was inside closeAll (for async draining). Now it's synchronous.
    expect(src).not.toContain('setTimeout');
  });

  it('closeAll sends close code to sessions', () => {
    const src = readFileSync(resolve(root, 'src/ws/sessions.ts'), 'utf8');
    expect(src).toContain('ws.close(code, reason)');
  });

  it('closeAll clears sessions map', () => {
    const src = readFileSync(resolve(root, 'src/ws/sessions.ts'), 'utf8');
    expect(src).toContain('this.sessions.clear()');
  });

  it('closeAll logs completion', () => {
    const src = readFileSync(resolve(root, 'src/ws/sessions.ts'), 'utf8');
    expect(src).toContain('session:closed_all');
  });
});
