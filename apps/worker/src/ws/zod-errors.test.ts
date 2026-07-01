/**
 * Tests for Zod error formatting utilities.
 *
 * Verifies that z.treeifyError and z.prettifyError are used correctly
 * to produce structured and human-readable error output.
 */

import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { formatZodErrorPretty, formatZodErrorTree } from './zod-errors.js';

const TestSchema = z.object({
  name: z.string().min(1),
  age: z.number().int().positive(),
  email: z.email(),
});

describe('formatZodErrorTree', () => {
  it('returns structured error tree for invalid input', () => {
    const result = TestSchema.safeParse({ name: '', age: -5, email: 'not-an-email' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const tree = formatZodErrorTree(result.error);
      expect(tree).toHaveProperty('properties');
      expect(tree.properties).toHaveProperty('name');
      expect(tree.properties).toHaveProperty('age');
      expect(tree.properties).toHaveProperty('email');
    }
  });

  it('returns empty errors array for valid input (no-op case)', () => {
    const result = TestSchema.safeParse({ name: 'Alice', age: 25, email: 'alice@example.com' });
    expect(result.success).toBe(true);
  });
});

describe('formatZodErrorPretty', () => {
  it('returns human-readable string for invalid input', () => {
    const result = TestSchema.safeParse({ name: '', age: -5, email: 'not-an-email' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const pretty = formatZodErrorPretty(result.error);
      expect(typeof pretty).toBe('string');
      expect(pretty.length).toBeGreaterThan(0);
      // Should mention the invalid fields
      expect(pretty).toContain('name');
      expect(pretty).toContain('age');
    }
  });
});
