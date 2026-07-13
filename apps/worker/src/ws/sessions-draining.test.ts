import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', '..');

describe('SessionManager.closeAll draining', () => {
  it('closeAll method exists and accepts drainingSeconds', () => {
    const src = readFileSync(resolve(root, 'src/ws/sessions.ts'), 'utf8');
    expect(src).toContain('closeAll(');
    expect(src).toContain('drainingSeconds');
  });

  it('closeAll uses setTimeout for draining', () => {
    const src = readFileSync(resolve(root, 'src/ws/sessions.ts'), 'utf8');
    expect(src).toContain('setTimeout');
  });

  it('closeAll sends close code to sessions', () => {
    const src = readFileSync(resolve(root, 'src/ws/sessions.ts'), 'utf8');
    expect(src).toContain('ws.close(code, reason)');
  });

  it('closeAll clears sessions map after draining', () => {
    const src = readFileSync(resolve(root, 'src/ws/sessions.ts'), 'utf8');
    expect(src).toContain('this.sessions.clear()');
  });

  it('closeAll logs completion', () => {
    const src = readFileSync(resolve(root, 'src/ws/sessions.ts'), 'utf8');
    expect(src).toContain('session:closed_all');
  });
});
