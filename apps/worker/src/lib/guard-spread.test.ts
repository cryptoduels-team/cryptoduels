import { describe, expect, it, vi } from 'vitest';
import { guardAgainstSpread, safeMerge } from './guard-spread.js';

type UserFields = { role: string; name: string; email: string };

describe('guardAgainstSpread', () => {
  it('returns merged object when no override detected', () => {
    const system: Partial<UserFields> = { role: 'admin' };
    const userInput: UserFields = { role: 'user', name: 'Alice', email: 'alice@test.com' };

    const result = guardAgainstSpread(userInput, system);
    expect(result).toEqual({ role: 'admin', name: 'Alice', email: 'alice@test.com' });
  });

  it('detects and logs warning when user input overrides system field', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const system: Partial<UserFields> = { role: 'admin' };
    const userInput: UserFields = { role: 'superadmin', name: 'Bob', email: 'bob@test.com' };

    const result = guardAgainstSpread(userInput, system);

    // System field wins (spread order: userInput first, system after)
    expect(result.role).toBe('admin');
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('safeMerge always puts system fields last (correct order)', () => {
    type Merged = { role: string; name: string; id: number };
    const system: Partial<Merged> = { role: 'user', id: 42 };
    const userInput: Merged = { role: 'admin', name: 'Eve', id: 0 };

    const result = safeMerge(userInput, system);
    // system fields override userInput
    expect(result).toEqual({ role: 'user', id: 42, name: 'Eve' });
  });
});
