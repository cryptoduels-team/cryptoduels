/**
 * `GameResolver.getAssignment` returns a `(uint8 p1Value, uint8 p2Value)` pair.
 *
 * viem receives the generic `Abi` type from `viem.deployContract`, so it cannot
 * infer output types and the read arrives as `unknown`. This is the single
 * boundary where that untyped value becomes typed: the shape is checked before it
 * is trusted, so a contract change that alters the pair fails loudly here instead
 * of silently producing wrong assertions.
 *
 * Both `number` and `bigint` are accepted. viem decodes `uint8` as `number`, and
 * the earlier version of this check asserted `bigint` and threw on every call --
 * a failure that a type-check cannot see and only executing the tests catches.
 */
export type Assignment = readonly [number, number];

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  return null;
}

export function toAssignment(raw: unknown): Assignment {
  if (!Array.isArray(raw) || raw.length !== 2) {
    throw new Error(`getAssignment returned ${String(raw)} instead of a (p1, p2) pair`);
  }
  const [p1, p2] = raw as unknown[];
  const n1 = toNumber(p1);
  const n2 = toNumber(p2);
  if (n1 === null || n2 === null) {
    throw new Error(`getAssignment returned non-numeric values: ${String(p1)}, ${String(p2)}`);
  }
  return [n1, n2];
}
