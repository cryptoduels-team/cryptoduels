import { describe, expect, it } from 'vitest';
import { guardAgainstSpread } from './guard-spread.js';

type UserFields = { role: string; name: string; email: string };

describe('guardAgainstSpread', () => {
  it('returns merged object when no override detected', () => {
    const system: Partial<UserFields> = { role: 'admin' };
    const userInput: UserFields = { role: 'user', name: 'Alice', email: 'alice@test.com' };

    const result = guardAgainstSpread(userInput, system);
    expect(result).toEqual({ role: 'admin', name: 'Alice', email: 'alice@test.com' });
  });

  it('system fields win over user input', () => {
    const system: Partial<UserFields> = { role: 'admin' };
    const userInput: UserFields = { role: 'superadmin', name: 'Bob', email: 'bob@test.com' };

    const result = guardAgainstSpread(userInput, system);

    // System field wins (spread order: userInput first, system after)
    expect(result.role).toBe('admin');
    expect(result.name).toBe('Bob');
  });

  it('preserves all user fields not in system', () => {
    const system: Partial<UserFields> = { role: 'admin' };
    const userInput: UserFields = { role: 'user', name: 'Charlie', email: 'charlie@test.com' };

    const result = guardAgainstSpread(userInput, system);

    expect(result.role).toBe('admin');
    expect(result.name).toBe('Charlie');
    expect(result.email).toBe('charlie@test.com');
  });
});