---
name: zod-4
description: >
  Zod 4 schema validation patterns.
  Trigger: When using Zod for validation - breaking changes from v3.
license: Apache-2.0
metadata:
  author: gentleman-programming
  version: "1.4"
  lastVerified: "2026-05-29"
scope: shared
auto_invoke:
  - "Trigger: When using Zod for validation - breaking changes from v3"
---

> Verificado: 2026-05-29. **Zod 4.4.3 stable** — sin Zod 5 anunciado. Esta skill cubre la API genérica de Zod 4. Para patrones específicos de CryptoDuels (WS messages, blockchain payloads, SIWE) ver `data-validation-patterns`. Para el protocolo WS envelope con discriminatedUnion + `cid`, ver `message-protocol-design`. No se contradicen, se complementan.
>
> **References**: `references/codec-patterns.md` · `references/rhf-integration.md` · `references/mini-bundle.md` · `references/refine-gotchas.md`

## Critical Rules

- Always `import { z } from "zod"` — NEVER `from "zod/v4"` (legacy alias from migration period; can shadow with Zod 3 schemas and break type inference).
- Use top-level string formats: `z.email()`, `z.uuid()`, `z.url()`, `z.ipv4()`, `z.iso.datetime()` — NEVER the method form `z.string().email()` (deprecated in v4, still works but slower and noisier).
- Object variants: `z.strictObject({...})` and `z.looseObject({...})` — NEVER `z.object({...}).strict()` / `.passthrough()` (deprecated).
- Error API: `z.treeifyError(err)` and `z.flattenError(err)` — NEVER `err.format()` / `err.flatten()` (removed in v4). Use `z.prettifyError(err)` for human-readable output.
- Composition: `schema.extend(other)` — NEVER `.merge()` (deprecated). If base schema has `.refine()`, use `.safeExtend()` or rebuild with `z.object(schema.shape).extend({...})`.
- `z.record(K, V)` REQUIRES 2 arguments — single-arg form eliminated. `z.function()` is a factory: declare `.input([...])` and `.output(...)` upfront, NOT `.args()` / `.returns()`.
- Pick/Omit on refined schemas (v4.3+) THROWS at runtime: `RefinedUser.pick({...})` fails. Workaround: `z.object(RefinedUser.shape).pick({...})` — rebuilds without refinements.
- BigInt parsing: `z.coerce.bigint()` accepts strings AND numbers — gotcha: precision loss for numbers > 2^53. For USDC amounts (6 decimals, max $16M before precision loss), use `z.codec(z.string(), z.bigint(), { decode: s => BigInt(s), encode: b => b.toString() })`.
- Error map precedence INVERTED in v4: schema-level error map now wins over `.parse(data, { error })` arg. Old code that relied on parse-time override silently breaks.
- Migration: `npx @zod/codemod --transform v3-to-v4 --dry-run ./src` first, then drop `--dry-run`. Codemod handles ~80% — manually fix refined `.pick()`, `.function()` factories, custom error maps.

## Breaking Changes from Zod 3 (resumen)

```typescript
// ❌ Zod 3 (OLD)
z.string().email(); z.string().uuid(); z.string().url(); z.string().nonempty()
z.object({}).strict(); z.object({}).passthrough()
error.format(); error.flatten()
schema.merge(other)                          // deprecado → usar .extend()

// ✅ Zod 4 (NEW)
z.email(); z.uuid(); z.url(); z.string().min(1)
z.strictObject({...}); z.looseObject({...})
z.treeifyError(error); z.flattenError(error)
schema.extend(other)
```

Otros breaks de alto impacto:
- `z.record(K, V)` ahora **requiere 2 argumentos**. Single-arg eliminado.
- `.nonempty()` en arrays infiere `T[]` (ya no tuple `[T, ...T[]]`).
- `z.function()` es un "function factory" — `.input()` / `.output()` upfront en vez de `.args()` / `.returns()`.
- Error map en `.parse()` **ya no** sobrescribe el del schema (precedencia invertida).
- `.catch()` / `.default()` dentro de campos opcionales ahora **siempre** retornan el caught/default, incluso si la prop no estaba en el input.
- `z.nativeEnum()`, `z.promise()`, `z.ostring()`/familia, `z.literal(symbol)` y `.create()` factories estáticas: **deprecadas o eliminadas**.
- `ZodBranded` class **eliminada** — la API `.brand<"T">()` user-facing sin cambios.
- `z.intersection()` merge conflict ahora lanza `Error` regular (no `ZodError`).
- `.pick()` / `.omit()` en schemas con refinements **lanza error** (v4.3+). Migrar: `z.object(schema.shape).pick({...})`.

Codemod oficial: `npx @zod/codemod --transform v3-to-v4 --dry-run ./src`

## Performance (motivación del jump)

14× faster string parsing · 7× faster array parsing · 2.3× smaller core bundle · ~100× menos TS instantiations · ~10× faster `tsc`.

## Top-level string formats (preferir SIEMPRE sobre `z.string().X()`)

```typescript
z.email(); z.uuid(); z.guid(); z.url(); z.httpUrl(); z.hostname(); z.e164(); z.emoji()
z.base64(); z.base64url(); z.hex(); z.jwt(); z.nanoid()
z.cuid(); z.cuid2(); z.ulid()
z.ipv4(); z.ipv6(); z.cidrv4(); z.cidrv6(); z.mac()
z.hash("sha256");  // "sha1" | "sha384" | "sha512" | "md5"
z.iso.date(); z.iso.time(); z.iso.datetime(); z.iso.duration()
z.uuidv4(); z.uuidv7()  // atajos de z.uuid({ version: "v4" })
```

> Las method-forms (`z.string().email()`) **siguen funcionando** pero están deprecadas. Migrar.

## Basic Schemas

```typescript
import { z } from "zod";  // SIEMPRE importar de "zod", NUNCA de "zod/v4" (ver gotcha abajo)

const nameSchema = z.string().min(1).max(100);
const ageSchema  = z.number().int().positive().max(150);
const priceSchema = z.number().min(0).multipleOf(0.01);
```

## Object Schemas

```typescript
const userSchema = z.object({
  id: z.uuid(),
  email: z.email({ error: "Invalid email address" }),
  name: z.string().min(1, { error: "Name is required" }),
  age: z.number().int().positive().optional(),
  role: z.enum(["admin", "user", "guest"]),
  metadata: z.record(z.string(), z.unknown()).optional(),  // 2 args en v4
});

type User = z.infer<typeof userSchema>;

const user = userSchema.parse(data);          // throws on error
const result = userSchema.safeParse(data);    // { success, data | error }

// Strict / loose en v4 → preferir top-level
z.strictObject({ name: z.string() });   // antes: z.object({...}).strict()
z.looseObject({ name: z.string() });    // antes: z.object({...}).passthrough()
```

### `.extend()` y `.safeExtend()`

```typescript
// .merge() está DEPRECADO — usar .extend()
const AdminSchema = UserSchema.extend({ permissions: z.array(z.string()) });

// .extend() en schema con .refine() → lanza error en runtime
// Usar .safeExtend() cuando el schema base tiene refinements:
const RefinedUser = z.object({ name: z.string() }).refine(d => d.name.length > 0);
RefinedUser.safeExtend({ role: z.string() });  // ✅ preserva el refine
```

### `.pick()` / `.omit()` con refinements (v4.3+)

```typescript
// ❌ Lanza error si el schema tiene .refine()
RefinedUser.pick({ name: true });

// ✅ Crear nuevo schema desde el shape
z.object(RefinedUser.shape).pick({ name: true });
```

## z.literal — múltiples valores (v4)

```typescript
// ✅ v4: pasar array de literales directamente
z.literal(["admin", "user", "guest"])   // equivale a z.enum([...]) pero acepta mixed types
z.literal([1, "active", true])          // mixed: number | string | boolean literal

// Zod 3 requería: z.union([z.literal("admin"), z.literal("user"), ...])
```

> `z.enum()` sigue siendo preferido para string-only enums (tiene `.extract()` / `.exclude()`).

## Arrays, Records, Tuples

```typescript
const tagsSchema = z.array(z.string()).min(1).max(10);
const numbersSchema = z.array(z.number()).nonempty();   // infiere T[] en v4 (no tuple)

const scoresSchema = z.record(z.string(), z.number());  // v4 requiere 2 args

const coordinatesSchema = z.tuple([z.number(), z.number()]);
```

## Unions, Discriminated Unions, XOR

```typescript
// Union simple — O(n): prueba cada schema secuencialmente
const stringOrNumber = z.union([z.string(), z.number()]);

// Discriminated — O(1): lookup por propiedad discriminadora
// Usar SIEMPRE que todos los miembros compartan un campo literal (ej: "type")
const resultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("success"), data: z.unknown() }),
  z.object({ status: z.literal("error"), error: z.string() }),
]);

// Nested discriminated unions (novedad v4)
const wsMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("join"), roomId: z.string() }),
  z.discriminatedUnion("code", [
    z.object({ type: z.literal("error"), code: z.literal(400), reason: z.string() }),
    z.object({ type: z.literal("error"), code: z.literal(401), reason: z.string() }),
  ]),
]);

// XOR (v4.4) — exactamente UNA opción debe matchear
const exclusivePayment = z.xor([
  z.object({ type: z.literal("card"), cardNumber: z.string() }),
  z.object({ type: z.literal("crypto"), wallet: z.string() }),
]);
```

> **Regla CryptoDuels**: usar `discriminatedUnion` en TODOS los schemas de mensajes WS. Ver `message-protocol-design`.

## Template Literals (v4)

```typescript
const hello = z.templateLiteral(["hello, ", z.string()]);
// type: `hello, ${string}`

// Útil para hex addresses (Ronin)
const hexAddress = z.templateLiteral(["0x", z.string().regex(/^[0-9a-fA-F]{40}$/)]);
```

## Stringbool (v4)

```typescript
const flag = z.stringbool();
flag.parse("true");   // true  |  flag.parse("1") → true
flag.parse("false");  // false |  flag.parse("0") → false

z.stringbool({ truthy: ["true", "1", "yes", "y"], falsy: ["false", "0", "no", "n"] });
```

> Preferir `z.stringbool()` sobre `z.coerce.boolean()` — `Boolean("false") === true`.

## z.codec — transformaciones bidireccionales (v4.1)

```typescript
// Bidireccional: define decode (input→output) y encode (output→input)
const stringToDate = z.codec(z.iso.datetime(), z.date(), {
  decode: (s) => new Date(s),
  encode: (d) => d.toISOString(),
});

stringToDate.decode("2024-01-15T10:30:00Z"); // => Date
stringToDate.encode(new Date("2024-01-15"));  // => string

// Invertir codec
const dateToString = z.invertCodec(stringToDate);

// CryptoDuels: USDC amounts — wire string ↔ runtime bigint
const amountCodec = z.codec(z.string().regex(/^\d+$/), z.bigint(), {
  decode: (s) => BigInt(s),
  encode: (n) => n.toString(),
});
```

> `.transform()` es unidireccional — `z.encode()` lanza error. Para serialización/deserialización usar `z.codec()`.
> `.decode()` espera input tipado (no `unknown`). Para datos externos: `safeParse` primero, luego `decode`.
> Ver `references/codec-patterns.md` para patrones completos.

## Branded Types (nominal typing)

```typescript
const UserId = z.string().uuid().brand<"UserId">();
type UserId = z.infer<typeof UserId>;       // string & { __brand: "UserId" }

// Permite distinguir tipos con misma shape:
const PlayerAddress = z.string().brand<"PlayerAddress">();
const OperatorAddress = z.string().brand<"OperatorAddress">();
// pasar uno donde se espera el otro → TS error en compile-time
```

> v4 eliminó la clase `ZodBranded` interna. La API `.brand<"T">()` es la misma. Los brands son **type-level only**.

## Transformations & Coerción

```typescript
const lowercaseEmail = z.email().transform(e => e.toLowerCase());

const numberFromString = z.coerce.number();   // "42" → 42
const dateFromString   = z.coerce.date();     // "2024-01-01" → Date
const bigintFromString = z.coerce.bigint();   // "1000000" → 1000000n
```

> **`z.coerce.bigint()`** — imprescindible en CryptoDuels: amounts viajan como `string` en JSON.

### Gotcha v4: `z.coerce` input type es `unknown`

```typescript
// Zod 3: z.input<typeof z.coerce.number()> → number
// Zod 4: z.input<typeof z.coerce.number()> → unknown  ← CAMBIO BREAKING

// Fix cuando necesitas input tipado (ej: react-hook-form, pipe, z.record key):
z.coerce.number<number>()   // input: number, output: number
z.coerce.string<string>()   // input: string, output: string
```

### `.overwrite(fn)` — transform type-preserving (v4)

```typescript
// ✅ overwrite: preserva el tipo del schema
const normalized = z.string().overwrite(v => v.trim()).overwrite(v => v.toLowerCase());

// Regla: normalización (trim, lowercase) → .overwrite(). Conversión de tipo → .transform().
```

## Refinements

```typescript
const passwordSchema = z.string()
  .min(8)
  .refine(v => /[A-Z]/.test(v), { message: "Must contain uppercase" })
  .refine(v => /[0-9]/.test(v), { message: "Must contain number" });

// superRefine para múltiples errores con paths concretos
const formSchema = z.object({
  password: z.string(),
  confirmPassword: z.string(),
}).superRefine((data, ctx) => {
  if (data.password !== data.confirmPassword) {
    ctx.addIssue({ code: "custom", message: "Passwords don't match", path: ["confirmPassword"] });
  }
});
```

> **Gotchas v4**: `ctx.path` eliminado en `.superRefine()` · type predicates en `.refine()` no narrowan · segundo arg como función eliminado · `.check()` solo en `zod/mini`. Ver `references/refine-gotchas.md`.

## Optional / Nullable / Default

```typescript
z.string().optional();   // T | undefined
z.string().nullable();   // T | null
z.string().nullish();    // T | null | undefined
z.string().default("unknown");
```

> v4 gotcha: `.default()` / `.catch()` dentro de campos `.optional()` ahora **siempre** retorna el valor, incluso si la key no estaba presente.

## Error Handling — top-level helpers

```typescript
import { z } from "zod";

const result = schema.safeParse(input);
if (!result.success) {
  const tree   = z.treeifyError(result.error);   // estructura anidada (mirror del schema)
  const flat   = z.flattenError(result.error);   // { formErrors, fieldErrors }
  const pretty = z.prettifyError(result.error);  // string legible — logs/CLI
}
```

| Helper | Output | Cuándo usar |
|---|---|---|
| `z.treeifyError(e)` | Anidado (errors/properties/items) | Schemas anidados, errores al cliente |
| `z.flattenError(e)` | `{ formErrors, fieldErrors }` | Schemas planos (forms) |
| `z.prettifyError(e)` | String legible | Logging, debugging |
| `error.format()` | igual treeifyError — ❌ deprecado | Migrar |
| `error.flatten()` | igual flattenError — ❌ deprecado | Migrar |

### Gotcha: `ZodError.toString()` al importar de `'zod/v4'`

```typescript
// ❌ ZodError de 'zod/v4' → toString() devuelve "[Object Object]"
//    $ZodError (base class) no extiende Error nativo — falta toString()

// ✅ SIEMPRE importar de 'zod', NUNCA de 'zod/v4'
import { z, ZodError } from "zod";   // ZodError completo con toString(), prettifyError, etc.
```

## Custom Errors (param `error` unificado)

```typescript
const schema = z.object({
  name: z.string({ error: "Name must be a string" }),
  age: z.number().min(18, { error: "Must be 18 or older" }),
});

// Custom error map (per-issue, callback)
const customSchema = z.string({
  error: (issue) => {
    if (issue.code === "too_small") return "String is too short";
    return "Invalid string";
  },
});
```

> Precedencia v4: error del **schema** > error pasado a `.parse()`. Era al revés en v3.

## Schema Metadata y Registries (v4)

```typescript
// Global registry (JSON Schema, AI structured output, OpenAPI)
const emailSchema = z.email().meta({
  id: "email_address",
  title: "Email address",
  description: "Your email address",
  examples: ["user@example.com"],
});

// Leer metadata
emailSchema.meta(); // => { id: ..., title: ..., description: ... }

// Custom registry con metadata tipada
const myRegistry = z.registry<{ title: string; label: string }>();
myRegistry.add(emailSchema, { title: "Email", label: "Email address" });
myRegistry.get(emailSchema); // => { title: "Email", label: "Email address" }

// .describe() es shorthand de .meta({ description })
z.string().describe("An email");

// Integración JSON Schema
z.toJSONSchema(emailSchema);
// → JSON Schema con title, description, examples...
```

> `id` en un registry debe ser único — lanza error si se registra el mismo id dos veces.

## z.interface() — recursive types y optionality precisa (v4)

```typescript
// Tipos recursivos sin z.lazy() ni type cast
const Category = z.interface({
  name: z.string(),
  get subcategories() { return z.array(Category); },
});

// key-optional vs value-optional
z.interface({ "name?": z.string() });          // { name?: string }
z.interface({ name: z.string().optional() });  // { name: string | undefined }
```

> `z.object()` colapsa ambos casos. Usar `z.interface()` cuando la distinción importa (DTOs, contratos WS).

## z.file() — validación de archivos (v4)

```typescript
const uploadSchema = z.file()
  .min(1_000).max(5_000_000).mime(["image/png", "image/jpeg"]);
```

> **Aviso CryptoDuels**: `.mime()` valida el tipo declarado por el cliente. La regla del proyecto exige magic bytes como capa real. `z.file()` es layer 1 (UX), magic bytes es layer 2 (seguridad).

## JSON Schema interop (v4)

```typescript
const schema = z.object({ name: z.string().describe("User's full name") });
const json = z.toJSONSchema(schema);

// JSON Schema → Zod (v4.4, experimental)
const reconstructed = z.fromJSONSchema(jsonSchemaDoc);
// Soporta draft-2020-12, draft-7, draft-4, OpenAPI 3.0
```

> `z.fromJSONSchema()` es **experimental**. Round-trip no garantiza equivalencia 1:1.

## Zod Mini (bundle) — ver `references/mini-bundle.md`

`zod/mini` (~1.88 KB gzipped, tree-shakable) usa API funcional. **CryptoDuels**: evaluar en Q3. No migrar aún.

## React Hook Form — ver `references/rhf-integration.md`

RHF v8 + `@hookform/resolvers` v4+. Gotcha: `z.coerce.*` input `unknown` — pasar genérico `z.coerce.number<number>()`.

## CryptoDuels — Boundaries y Brand Types

### Regla fundamental: `safeParse` en TODOS los límites

**NUNCA usar `.parse()` en handlers WS o eventos on-chain** — lanza excepción no controlada:

```typescript
ws.on("message", (raw) => {
  const result = WsMessageSchema.safeParse(JSON.parse(raw));
  if (!result.success) {
    log.warn({ issues: result.error.issues }, "Invalid WS message");
    return;
  }
  handleMessage(result.data);
});
```

### Boundaries de validación en CryptoDuels

| Boundary | Schema | Método |
|----------|--------|--------|
| WS inbound (worker) | `discriminatedUnion("type", [...])` | `safeParse` siempre |
| Env vars (worker) | `z.stringbool()` para booleans, `z.coerce.number()` para puertos | `parse` al arrancar |
| Blockchain events | Zod sobre ABI-decoded data | `safeParse` — datos externos |
| User forms (frontend) | RHF + `zodResolver` | gestionado por RHF |

### Brand types canónicos CryptoDuels

```typescript
const Bytes32Schema = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
export const DuelId  = Bytes32Schema.brand<"DuelId">();
export const TxHash  = Bytes32Schema.brand<"TxHash">();
export const Address = z.string().regex(/^0x[0-9a-fA-F]{40}$/).brand<"Address">();

// Amount — wire como string, runtime como bigint
export const AmountString = z.string().regex(/^\d+$/).brand<"AmountString">();
export const AmountBigInt = z.coerce.bigint().brand<"AmountBigInt">();
```

> Los brands son **type-level only** — sin runtime overhead. Ver `data-validation-patterns` para el patrón de uso en handlers.

## Keywords
zod, validation, schema, typescript, forms, parsing, treeifyError, flattenError, stringbool, templateLiteral, xor, branded, toJSONSchema, overwrite, interface, recursive, discriminatedUnion, coerce, bigint, file, mini, boundary, cryptoduels, codec, registry, meta, literal, safeExtend, merge, extend
