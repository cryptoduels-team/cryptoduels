---
name: zod-4
description: >
  Zod 4 schema validation patterns.
  Trigger: When using Zod for validation - breaking changes from v3.
license: Apache-2.0
metadata:
  author: gentleman-programming
  version: "1.7"
  lastVerified: "2026-12-01"
scope: shared
auto_invoke:
  - "Trigger: When using Zod for validation - breaking changes from v3"
---

> Verificado: 2026-12-01. **Zod 4.6.7 stable** (latest, release 2026-10-12, fuentes: [4.6.6](https://github.com/colinhacks/zod/releases/tag/v4.6.6) · [4.6.7](https://github.com/colinhacks/zod/releases/tag/v4.6.7)) — sin Zod 5 anunciado, proyecto activo en linea v4. Esta skill cubre la API genérica de Zod 4. Para patrones específicos de CryptoDuels (WS messages, blockchain payloads, SIWE) ver `data-validation-patterns`. Para el protocolo WS envelope con discriminatedUnion + `cid`, ver `message-protocol-design`. No se contradicen, se complementan. **4.6.6** (2026-10-11): release security — se reescribió el historial de `main` para eliminar commits maliciosos pushados con credencial comprometida (PR #6620); NUNCA se publicaron a npm, el provenance de npm nombra copia pre-rewrite (#6620). Cambios visibles: docs locales (importar desde `zod/locales` no `z.locales`, tree-shaking note) + release engineering + **array/set/map comprueban los bounds de tamaño ANTES de parsear elementos** (mitigación CVE-2023-54404). **4.6.7** (2026-10-12): chore commit sin cambios de API. **4.6.0** (2026-09-09, el hot path de hoy es `z.compile()` + `.validate()`/`.validateAsync()` como métodos de esquema): `.validate()`/`.validateAsync()` boolean-only hasta 35x más rápido, `safeParse()` error maps lazy (#6519), `z.properties()` revertido a check-only, standalone eliminado (#6594), `z.withParser()` para instalar un parser generado en build time (#6575), `z.email()` regex simplificado ~2x más rápido (#6573), `z.base64()` linear sin stack overflow (#6534), `z.emoji()` rechaza componentes sueltos (#6532), `z.base64()` rechaza whitespace (#5888), numeric enum `.options()` sin reverse mapping (#6542), memory retention fix en recursive schemas (#6572), `z.iban()` (checksum ISO 7064 MOD 97-10).

## Breaking Changes from Zod 3 (resumen)

```typescript
// ❌ Zod 3 (OLD)
z.string().email()
z.string().uuid()
z.string().url()
z.string().nonempty()
z.object({ name: z.string() }).strict()
z.object({ name: z.string() }).passthrough()
error.format()      // method on ZodError
error.flatten()     // method on ZodError

// ✅ Zod 4 (NEW)
z.email()
z.uuid()
z.url()
z.string().min(1)
z.strictObject({ name: z.string() })   // strict() still works but deprecated
z.looseObject({ name: z.string() })    // passthrough() still works but deprecated
z.treeifyError(error)                  // top-level helper
z.flattenError(error)                  // top-level helper
```

Otros breaks de alto impacto:
- `z.record(K, V)` ahora **requiere 2 argumentos** (key + value schema). Single-arg uso eliminado.
- Desde **4.4** las keys de tipo `z.unknown()`/`z.any()` son **requeridas en parse time** (4.0–4.3 las aceptaban ausentes). Si un schema de payload (evento on-chain, WS) declara `z.object({ ..., extra: z.unknown() })`, una key ausente ahora falla. Fuente: https://zod.dev/v4/changelog
- `.nonempty()` en arrays ya no infiere tuple `[T, ...T[]]`, infiere `T[]` (igual que `.min(1)`).
- `z.function()` deja de ser un schema — es un "function factory" con `.input()` / `.output()` upfront en vez de `.args()` / `.returns()`.
- Error map en `.parse()` **ya no** sobrescribe el del schema (precedencia invertida).
- `.catch()` / `.default()` dentro de campos opcionales ahora **siempre** retornan el valor caught/default, incluso si la prop no estaba en el input.
- `z.nativeEnum()`, `z.promise()`, `z.ostring()`/familia, `z.literal(symbol)` y `.create()` factories estáticas: **deprecadas o eliminadas**.
- `ZodBranded` class **eliminada** — el branding se aplica directamente al tipo inferido (API `.brand<"T">()` user-facing **sin cambios**).
- `.merge()` en ZodObject **deprecated** en v4 — usar `.extend()` o destructuring: `z.object({ ...BaseSchema.shape, ...Add.shape })`. El destructuring tiene mejor performance en tsc. Ver https://zod.dev/v4/changelog?id=deprecates-merge

Codemod oficial: `npx @zod/codemod --transform v3-to-v4 --dry-run ./src` (también `zod-v3-to-v4` community).

## Zod 4.6.x — Changelog relevante (2026-09-09+)

### Breaking / Corrections

- **Security incident (v4.6.6)** — commits maliciosos pushados a `main` con credencial git comprometida (2026-09-21) fueron revertidos y eliminados del historial en PR #6620; NUNCA se publicaron a npm. Provenance npm de 4.6.6 nombra copia pre-rewrite. **CVE-2023-54404** (High, GH advisories, publicado 2026-10-01: memory exhaustion validando colecciones sobredimensionadas) mitigado en **4.6.6**: array/set/map comprueban los bounds de tamaño **antes** de parsear elementos ([advisories](https://github.com/advisories?query=colinhacks+zod) · [4.6.6](https://github.com/colinhacks/zod/releases/tag/v4.6.6)). **CVE-2026-6991** (Moderate, afecta ≤4.3.6): el pin 4.6.7 queda fuera de los dos. Relevante CryptoDuels: siempre verificar provenance de npm en dependencias críticas; para auditoría de supply-chain completa ver `vulnerability-scanner` (fuera de scope de esta skill). Fuente: https://github.com/colinhacks/zod/releases/tag/v4.6.6
- **`safeParse()` construye el error perezosamente (4.6.0)** — los error maps (globales, de locale y per-schema) corren en la **primera lectura de `result.error`**, no al parsear (PR #6519). Un error map con side effects **puede no correr nunca** si nada lee el error; `.parse()` no cambia (construye y lanza de inmediato, stack en el call site). En CryptoDuels: `safeParse().success` sin leer el error es ahora más barato en el path de fallo — mantener el patrón frontera `safeParse` + leer `error.issues` solo al loguear/rechazar (hot path WS: `z.compile()`/`z.validate()`, ver `security-hardening-app`).
- **`z.properties()` revertido a check-only** (4.6.3) — ya no modifica el schema en parse-time (PR #6594, #6536). Para usar `z.properties()` como guard (no-modifying), ahora se usa `.check(...z.properties({...}))`. El standalone `z.properties()` fue eliminado en 4.6.3 — si lo usabas, migrar a `.check(...z.properties(...))`.
- **`z.emoji()` rechaza componentes sueltos** (PR #6532) — antes aceptaba strings con emojis sueltos (sin combinar); ahora rechaza. No afecta a CryptoDuels (no validamos emojis).
- **Numeric enum `.options()` sin reverse mapping** (PR #6542) — solo acepta valores numéricos del enum, no mapea reverse. Útil para asegurar que el schema no acepta valores arbitrarios.
- **`z.base64()` rechaza whitespace** (PR #5888) — más estricto. Si tenías base64 con whitespace, ahora falla.
- **Memory retention fix en schemas recursivos** (PR #6572) — schemas recursivos ya no retienen memoria. Si usas `z.interface()` con recursion (v4.5+), esto es relevante. Fuente: https://zod.dev/blog/zod-4-6?id=memory-retention-in-recursive-schemas
- **Los checks encadenados se pliegan en conjunción para JSON Schema** (PR #6554, #6553) — antes cada check escribía sus bounds encima del anterior; ahora `z.number().min(0).max(23).int()` emite `minimum: 0, maximum: 23` (en 4.5 emitía el rango de `Number.MAX_SAFE_INTEGER`) y `z.string().min(8).length(5)` emite `minLength: 8`. El runtime siempre rechazó lo correcto: **solo estaba mal el schema emitido**. Importa si algún consumidor externo (validador no-ECMAScript, OpenAPI, contrato de API) lee la salida de `z.toJSONSchema()`.
- **Los miembros de metadata se materializan al primer read** (PR #6554) — `.format`, `.minLength`, `.maxLength`, `.minValue`, `.maxValue`, `.isInt`, `.minDate`, `.maxDate` pasan de own properties en construcción a prototype getters. `Object.keys(schema)` en 4.6 devuelve solo `["def","type"]` hasta que algo los lee, así que `Object.assign({}, schema)` copia únicamente los ya leídos. No afecta a `schema.shape` (lo que usa el repo en `apps/web/scripts/check-env.ts`).

### Features nuevas

- **`z.withParser()` para instalar un parser externo (CSP estricta)** (PR #6575) — instala un parser **generado fuera del runtime** (build step o compilador nativo) con el mismo contrato que `z.compile()`, sin `new Function()`. **No es un reemplazo drop-in**: tú aportas el type guard y él responde por el resultado completo; devolver `z.INVALID` delega al runtime, única fuente de `ZodError`. Si el guard devuelve un objeto distinto al del schema (p. ej. sin las keys que `z.object()` strippea), ese es el output.

  ```typescript
  const Player = z.object({ username: z.string(), xp: z.number() });
  const Fast = z.withParser(Player, (input) =>
    isPlayer(input) ? { username: input.username, xp: input.xp } : z.INVALID,
  );
  ```

  En CryptoDuels `apps/web` no tiene paso de build que genere el guard, así que hoy le queda el parser estándar (suficiente para forms); `z.compile()` sigue prohibido en el navegador. Worker sigue usando `z.compile()` / `import 'zod/compile'`.
- **`z.currencyCode()` ISO 4217** (PR #6595) — valida códigos de moneda ISO 4217 (USD, EUR, etc.). No relevante para CryptoDuels (USDC only).
- **`z.iban()`** (4.6.0) — IBAN con checksum ISO 7064 MOD 97-10. No relevante para CryptoDuels (direcciones on-chain, sin transfers bancarias). Fuente: https://github.com/colinhacks/zod/releases/tag/v4.6.0

### Performance (hot path WS — vía recomendada desde 4.6)

- **`z.compile()` + `.validate()`/`.validateAsync()`** — los métodos de esquema son el patrón hot path de hoy: `CompiledInbound.validate(data)` es un type guard booleano que estrecha el tipo (`data.type` dentro del bloque `if`) **sin construir `ZodError`**; short-circuita en el primer issue en orden de parse. `.validateAsync()` para schemas con refinements async. Hasta **35x más rápido que `safeParse().success`** en schemas compilados con input inválido (~5.9x sin compilar; las formas estáticas `z.validate(schema, data)`/`z.validateAsync()` siguen disponibles sin instancia; en CommonJS `z.validate()` vía `require` quedó ~3x más rápido en 4.6, exports sin getters) (https://github.com/colinhacks/zod/releases/tag/v4.6.0, https://zod.dev/blog/zod-4-6?id=validate). **Por qué importa aquí**: el worker de CryptoDuels (ws 8.23.0) atraviesa miles de mensajes WS concurrentes — la frontera valida con `safeParse` en `apps/worker/src/ws/handlers.ts` (expone `error.issues` para loguear/rechazar) y los guards internos usan `.validate()` booleano barato sobre el schema compilado por `import 'zod/compile'` (ver `data-validation-patterns`, `security-hardening-app`). **NO reemplaza `safeParse` en fronteras** WS/API. `z.withParser()` es el equivalente para CSP estricta.
- **`z.email()` regex simplificado ~2x más rápido** (PR #6573) — acepta y rechaza exactamente lo mismo, pero el pattern cambia en tres sitios observables: `z.regexes.email` (ya sin capture groups), `issue.pattern` de un `z.email()` fallido, y el pattern que emite `z.toJSONSchema()`. Componer `z.email()` en un `templateLiteral` deja de aplicar la regla de puntos consecutivos al resto del string.
- **`z.url()` rechaza ~50x más rápido desde 4.6.4** (PR #6588) — `URL.canParse()` en vez de un constructor que lanza: ~90 ns en input inválido contra ~4.6 µs. Con `hostname`/`protocol`/`normalize` usa `URL.parse()` y una URL válida normalizada queda ~5% más lenta. En CryptoDuels `z.url()` solo corre al arrancar (`packages/shared/src/env/env-schema.ts` valida las RPC URLs), así que el ahorro es irrelevante en runtime pero el fail-fast del arranque no cambia.
- **`z.base64()`/`z.base64url()` linear sin stack overflow** (PR #6534) — regex lineal, no recursiva. Una cadena multi-MB ya no desborda la pila del regex. Más seguro contra ReDoS.

## Performance (motivación del jump)

14× faster string parsing · 7× faster array parsing · 2.3× smaller core bundle · ~100× menos TS instantiations · ~10× faster `tsc`.

## Zod 4.5 — Compiled schemas (z.compile)

`z.compile(schema)` pre-compila cualquier schema a un parser JIT (fuente: https://zod.dev/blog/zod-4-5). El resultado se usa **exactamente** como el original — aditivo, sin reglas especiales, misma API:

```typescript
const CompiledInbound = z.compile(InboundMessageSchema);
CompiledInbound.safeParse(data); // ~3–9x mas rapido en objetos/arrays/uniones (hasta 7.8x en bench oficial)
```

- **Fidelidad garantizada**: `data`/`issues` identicos al parser estandar. Si la compilacion no aplica, **fallback al parser estandar con errores identicos** (#6479) — nunca un cambio de semantica. El test suite de zod corre doble (normal + auto-compile global) para asegurarla.
- **Auto-compile global**: `import 'zod/compile'` como PRIMERA sentencia del entry point — todo schema construido despues se auto-compila lazy en su primer parse. Alternativa equivalente: `node --import zod/compile app.js`.
  **Riesgo silencioso**: cualquier reordenacion de imports que ponga un modulo constructor de schemas antes del import pierde el fast path sin error, sin fallo y sin sintoma visible. El comentario de racional en el entry es la defensa.
- **Validación booleana sin `ZodError`** — 4.6+ (PR #6547): la vía recomendada son los métodos `.validate(data)` / `.validateAsync(data)` sobre el schema (type guards, corto-circuito en el primer issue; ~5.9x sin compilar, hasta 35x con `z.compile()`; `.validateAsync()` para refinements async). `z.validate(schema, data)` / `z.validateAsync()` (formas estáticas) siguen disponibles sin instancia. **NO reemplaza `safeParse` en fronteras** — no expone issues para logging ni respuesta de error. Nota 4.6+: los error maps de `safeParse()` corren lazy (PR #6519), al primer `read` de `result.error`, no al parsear; `.parse()` no cambia. Detalle CryptoDuels en la sección Performance. Fuente: https://zod.dev/blog/zod-4-6?id=validate
- **~9x menos memoria de esquema**: `z.string()` pasa de 7.53 KB a 784 B de heap retenido (metodos al prototipo con memoization). Ademas `.safeParse()` en el camino de fallo ~7.5x mas rapido (ZodError perezoso, sin stack eager).

Otras novedades 4.5 **documentadas y NO adoptadas** en CryptoDuels: `z.creditCard()` (12–19 digitos + checksum Luhn), `z.properties()` (contraparte multi-propiedad de `z.property()`), `z.deepPartial()` (de vuelta como funcion top-level; el resultado sigue siendo `ZodObject`), `.exactPartial()` (keys omitibles pero rechaza `undefined` explicito — alinea con `exactOptionalPropertyTypes` de TS), helpers runtime `z.input(schema)`/`z.output(schema)` (proyectan un schema a su lado input/output; no-op sin codecs/pipes), `z.toZod<T>()`, `z.getDiscriminatedOption()`, symbol keys declaradas en `z.object()`, datos ciclicos en schemas recursivos, y nuevos locales (`bn`, `ckb`, `hi`, `kn`, `nn`, `pt-BR`, `sk`, `tk`). Soundness fixes a considerar al bumpar: `z.iso.datetime()` exige segundos (RFC 3339), `.min()/.max()/.length()` cuentan code points Unicode, `__proto__` siempre stripped, `z.ipv6()`/`z.ulid()` mas estrictos.

> **CryptoDuels**: el worker activa auto-compile global con `import 'zod/compile'` como primera sentencia de `apps/worker/src/index.ts` (zod queda external en tsup, asi que en `dist` el import se evalua antes de cualquier modulo con schemas). Web y shared permanecen **sin compilar**: el compilador usa `new Function()` y no debe correr en el navegador (CSP); shared no tiene entry propio. La ganancia real cae sobre el `ClientMessageSchema` del worker (12 variantes), no sobre el `InboundMessageSchema` de shared.
>
> **CSP 4.6+**: `z.withParser()` (PR #6575) instala un parser generado en build time sin `new Function()`, pero **exige que tú aportes el type guard** — no compila el schema por ti. Sin un paso de build que lo genere, `apps/web` se queda con el parser estándar y `z.compile()` sigue prohibido en el navegador. El worker sigue usando `z.compile()` / `import 'zod/compile'` (CSP no aplica a server).

## Top-level string formats (preferir SIEMPRE sobre `z.string().X()`)

```typescript
z.email();        // default regex; configurable con { pattern: z.regexes.html5Email | rfc5322Email | unicodeEmail }
z.uuid();         // { version: "v1".."v8" } o atajos z.uuidv4() / z.uuidv7()
z.guid();         // UUID-permissivo (sin enforcing variant bits)
z.url();
z.httpUrl();      // http/https only
z.hostname();
z.e164();         // teléfonos E.164
z.emoji();
z.base64(); z.base64url();
z.hex(); z.jwt(); z.nanoid();
z.cuid(); z.cuid2(); z.ulid();
z.ipv4(); z.ipv6(); z.cidrv4(); z.cidrv6(); z.mac();
z.hash("sha256"); // o "sha1" | "sha384" | "sha512" | "md5"
z.iso.date(); z.iso.time(); z.iso.datetime(); z.iso.duration();
```

> Las method-forms (`z.string().email()`, etc.) **siguen funcionando** pero están deprecadas y se eliminan en el próximo major. Migrar.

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

if (!result.success) console.log(result.error.issues);

// Strict / loose en v4 → preferir top-level
z.strictObject({ name: z.string() });   // antes: z.object({...}).strict()
z.looseObject({ name: z.string() });    // antes: z.object({...}).passthrough()
```

## Arrays, Records, Tuples

```typescript
const tagsSchema = z.array(z.string()).min(1).max(10);
const numbersSchema = z.array(z.number()).nonempty();   // infiere T[] en v4 (no tuple)

const scoresSchema = z.record(z.string(), z.number());  // v4 requiere 2 args

// Record con keys opcionales (v4.4 — alternativa a partialRecord de v3)
const configSchema = z.looseRecord(z.string(), z.number());  // { [k: string]?: number }

const coordinatesSchema = z.tuple([z.number(), z.number()]);

// Tuple defaults materialize output values (v4.4 — #5661)
// Si una posición tiene default, se aplica al output:
const tSchema = z.tuple([z.string(), z.string().default("fallback")]);
tSchema.parse(["a"]);  // ["a", "fallback"]
// Trailing optional elements ausentes NO se llenan con undefined
z.tuple([z.string(), z.string().optional()]).parse(["a"]);  // ["a"]
```

## Unions, Discriminated Unions, XOR

```typescript
// Union simple — O(n): prueba cada schema secuencialmente
const stringOrNumber = z.union([z.string(), z.number()]);

// Discriminated — O(1): lookup por propiedad discriminadora (propValues map)
// Usar SIEMPRE que todos los miembros compartan un campo literal (ej: "type")
const resultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("success"), data: z.unknown() }),
  z.object({ status: z.literal("error"), error: z.string() }),
]);

// Nested discriminated unions (novedad v4) — composición directa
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

> **v4.4**: `z.union([])`, `z.xor([])`, y `discriminatedUnion([])` no crash en construcción — construyen y fallan en parse-time (#5869). Útil para dynamic union arrays sin empty-check manual.

> **Regla CryptoDuels**: usar `discriminatedUnion` en TODOS los schemas de mensajes WS (protocolo inbound). El campo `type` como discriminador garantiza O(1) + exhaustividad en compile-time. Ver `message-protocol-design` para el patrón EnvelopeBase con `cid`.

## Template Literals (v4 nuevo)

Representa los template literal types de TypeScript como super-regex compuesta:

```typescript
const hello = z.templateLiteral(["hello, ", z.string()]);
// type: `hello, ${string}`

const cssUnits = z.enum(["px", "em", "rem", "%"]);
const css = z.templateLiteral([z.number(), cssUnits]);
// type: `${number}px` | `${number}em` | ...

// Útil para hex addresses (Ethereum/Ronin)
const hexAddress = z.templateLiteral(["0x", z.string().regex(/^[0-9a-fA-F]{40}$/)]);
```

## Stringbool (v4 nuevo)

Coerción "env-style" — útil para `process.env`, query params, etc.

```typescript
const flag = z.stringbool();
flag.parse("true");   // true
flag.parse("1");      // true
flag.parse("yes");    // true
flag.parse("on");     // true
flag.parse("false");  // false
flag.parse("0");      // false
flag.parse(/* otra cosa */);  // ZodError

// Customizable + case-insensitive por defecto
z.stringbool({
  truthy: ["true", "1", "yes", "y", "enabled"],
  falsy:  ["false", "0", "no", "n", "disabled"],
});
```

> Preferir `z.stringbool()` sobre `z.coerce.boolean()` para env vars — `coerce.boolean("false")` retorna `true` (Boolean("false") === true).

## Branded Types (nominal typing)

```typescript
const UserId = z.string().uuid().brand<"UserId">();
type UserId = z.infer<typeof UserId>;       // string & { __brand: "UserId" }

// Permite distinguir tipos con misma shape:
const PlayerAddress = z.string().brand<"PlayerAddress">();
const OperatorAddress = z.string().brand<"OperatorAddress">();
// pasar uno donde se espera el otro → TS error en compile-time
```

> v4 eliminó la clase `ZodBranded` interna. La API `.brand<"T">()` es la misma. Los brands son **type-level only** — desaparecen en runtime.

## Transformations & Coerción

```typescript
const lowercaseEmail = z.email().transform(e => e.toLowerCase());

const numberFromString = z.coerce.number();   // "42" → 42
const dateFromString = z.coerce.date();       // "2024-01-01" → Date
const bigintFromString = z.coerce.bigint();   // "1000000" → 1000000n

const trimmedString = z.preprocess(
  val => typeof val === "string" ? val.trim() : val,
  z.string(),
);
```

> **`z.coerce.bigint()`** — imprescindible en CryptoDuels: los amounts viajan como `string` en JSON (JSON no soporta BigInt nativo). `z.coerce.bigint()` los reconstruye al llegar al worker. No usar `z.bigint()` directo sobre JSON wire.

### `.overwrite(fn)` — transform type-preserving (v4 nuevo)

`.transform(fn)` cambia el tipo inferido (puede romper la cadena). `.overwrite(fn)` muta el valor pero **preserva el tipo del schema** — ideal para normalización:

```typescript
// ✅ overwrite: tipo string se preserva
const normalized = z.string()
  .overwrite(v => v.trim())         // trim — type: string
  .overwrite(v => v.toLowerCase()); // lowercase — type: string

// Equivalente a los built-ins (implementados internamente con overwrite):
z.string().trim();
z.string().toLowerCase();
z.string().toUpperCase();

// ❌ transform: tipo cambia (string → string, pero rompe la inferencia en pipelines)
const lowered = z.string().transform(v => v.toLowerCase()); // type: string (ok pero menos compose)
```

> Regla: normalización (trim, lowercase, slugify) → `.overwrite()`. Conversión de tipo (string → number, string → Date) → `.transform()`.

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
    ctx.addIssue({
      code: "custom",
      message: "Passwords don't match",
      path: ["confirmPassword"],
    });
  }
});
```

## Optional / Nullable / Default

```typescript
z.string().optional();   // T | undefined
z.string().nullable();   // T | null
z.string().nullish();    // T | null | undefined
z.string().default("unknown");
```

> v4 gotcha: si una prop tiene `.default()` o `.catch()` y es `.optional()`, ahora **siempre** retorna el caught/default — incluso si la key no estaba presente en el input. En v3 se ignoraba. Nota: esto se aplica a `.default()` y `.catch()` por igual — en v4 ambos short-circuitan si el input es `undefined`. Fix en 4.4.x para casos edge de `catch()` con keys realmente ausentes en objetos.

## Error Handling — top-level helpers

```typescript
import { z } from "zod";

const result = schema.safeParse(input);
if (!result.success) {
  // Tree (estructura anidada que refleja el schema)
  const tree = z.treeifyError(result.error);
  // { errors: [], properties: { email: { errors: ["Invalid"] } } }

  // Flat (form-friendly)
  const flat = z.flattenError(result.error);
  // { formErrors: string[], fieldErrors: Record<string, string[]> }

  // Pretty print (single string, todos los issues)
  const pretty = z.prettifyError(result.error);
  console.error(pretty);
}
```

| Helper | Output | Status | Cuándo usar |
|---|---|---|---|
| `z.treeifyError(error)` | Estructura anidada que mirror el schema (`errors`, `properties`, `items`) | ✅ Preferido | Schemas anidados, errores estructurados al cliente |
| `z.flattenError(error)` | `{ formErrors, fieldErrors }` | ✅ OK | Schemas planos (forms) |
| `z.prettifyError(error)` | String legible para humanos | ✅ Logs/CLI | Logging, debugging |
| `error.format()` | igual que `treeifyError` (legacy shape) | ❌ Deprecado | Migrar a `z.treeifyError()` |
| `error.flatten()` | igual que `flattenError` | ❌ Deprecado | Migrar a `z.flattenError()` |

## Custom Errors (param `error` unificado)

```typescript
// Zod 4 usa { error } unificado en lugar de message / required_error / invalid_type_error
const schema = z.object({
  name: z.string({ error: "Name must be a string" }),
  email: z.email({ error: "Invalid email format" }),
  age: z.number().min(18, { error: "Must be 18 or older" }),
});

// Custom error map (per-issue)
const customSchema = z.string({
  error: (issue) => {
    if (issue.code === "too_small") return "String is too short";
    return "Invalid string";
  },
});
```

> Precedencia v4: error del **schema** > error pasado a `.parse()`. Era al revés en v3.

## z.interface() — recursive types y optionality precisa (v4 nuevo)

`z.interface()` comparte el mismo parser que `z.object()` pero resuelve dos problemas:

**1. Tipos recursivos sin `z.lazy()`:**

```typescript
// ❌ Zod 3 — verboso y requiere type cast
interface Category { name: string; subcategories: Category[] }
const Category: z.ZodType<Category> = z.object({
  name: z.string(),
  subcategories: z.lazy(() => Category.array()),
});

// ✅ Zod 4 — getter nativo, sin cast
const Category = z.interface({
  name: z.string(),
  get subcategories() { return z.array(Category); },
});
```

**2. Optionality precisa (key-optional vs value-optional):**

```typescript
// key-optional: la propiedad puede no existir
z.interface({ "name?": z.string() });          // { name?: string }

// value-optional: la propiedad existe pero puede ser undefined
z.interface({ name: z.string().optional() });  // { name: string | undefined }
```

> `z.object()` colapsa ambos casos (compatibilidad v3). Usar `z.interface()` cuando la distinción importa (APIs, contratos WS, DTOs on-chain).

## z.file() — validación de archivos (v4 nuevo)

```typescript
const uploadSchema = z.file()
  .min(1_000)              // tamaño mínimo en bytes
  .max(5_000_000)          // 5 MB máximo
  .mime(["image/png", "image/jpeg"]);
```

> **Aviso CryptoDuels**: `.mime()` valida el MIME type declarado por el cliente — NO verifica magic bytes. La regla del proyecto exige validación por **content signature (magic bytes)** como capa real de seguridad. `z.file()` es layer 1 (UX), la validación de magic bytes es layer 2 (seguridad).

## JSON Schema interop (v4)

```typescript
// Zod → JSON Schema (built-in, no library externa)
const schema = z.object({
  name: z.string().describe("User's full name"),
  age: z.number().meta({ examples: [18, 99] }),
});
const json = z.toJSONSchema(schema);
// → JSON Schema con descriptions y metadata

// JSON Schema → Zod (v4.4 — experimental)
const reconstructed = z.fromJSONSchema(jsonSchemaDoc);
// Soporta draft-2020-12, draft-7, draft-4, OpenAPI 3.0
```

> `z.fromJSONSchema()` es **experimental**. Round-trip (`Zod → JSONSchema → Zod`) **no garantiza** equivalencia 1:1.
> Desde 4.6, `z.fromJSONSchema()` **fuerza 6 keywords que antes ignoraba** (`minProperties`/`maxProperties`, `uniqueItems`, `contains`, `minContains`/`maxContains`): un documento JSON Schema que antes se aceptaba ahora puede rechazar inputs (fuente: https://github.com/colinhacks/zod/releases).
> Desde 4.6, la salida de `z.toJSONSchema()` pliega los checks encadenados en conjunción (PR #6554, #6553): antes `.min(0).max(23).int()` emitía el rango de `Number.MAX_SAFE_INTEGER`. Si algún consumidor externo lee ese JSON Schema, el output cambió.

## React Hook Form Integration

```typescript
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";  // v4+ requiere @hookform/resolvers v4+

const schema = z.object({ email: z.email(), password: z.string().min(8) });

const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof schema>>({
  resolver: zodResolver(schema),
});
```

> Ecosystem v4-ready (Jul 2026): tRPC v11+, @tanstack/react-form, Conform, react-hook-form v8 + @hookform/resolvers v4+.

## Zod Mini (bundle-size variant)

| Variant | Gzipped | Tree-shakable |
|---------|---------|---------------|
| Zod v3 | ~20 KB | No |
| Zod v4 standard | ~17 KB | Limitado |
| `zod/mini` | ~1.88 KB | Sí |
| Valibot | ~1.37 KB | Sí |

`zod/mini` usa API funcional en lugar de method chaining — los bundlers pueden eliminar lo que no se usa:

```typescript
// Zod standard (method chaining — difícil de tree-shake)
z.string().optional().nullable()

// zod/mini (funcional — tree-shakable)
import { z } from "zod/mini";
z.nullable(z.optional(z.string()))
```

> Desde 4.5 Zod Mini también se publica como paquete standalone `@zod/mini`, versionado en lockstep con `zod` (https://zod.dev/blog/zod-4-6): útil si quieres el subconjunto mini sin arrastrar el paquete completo en el árbol de deps.

**Gotcha**: `zod/mini` no carga el locale `en` automáticamente — todos los errores muestran "Invalid input" por defecto. Si necesitas mensajes de error legibles, configurar locale explícitamente.

> **CryptoDuels Q3/Q4 2026**: evaluar migración del frontend a `zod/mini` para reducir bundle. **No migrar aún** — prioridad actual es cobertura funcional. Decisión en Q4 tras medir bundle real con `bundlephobia` o `next-bundle-analyzer`.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/cryptoduels-boundaries-y-brand-types.md`](references/cryptoduels-boundaries-y-brand-types.md): CryptoDuels — Boundaries y Brand Types, Keywords.
