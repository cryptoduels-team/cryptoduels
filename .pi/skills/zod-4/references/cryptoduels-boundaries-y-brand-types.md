# zod-4 — material de referencia

## CryptoDuels — Boundaries y Brand Types

### Regla fundamental: `safeParse` en TODOS los límites

**NUNCA usar `.parse()` en handlers WS o eventos on-chain** — lanza excepción no controlada. Siempre `safeParse`:

```typescript
// ✅ WS handler inbound
ws.on("message", (raw) => {
  const result = WsMessageSchema.safeParse(JSON.parse(raw));
  if (!result.success) {
    log.warn({ issues: result.error.issues }, "Invalid WS message");
    return; // drop silently o enviar error frame
  }
  handleMessage(result.data);
});
```

### Boundaries de validación en CryptoDuels

| Boundary | Schema | Método |
|----------|--------|--------|
| WS inbound (worker) | `discriminatedUnion("type", [...])` | `safeParse` siempre |
| Env vars (worker) | `z.stringbool()` para booleans, `z.coerce.number()` para puertos | `parse` al arrancar (fallo rápido) |
| Blockchain events | Zod sobre ABI-decoded data | `safeParse` — datos externos |
| User forms (frontend) | RHF + `zodResolver` | gestionado por RHF |

### Brand types canónicos CryptoDuels

```typescript
// Bytes32 — IDs on-chain son bytes32, NO UUID
const Bytes32Schema = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
export const DuelId   = Bytes32Schema.brand<"DuelId">();
export const TxHash   = Bytes32Schema.brand<"TxHash">();

// Address Ronin/Ethereum — 20 bytes = 40 hex chars
export const Address  = z.string().regex(/^0x[0-9a-fA-F]{40}$/).brand<"Address">();

// Amount — wire como string, runtime como bigint
export const AmountString = z.string().regex(/^\d+$/).brand<"AmountString">();
// Para parsear del wire → bigint:
export const AmountBigInt = z.coerce.bigint().brand<"AmountBigInt">();

// Tipos inferidos: type DuelId = z.infer<typeof DuelId>, etc.
```

> Los brands son **type-level only** — no hay runtime overhead. Impiden mezclar `DuelId` con `TxHash` aunque ambos sean `0x + 64 hex chars`. Ver `data-validation-patterns` para el patrón completo de uso en handlers.

## Keywords
zod, validation, schema, typescript, forms, parsing, treeifyError, flattenError, stringbool, templateLiteral, xor, branded, toJSONSchema, fromJSONSchema, overwrite, interface, recursive, discriminatedUnion, coerce, bigint, file, mini, @zod/mini, boundary, compile, zod/compile, validate, withParser, iban, currencyCode, properties, creditCard, deepPartial, exactPartial, cryptoduels
