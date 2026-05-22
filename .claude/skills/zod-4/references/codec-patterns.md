# z.codec — Transformaciones bidireccionales (v4.1+)

`z.codec()` define una transformación **bidireccional** entre dos schemas. A diferencia de `.transform()` (unidireccional), un codec puede codificar y decodificar.

## API básica

```typescript
const stringToDate = z.codec(
  z.iso.datetime(),  // input schema: ISO date string
  z.date(),          // output schema: Date object
  {
    decode: (isoString) => new Date(isoString),   // ISO string → Date
    encode: (date) => date.toISOString(),           // Date → ISO string
  }
);

stringToDate.decode("2024-01-15T10:30:00.000Z"); // => Date
stringToDate.encode(new Date("2024-01-15"));      // => string
```

## Funciones top-level

```typescript
z.decode(codec, input);   // forward: input → output (input strongly typed)
z.encode(codec, output);  // reverse: output → input

// Invertir un codec (swap input ↔ output)
const dateToString = z.invertCodec(stringToDate);
z.decode(dateToString, new Date("2024-01-15")); // => string
```

## Caso CryptoDuels: bigint wire ↔ runtime

```typescript
// USDC amounts viajan como string en JSON wire, se usan como bigint en runtime
const amountCodec = z.codec(
  z.string().regex(/^\d+$/),  // wire: string
  z.bigint(),                  // runtime: bigint
  {
    decode: (s) => BigInt(s),
    encode: (n) => n.toString(),
  }
);
```

## `.transform()` vs `z.codec()`

| | `.transform()` | `z.codec()` |
|---|---|---|
| Dirección | Unidireccional | Bidireccional |
| `z.encode()` | ❌ lanza runtime Error | ✅ funciona |
| Uso | Conversiones sin retorno | Serialización/deserialización |

> `.decode()` espera un input **fuertemente tipado**, no `unknown`. Para datos externos, usa `safeParse` primero, luego el codec.

## Nota sobre z.stringbool()

`z.stringbool()` es internamente un codec desde v4.1:

```typescript
const sb = z.stringbool();
sb.decode("true");  // => true (boolean)
sb.encode(true);    // => "true" (string)
```
