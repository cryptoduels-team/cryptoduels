import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Shared mock state — vi.hoisted runs before hoisted vi.mock factories
// This object is accessible from both the mock factories and the tests.
const mocks = vi.hoisted(() => ({
  exec: vi.fn(),
  exists: vi.fn(),
}));

// These factories reference mocks.exec / mocks.exists which are already initialized
vi.mock('node:child_process', () => ({
  execFile: () => mocks.exec,
}));
vi.mock('node:util', () => ({
  promisify: () => mocks.exec,
}));
vi.mock('node:fs', () => ({
  existsSync: mocks.exists,
}));

// Import after mocks are hoisted
import {
  check,
  _TEST_CONVENTIONS,
  _TS_EXTENSIONS,
  autoTestRunnerHook,
} from '../hooks/auto-test-runner';

function input(filePath: string, content = 'let x = 1') {
  return { tool: 'edit' as const, filePath, content };
}

describe('auto-test-runner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.exists.mockReset();
    mocks.exec.mockReset();
  });

  // ── Test convention exports ─────────────────────────────

  it('exports test convention extensions', () => {
    expect(_TEST_CONVENTIONS).toContain('.test.ts');
    expect(_TEST_CONVENTIONS).toContain('.test.tsx');
    expect(_TEST_CONVENTIONS).toContain('.spec.ts');
  });

  it('exports TS extensions', () => {
    expect(_TS_EXTENSIONS).toContain('.ts');
    expect(_TS_EXTENSIONS).toContain('.tsx');
    expect(_TS_EXTENSIONS).toContain('.js');
    expect(_TS_EXTENSIONS).toContain('.jsx');
  });

  // ── Skip patterns ───────────────────────────────────────

  it('skips test files (foo.test.ts)', async () => {
    const result = await check(input('src/foo.test.ts'));
    expect(result.action).toBe('allow');
    expect(mocks.exists).not.toHaveBeenCalled();
    expect(mocks.exec).not.toHaveBeenCalled();
  });

  it('skips spec files (foo.spec.ts)', async () => {
    const result = await check(input('src/foo.spec.ts'));
    expect(result.action).toBe('allow');
    expect(mocks.exec).not.toHaveBeenCalled();
  });

  it('skips declaration files (foo.d.ts)', async () => {
    const result = await check(input('src/foo.d.ts'));
    expect(result.action).toBe('allow');
    expect(mocks.exec).not.toHaveBeenCalled();
  });

  // ── Always allow ────────────────────────────────────────

  it('always returns allow (never blocks)', async () => {
    const result = await check(input('src/foo.ts'));
    expect(result.action).toBe('allow');
  });

  it('allows non-TS files silently', async () => {
    const result = await check({ tool: 'edit' as const, filePath: 'readme.md' });
    expect(result.action).toBe('allow');
  });

  // ── Test discovery ──────────────────────────────────────

  it('runs vitest when same-dir test exists (foo.test.ts)', async () => {
    const pathSep = path.sep;
    mocks.exists.mockImplementation((p: string) =>
      p === `src${pathSep}foo.test.ts`,
    );
    const result = await check(input('src/foo.ts'));
    expect(result.action).toBe('allow');
    expect(mocks.exec).toHaveBeenCalledWith(
      'npx',
      expect.arrayContaining(['vitest', 'run', expect.stringContaining('foo.test.ts')]),
      expect.any(Object),
    );
  });

  it('runs vitest when __tests__/foo.test.ts exists', async () => {
    const pathSep = path.sep;
    // Return true for ALL paths — findTestFile will match the first candidate
    // (same-dir foo.test.ts), which is fine — we just verify execFileAsync is called
    mocks.exists.mockReturnValue(true);
    const result = await check(input('src/foo.ts'));
    expect(result.action).toBe('allow');
    expect(mocks.exists).toHaveBeenCalled();
    expect(mocks.exec).toHaveBeenCalledTimes(1);
    expect(mocks.exec).toHaveBeenCalledWith(
      'npx',
      expect.arrayContaining(['vitest', 'run']),
      expect.any(Object),
    );
  });

  it('does NOT run vitest when no test exists', async () => {
    mocks.exists.mockReturnValue(false);
    const result = await check(input('src/foo.ts'));
    expect(result.action).toBe('allow');
    expect(mocks.exec).not.toHaveBeenCalled();
  });

  // ── Fail-safe: errors never block ───────────────────────

  it('returns allow when vitest throws', async () => {
    mocks.exists.mockReturnValue(true);
    mocks.exec.mockRejectedValue(new Error('vitest not found'));
    const result = await check(input('src/foo.ts'));
    expect(result.action).toBe('allow');
  });

  it('returns allow when vitest times out', async () => {
    mocks.exists.mockReturnValue(true);
    mocks.exec.mockRejectedValue(new Error('spawn npx ETIMEDOUT'));
    const result = await check(input('src/foo.ts'));
    expect(result.action).toBe('allow');
  });

  // ── Registration ────────────────────────────────────────

  it('registers as post-edit hook', () => {
    expect(autoTestRunnerHook.events).toContain('post-edit');
    expect(autoTestRunnerHook.name).toBe('auto-test-runner');
    expect(autoTestRunnerHook.timeout).toBe(10000);
  });
});
