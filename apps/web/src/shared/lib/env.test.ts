/**
 * Differential test: the hand-written mock-mode parser must agree with the zod
 * schema it replaced, input for input.
 *
 * `IS_MOCK_MODE` is a security guard (`assertMockMode` throws when it is false),
 * so it cannot be a hand-rolled approximation. The installed
 * `webEnvSchema.shape.NEXT_PUBLIC_MOCK_MODE` is the oracle: if the two ever
 * disagree on any value below, this fails. Adding a case here is how the
 * contract grows.
 */

import { webEnvSchema } from '@cryptoduels/shared/env/env-schema';
import { describe, expect, it } from 'vitest';
import { parseBooleanEnv } from './env';

/** The zod schema the browser parser replaced. */
function parseWithSchema(raw: string | undefined): boolean {
  const parsed = webEnvSchema.shape.NEXT_PUBLIC_MOCK_MODE.safeParse(raw?.trim());
  return parsed.success && parsed.data;
}

const CASES: readonly (string | undefined)[] = [
  undefined,
  '',
  ' ',
  'true',
  'TRUE',
  'True',
  ' true ',
  'true\n', // vercel env add trailing newline (C2 fix)
  '1',
  'yes',
  'on',
  'y',
  'enabled',
  'false',
  'FALSE',
  ' false ',
  '0',
  'no',
  'off',
  'n',
  'disabled',
  'maybe',
  '2',
  'tru',
  'enabled ',
];

describe('parseBooleanEnv', () => {
  it.each(CASES)('agrees with the zod schema for %j', (raw) => {
    expect(parseBooleanEnv(raw)).toBe(parseWithSchema(raw));
  });

  it('is false for every value that is not an explicit truthy string', () => {
    // Guards the security direction: unknown input must never enable mock mode.
    expect(parseBooleanEnv('TRUEE')).toBe(false);
    expect(parseBooleanEnv('nope')).toBe(false);
  });

  it('enables mock mode for the documented truthy values', () => {
    expect(parseBooleanEnv('true')).toBe(true);
    expect(parseBooleanEnv('1')).toBe(true);
  });
});
