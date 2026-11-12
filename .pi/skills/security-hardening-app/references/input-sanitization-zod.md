# Input Sanitization (Zod 4)

All WS messages validated with Zod 4 at the message router boundary — cross-ref
`data-validation-patterns` skill and `zod-4` skill for full patterns.

For XSS protection on string fields, consider `zod-xss-sanitizer` which extends
Zod with HTML sanitization (works with `sanitize-html` under the hood).

Additional rules for CryptoDuels:

| Data | Risk | Mitigation |
|------|------|-----------|
| Player display name (RNS) | HTML injection in lobby UI | `.transform(s => s.replace(/<[^>]*>/g, ''))` |
| Game type param | Enum injection | `z.enum(['coin_flip', 'dice', 'higher_lower'])` |
| Entry amount | Overflow / negative | `z.bigint().positive().max(MAX_ENTRY)` |
| WS message type | Unknown handler dispatch | `z.enum([...validTypes])` — reject unknown |

Use Zod `.strip()` (default) to drop unknown keys. Never use `.passthrough()` on untrusted input.

**Zod 4.4 prototype pollution fix**: `handleCatchall()` in `looseObject`/`passthrough`/`catchall` paths now skips `__proto__` keys from JSON input. Before 4.4, `JSON.parse('{"__proto__":{"isAdmin":true}}')` in a catchall would replace the result object's prototype. **Zod 4.5 completes this**: `__proto__` is now ALWAYS removed from all object/record parsers, schema declaration, and record key transforms — not just catchall paths. Ensure you're on Zod `>=4.5.0`.

**Zod 4.3.6 CVE-2026-6991 (Moderate)**: CUID data type handler in `regexes.ts`
vulnerable to SQL injection (CWE-74). Patched in 4.4.0. Ensure `zod@>=4.5.0`.

**Zod 4.4 breaking changes (important):**
- **CUID v1 deprecated**: `z.cuid()` generates CUID v1 strings. CUID v1 is
  deprecated (collision-prone). Use `z.cuid2()` for CUID v2 ([source](https://github.com/colinhacks/zod/pull/5880)).
- **`.merge()` throws when receiver has refinements** (breaking change since 4.4.0).
  Prefer `.extend()` for schema extension ([source](https://github.com/colinhacks/zod/pull/5856)).
- **`z.preprocess()` optionality behavior changed**: code relying on `preprocess` to
  preserve optionality may break. `z.preprocess()` no longer preserves the parent's
  optionality state ([source](https://github.com/colinhacks/zod/pull/5929)).
- **Empty unions no longer crash at construction** (previously threw, now returns
  invalid schema). Behavior change from 4.4.0 ([source](https://github.com/colinhacks/zod/pull/5869)).

**Zod 4.5 breaking changes (hardening — all improve security):**
- **`__proto__` ALWAYS removed** from object/record parsers, schema declaration, and
  record key transforms. The 4.4.0 fix was partial (catchall paths only); 4.5.0
  closes all remaining prototype pollution vectors. This is defense-in-depth — Zod
  now never permits `__proto__` key injection regardless of usage context.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **`z.iso.datetime()` requires seconds** — minute-only formats are rejected (RFC 3339
  compliance). Timestamps without seconds now fail validation.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **`.min()/.max()/.length()` count Unicode code points** instead of UTF-16 code units.
  Astral/emoji characters are now counted as single characters. Relevant for player
  display name length limits — `"🎮"` is now length 1, not 2.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **Stricter string formats**: `z.ipv6()`, `z.ulid()` (first char restricted to 0-7),
  `z.httpUrl()` (RFC 1035 host length enforced), `z.emoji()` (no exponential backtracking).
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)

**Zod 4.5 features relevant to CryptoDuels:**
- **`z.compile()`** — pre-compiles schemas for 3-9x parse speedup. Use on WS message
  schemas at the hot path (message router). Compiled schemas are reusable and avoid
  repeated interpretation overhead.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **`z.validate()`** — fast-path boolean validator, up to 16x faster than `.safeParse()`
  on invalid inputs. Use as a cheap pre-gate before full parse: `if (!schema.validate(data)) return error`
  avoids allocating the full result object for obviously-invalid messages.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **`.exactPartial()`** — rejects `undefined` on explicitly-declared optional fields,
  matching TypeScript's `exactOptionalPropertyTypes`. Use on WS message schemas where
  omitted fields should not be explicitly set to `undefined`.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **9x memory reduction per schema** (7.5KB → 784B via lazy method memoization).
  Beneficial when many schemas are loaded (shared package, WS message types).
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)
- **JSON Schema `__proto__` hardening in error formatting** — `formatError`/`treeifyError`
  now use own-property writes when converting to JSON Schema, preventing prototype
  pollution via error formatting on untrusted data.
  [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0)

```ts
// Parse at WS message handler entry point
const result = messageSchema.safeParse(rawData);
if (!result.success) {
  ws.send(JSON.stringify({ type: 'error', code: 'INVALID_MESSAGE' }));
  return;
}
const msg = result.data; // typed, validated, unknown keys stripped
```
