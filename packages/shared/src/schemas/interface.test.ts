import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { recursiveSchema } from './interface.js';

describe('recursiveSchema', () => {
  it('handles recursive tree types', () => {
    interface TreeNode {
      value: string;
      children: TreeNode[];
    }

    const schema = recursiveSchema<TreeNode>((self) =>
      z.object({
        value: z.string(),
        children: z.array(self),
      }),
    );

    const result = schema.safeParse({
      value: 'root',
      children: [
        { value: 'child1', children: [] },
        {
          value: 'child2',
          children: [{ value: 'grandchild', children: [] }],
        },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects type mismatch in nested nodes', () => {
    interface TreeNode {
      value: string;
      children: TreeNode[];
    }

    const schema = recursiveSchema<TreeNode>((self) =>
      z.object({
        value: z.string(),
        children: z.array(self),
      }),
    );

    const result = schema.safeParse({
      value: 'root',
      children: [{ value: 42, children: [] }],
    });
    expect(result.success).toBe(false);
  });
});
