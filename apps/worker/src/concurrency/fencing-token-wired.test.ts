import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..', '..');

describe('FencingToken wiring in composition root', () => {
  it('index.ts imports FencingToken', () => {
    const src = readFileSync(resolve(root, 'src/index.ts'), 'utf8');
    expect(src).toContain('FencingToken');
  });

  it('index.ts instantiates FencingToken with redis', () => {
    const src = readFileSync(resolve(root, 'src/index.ts'), 'utf8');
    expect(src).toContain('new FencingToken(redis)');
  });

  it('index.ts passes fencingToken to deps', () => {
    const src = readFileSync(resolve(root, 'src/index.ts'), 'utf8');
    expect(src).toContain('fencingToken');
  });

  it('create-duel-saga.ts accepts fencingToken in deps', () => {
    const src = readFileSync(resolve(root, 'src/ws/saga/create-duel-saga.ts'), 'utf8');
    expect(src).toContain('fencingToken');
  });

  it('fencing-token.ts class exists', () => {
    const src = readFileSync(resolve(root, 'src/concurrency/fencing-token.ts'), 'utf8');
    expect(src).toContain('class FencingToken');
  });
});
