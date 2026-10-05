/**
 * Golden test normalization helpers.
 *
 * Golden outputs must be deterministic and reviewable: bigints serialize as
 * strings, object keys are sorted, and wall-clock fields are masked so only
 * behavior (not capture time) changes the golden diff.
 */

/** Recursively normalize a value to stable, JSON-serializable form. */
export function canonicalize(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonicalize(v)]),
    );
  }
  return value;
}

/** Stable pretty-printed JSON with trailing newline (diff-friendly). */
export function canonicalJson(value: unknown): string {
  return `${JSON.stringify(canonicalize(value), null, 2)}\n`;
}

/** Mask a wall-clock ms timestamp — golden files pin behavior, not capture time. */
export function maskTimestamp(ms: number | null): string {
  return ms === null ? 'null' : '<timestamp>';
}

/**
 * Deep-mask per-run volatile fields (e.g. ULID correlation ids minted by the
 * delivery manager on every execution) so goldens pin behavior, not identity
 * of a single run. When pipeline effects gain NEW volatile fields, extend the
 * key check below — the golden diff will surface the leak as a failing test.
 */
export function maskVolatileFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskVolatileFields);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        k === 'correlationId' ? '<correlation-id>' : maskVolatileFields(v),
      ]),
    );
  }
  return value;
}
