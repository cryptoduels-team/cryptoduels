/**
 * `GameResolver.getAssignment` returns a `(uint8 p1Value, uint8 p2Value)` pair.
 *
 * viem receives the generic `Abi` type from `viem.deployContract`, so it cannot
 * infer output types and the read arrives as `unknown`. This is the single
 * boundary where that untyped value becomes typed: the shape is checked before it
 * is trusted, so a contract change that alters the tuple fails loudly here instead
 * of silently producing wrong assertions.
 */
export type Assignment = readonly [number, number];

export function toAssignment(raw: unknown): Assignment {
  if (!Array.isArray(raw) || raw.length !== 2) {
    throw new Error(`getAssignment returned ${String(raw)} instead of a (p1, p2) pair`);
  }
  const [p1, p2] = raw as unknown[];
  if (typeof p1 !== 'bigint' || typeof p2 !== 'bigint') {
    throw new Error(`getAssignment returned non-bigint values: ${String(p1)}, ${String(p2)}`);
  }
  return [Number(p1), Number(p2)];
}
