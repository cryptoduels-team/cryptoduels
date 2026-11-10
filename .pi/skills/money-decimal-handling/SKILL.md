---
name: money-decimal-handling
description: Manejo preciso de USDC (6 decimales) con BigInt/viem, almacenamiento on-chain como uint256, formatUnits/parseUnits para display, y serializacion segura. Use when implementing fee calculations, prize distribution, USDC formatting, or any field that stores money. Triggers on BigInt, money, currency, USDC, parseUnits, formatUnits, precision, rounding, fee, bps.
trigger: "cuando manejes USDC, BigInt, fees, precision decimal, o formatUnits/parseUnits"
scope: shared
auto_invoke:
  - "manejar USDC/precision decimal"
  - "calcular fees/distribuciones"
  - "formatear/parsear unidades"
  - "serializar BigInt"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/rounding-strategies.md` — load only when choosing a rounding strategy (ROUND_DOWN vs ROUND_HALF_EVEN, etc.)
> - `references/display-formatting.md` — load when implementing display formatting beyond `formatUSDC` (timestamps relativos, fechas, porcentajes, anti-patrones detallados)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-11-10 (viem 2.57.17 latest estable — 2.57.x PATCH-only, [release notes](https://github.com/wevm/viem/releases/tag/viem%402.57.17); formatUnits/parseUnits/BaseError.walk intactos; repo resuelve 2.56.7 via lockfile (contracts pin exacto, web/worker/shared `^2.56.7` en `packages/shared/package.json`, `contracts/package.json`); minor sin breaking changes relevantes entre 2.56.7→2.57.17; `parseEventLogs`/`getLogs` ya no pierden matches cuando el filtro es JS number y el valor decoded es bigint — directamente relevante para leer amounts de eventos on-chain; fix `waitForTransactionReceipt` concurrencia [#5142](https://github.com/wevm/viem/pull/5142), `getStorageValues` batch storage read [#5124](https://github.com/wevm/viem/pull/5124); QuickNode `-32007` retry [#5083](https://github.com/wevm/viem/pull/5083); Isthmus operator fee [#4290](https://github.com/wevm/viem/pull/4290); Wagmi v2 pin `^2` (repo — tanto-widget requiere v2; v3 3.7.7 existe pero NO migrar); ECMAScript Decimal Stage 1 sin cambios; JSON.rawJSON() Stage 4 — Chrome/Firefox OK, Safari pending)

# Money & Decimal Handling

## Contexto CryptoDuels

Campos monetarios en la plataforma:
- **Entry fees**: monto USDC por duelo. Precision: 6 decimales (USDC standard)
- **Prize pool**: entry fee x 2 - fee
- **Fees**: `fee = (2 * entryAmount * feeBps) / 10000` sobre pot total. Distribucion: 20% RON + 20% treasury + 60% ops
- **Balances**: depositos/retiros en USDC

Stack: Solidity uint256 (on-chain) → viem BigInt (backend/frontend) → string (API/JSON) → formatted display.
Moneda unica: USDC (6 decimales, address `0x0b7007c13325c48911f73a2dad5fa5dcbf808adc`).

> **USDC es un proxy upgradeable**: Circle/Sky Mavis pueden cambiar la implementacion. Aunque `decimals()` ha sido `6` siempre, NO hardcodearlo en logica que no sea trivial. Para constantes/labels esta bien (`USDC_DECIMALS = 6`), pero los flujos de deposit/withdraw pueden leer `decimals()` on-chain una vez en init para defenderse. Auditorias recientes (2025-2026) flaggean este patron como medium-severity en cross-chain protocols. En CryptoDuels, como solo soportamos USDC en Ronin, el riesgo es bajo — pero registrar `decimals()` en boot del worker es una mitigacion barata.
>
> **USDC cross-chain trap**: USDC nativo (Circle) siempre usa 6 decimales. Sin embargo, USDC en BSC (Binance-Peg) usa **18 decimales** — es un token puente diferente. Si CryptoDuels expande a otras chains, nunca asumir 6 decimales sin verificar `decimals()` on-chain. Por ahora (Ronin-only), `USDC_DECIMALS = 6` es correcto.

## Regla de Oro

```
0.1 + 0.2 === 0.30000000000000004 // JavaScript float64
```

**NUNCA usar `number` nativo para dinero.** En CryptoDuels todo es BigInt:

| Estrategia | Cuando usar | Complejidad |
|------------|-------------|-------------|
| **BigInt (uint256)** | On-chain y off-chain, siempre | Baja |
| **viem parseUnits/formatUnits** | Conversion human ↔ raw | Baja |
| **Dinero.js** | Si necesitas multi-moneda | Alta (innecesario aqui) |

**Recomendacion CryptoDuels**: BigInt nativo en todas las capas + `formatUnits(value, 6)` solo en display boundary.

## Arbol de Decision

```
¿Almacenar/transmitir?
  └─ SIEMPRE BigInt (uint256 on-chain, bigint en TS)

¿Enviar en API response / JSON?
  └─ SIEMPRE como string (BigInt no es JSON-serializable)

¿Mostrar al usuario?
  └─ formatUnits(value, 6) + Intl.NumberFormat o formateo manual

¿Recibir del usuario (input)?
  └─ parseUnits(inputString, 6) → BigInt
```

## On-Chain: Solidity uint256

### Schema (Contrato)

```solidity
// contracts/src/CryptoDuelsVault.sol
struct TierConfig {
    uint256 amount;     // Entry amount in USDC (6 decimals). Ej: 1_000_000 = 1 USDC
    uint16 feeBps;      // Fee in basis points. Ej: 500 = 5%
    bool active;
}

struct Duel {
    address player1;
    address player2;
    uint256 amount;     // Entry amount per player
    uint256 fee;        // Total fee deducted from pot
    // ...
}

mapping(address => uint256) public balances; // Player USDC balances (6 decimals)
```

### Fee Calculation (Solidity)

```solidity
function _calculateFee(uint256 entryAmount, uint16 feeBps) internal pure returns (uint256) {
    return (entryAmount * 2 * feeBps) / 10000;
}

// Ejemplo: entryAmount = 10_000_000 (10 USDC), feeBps = 500 (5%)
// fee = (10_000_000 * 2 * 500) / 10000 = 1_000_000 (1 USDC)
// prize = 10_000_000 * 2 - 1_000_000 = 19_000_000 (19 USDC)
```

## Off-Chain: viem BigInt

### parseUnits / formatUnits

```typescript
import { parseUnits, formatUnits } from 'viem'

// Human → Raw (para enviar al contrato)
const amount = parseUnits('10', 6)       // 10_000_000n (10 USDC)
const small = parseUnits('0.5', 6)       // 500_000n (0.5 USDC)
const micro = parseUnits('0.000001', 6)  // 1n (minima unidad)

// Raw → Human (para mostrar al usuario)
formatUnits(10_000_000n, 6)  // "10"
formatUnits(500_000n, 6)     // "0.5"
formatUnits(1n, 6)           // "0.000001"
```

**CRITICO**: Siempre usar `parseUnits(string, 6)`, nunca `BigInt(float * 1e6)`.

### Ronin OP Stack gas model (Isthmus fix #4290)

viem 2.55.16 corrigio el gas oracle para OP Stack chains (`basefee + vrfGasPriceOffset`): [PR #4290](https://github.com/wevm/viem/pull/4290). Como Ronin es L2 OP Stack, este fix afecta gas estimation si se usa `estimateGas` de viem para operator tx (deposit, withdraw, duel resolution). Para money handling puro (formatUnits/parseUnits) no impacta — pero si tu worker hace `estimateGas` manual, actualizar a viem >= 2.55.16 es critico.

### Gotcha TypeScript: `parseUnits` espera `${number}` (template literal type)

Desde viem 2.x, `parseUnits` tipa el primer argumento como ` `${number}` `, no `string`. Si tu input es `string` (formularios, API), TypeScript se queja. Dos soluciones:

```typescript
// Opcion 1: helper local (recomendado para inputs del usuario)
import { parseUnits as viemParseUnits } from 'viem'

export function parseUSDC(value: string): bigint {
  return viemParseUnits(value as `${number}`, 6)
}

// Opcion 2: validar + cast con Zod (mejor: valida formato antes)
import { z } from 'zod'
import { parseUnits } from 'viem'

const usdcInput = z.string().regex(/^\d+(\.\d{1,6})?$/)
const safe = usdcInput.parse(userInput) as `${number}`
const raw = parseUnits(safe, 6)
```

El cast es seguro despues de validar con regex/Zod — si el string no matchea ` `${number}` ` runtime, viem lanza `InvalidDecimalNumberError` igualmente.

### Wagmi v2 (`useBalance` sin campo `formatted`)

Wagmi v2 stable — `useBalance` no devuelve `formatted`, NO acepta `unit`. Llamar `formatUnits` de viem:

```typescript
import { formatUnits } from 'viem'
const { data } = useBalance({ address, token: USDC })
return <span>{data ? formatUSDC(data.value) : '—'}</span>
```

> **Nota wagmi v3**: v3.7.7 existe pero **CryptoDuels NO migra** — tanto-widget requiere wagmi v2 (pin `wagmi: ^2` en `package.json`). Los hooks Tempo DeFi (Tempo Zone) como `useDepositStatus`/`useWaitForTempoBlock` son irrelevantes para CryptoDuels (no usamos Tempo). Money patterns (formatUnits/parseUnits) viven en viem, no en wagmi — son independientes del versionado de wagmi.

### Fee Calculation (TypeScript)

```typescript
function calculateFee(entryAmount: bigint, feeBps: number): bigint {
  return (entryAmount * 2n * BigInt(feeBps)) / 10000n
}

function calculatePrize(entryAmount: bigint, feeBps: number): bigint {
  const fee = calculateFee(entryAmount, feeBps)
  return entryAmount * 2n - fee
}

// Ejemplo
const entry = parseUnits('10', 6)         // 10_000_000n
const fee = calculateFee(entry, 500)       // 1_000_000n (1 USDC)
const prize = calculatePrize(entry, 500)   // 19_000_000n (19 USDC)

// Fee distribution
function distributeFee(totalFee: bigint): { ron: bigint; treasury: bigint; ops: bigint } {
  const ron = (totalFee * 20n) / 100n       // 20%
  const treasury = (totalFee * 20n) / 100n  // 20%
  const ops = totalFee - ron - treasury      // 60% (remainder to avoid rounding loss)
  return { ron, treasury, ops }
}
```

## Serializacion — BigInt → JSON → Cliente

### El problema

```typescript
const balance = await vaultContract.read.balances([address])
typeof balance // "bigint"

JSON.stringify({ balance }) // TypeError: BigInt can't be serialized
```

### Solucion: toString() en API boundary

```typescript
// API Route
export async function GET(req: Request) {
  const balance = await vaultContract.read.balances([address])
  return Response.json({
    balance: balance.toString(),  // "10000000"
    formatted: formatUnits(balance, 6),  // "10" (convenience for display)
  })
}

// Cliente: string → BigInt para operaciones
const data = await fetch('/api/balance').then(r => r.json())
const balanceBigInt = BigInt(data.balance) // Reconstruir para operaciones
```

**Regla API**: TODO campo BigInt se serializa como `string`. El cliente lo reconstruye con `BigInt()`.

### Replacer global (WS messages y respuestas masivas)

Cuando un objeto tiene multiples campos BigInt (ej: WS game state), usar replacer es mas ergonomico que `.toString()` manual en cada campo:

```typescript
// apps/worker/src/ws/serializer.ts — reutilizar en todos los ws.send()
export const bigintReplacer = (_k: string, v: unknown): unknown =>
  typeof v === 'bigint' ? v.toString() : v

// Uso
ws.send(JSON.stringify(gameState, bigintReplacer))
```

### JSON.rawJSON() — ES2026 (futuro nativo)

ES2026 introduce `JSON.rawJSON()` para serializar BigInt como numero JSON nativo (sin comillas), eliminando el problema de precision en el receptor:

```typescript
// ES2026 — Stage 4, Chrome/Firefox OK, Safari pendiente (2026-05)
const payload = {
  balance: JSON.rawJSON(balance.toString()),  // → {"balance":10000000} (numero, no string)
}
JSON.stringify(payload)  // '{"balance":10000000}'

// Receptor que soporte bigint nativo (ej: otro worker Node.js 22+):
JSON.parse('{"balance":10000000}', (key, value, context) => {
  if (key === 'balance') return BigInt(context.source)
  return value
})
```

**Estado CryptoDuels**: NO usar aun en produccion — Safari no lo soporta. Mantener patron `.toString()`. Revisar en Q4 2026 cuando Safari actualice. Cuando llegue, `bigintReplacer` podra eliminarse gradualmente.

### En el cliente: formateo para display

Ver seccion completa en **Display Formatting (Intl API)** abajo.

## Display Formatting (Intl API)

Locale obligatorio: `es-ES` (norma RAE — `1.500,00` con `.` miles y `,` decimal). USDC NO es ISO 4217, asi que **NUNCA** usar `style: 'currency'` con `'USDC'` (RangeError) ni con `'USD'` (mostraria `$`/`US$`).

**Patron**: `Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })` + sufijo `' USDC'` manual. Instanciar formatters **una vez** fuera de componentes (caros de crear, baratos de usar).

```typescript
import { formatUnits } from 'viem'

const usdcFormatter = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatUSDC(rawAmount: bigint): string {
  return usdcFormatter.format(parseFloat(formatUnits(rawAmount, 6))) + ' USDC'
}
```

**Patrones extendidos** (Intl.RelativeTimeFormat para "hace 3 min", Intl.DateTimeFormat para fechas absolutas, porcentajes desde basis points, anti-patrones detallados): ver `references/display-formatting.md`.

## Zod Schema para campos monetarios

```typescript
import { z } from 'zod'

// Input del usuario (string USDC amount) → validar como numero positivo
export const usdcInputSchema = z.string()
  .regex(/^\d+(\.\d{1,6})?$/, 'Formato: 10.50 (max 6 decimales)')
  .refine((val) => parseFloat(val) > 0, 'Debe ser mayor a 0')

// BigInt como string (desde API)
export const bigintStringSchema = z.string()
  .regex(/^\d+$/, 'Debe ser un numero entero positivo')
  .transform((val) => BigInt(val))

// Tier ID
export const tierIdSchema = z.number().int().min(0).max(10)

// Fee en basis points
export const feeBpsSchema = z.number().int().min(0).max(10000)
```

## Reconciliation Process

The accounting invariant for CryptoDuels:

```
sum(playerBalances[]) + sum(activeEscrows[]) == USDC.balanceOf(vault)
```

### Verification Script

Use viem `multicall` to read all player balances and escrows from the Vault contract, then compare with `USDC.balanceOf(vault)`. Run as a periodic check, not just on-demand.

### Frequency

| Trigger | Interval |
|---------|----------|
| Periodic (worker cron) | Every 5 minutes |
| Post-batch | After every duel resolution batch |
| On-demand | Admin API endpoint |

### Discrepancy Handling

1. Log to error tracking as `fatal` level with full context (expected vs actual, block number, timestamp)
2. Pause new deposits (do NOT pause withdrawals — players must always be able to exit)
3. Alert operator via webhook (PagerDuty/Discord)
4. Trigger manual investigation

### Root Causes of Drift

| Cause | Mitigation |
|-------|-----------|
| Failed VRF callback (gas) | Monitor pending VRF, manual recovery script |
| Race condition in concurrent resolution | Per-duel mutex, idempotent resolution |
| Reverted operator tx (nonce gap) | Nonce queue with gap detection |
| Contract upgrade storage collision | Storage gap pattern, upgrade tests |

### Anti-pattern

Trusting off-chain state (Redis balances, WS notifications) as source of truth for fund amounts. The blockchain is always authoritative — off-chain is a cache.

Cross-reference: `monitoring-observability` covers the error tracking alerting and dashboard side. This section covers the verification logic itself.

## Anti-Patrones

```typescript
// MAL: Float para dinero
const precio = 10.50
const fee = precio * 0.05 // 0.5250000000000001

// MAL: BigInt desde float
BigInt(10.5 * 1e6) // BigInt(10500000.000000001) → error o imprecision
// BIEN:
parseUnits('10.5', 6)  // 10_500_000n

// MAL: BigInt directo en JSON
return Response.json({ balance: balanceBigInt })  // TypeError!
// BIEN:
return Response.json({ balance: balanceBigInt.toString() })

// MAL: number para amounts on-chain
const amount: number = 10000000
// BIEN:
const amount: bigint = 10_000_000n  // o parseUnits('10', 6)

// MAL: Division antes de multiplicacion (pierde precision)
const fee = (amount / 10000n) * BigInt(feeBps) * 2n  // Trunca temprano!
// BIEN:
const fee = (amount * 2n * BigInt(feeBps)) / 10000n  // Multiplica primero

// MAL: Ignorar remainder en fee distribution
const ron = totalFee / 5n    // 20% pero pierde remainder
const treasury = totalFee / 5n
const ops = totalFee / 5n * 3n  // Estos 3 no suman totalFee!
// BIEN: ultimo receiver recibe remainder
const ops = totalFee - ron - treasury  // Garantiza sum == totalFee

// MAL: mezclar BigInt con Number en operaciones (TypeError runtime)
const balance = parseUnits('10', 6)
const fee = balance * 0.05  // TypeError: Cannot mix BigInt and other types
// BIEN: convertir explicitamente o usar BigInt en ambos lados
const fee = (balance * 5n) / 100n  // BigInt puro
// O si necesitas un % derivado de Number (raro):
const fee = (balance * BigInt(Math.round(0.05 * 10000))) / 10000n

// MAL: BigInt → Number sin verificar safe range (perdida silenciosa)
const balance = await contract.read.balances([address])  // bigint, posible 21M USDC = 21_000_000_000_000n
const display = Number(balance)  // OK si < 2^53, pero peligroso si crece
// BIEN: usar formatUnits que devuelve string, luego parseFloat solo para Intl
const display = parseFloat(formatUnits(balance, 6))  // safe — 21M cabe en double

// MAL: confiar en JSON.stringify default con BigInt (TypeError)
JSON.stringify({ amount: 10n })  // TypeError
// BIEN: replacer global o toString explicito
const replacer = (_k: string, v: unknown) => typeof v === 'bigint' ? v.toString() : v
JSON.stringify({ amount: 10n }, replacer)  // '{"amount":"10"}'
```

## Key Principles

1. **BigInt everywhere** — Desde Solidity uint256 hasta frontend display boundary
2. **parseUnits/formatUnits** — Unica conversion entre human-readable y raw
3. **Multiply before divide** — En BigInt, division trunca. Siempre multiplicar primero
4. **Remainder to last** — En distribuciones, el ultimo receptor absorbe el remainder
5. **String in JSON** — BigInt no es serializable. Siempre `.toString()` en API boundary
6. **6 decimales USDC** — `parseUnits(x, 6)`, `formatUnits(x, 6)`. NUNCA hardcodear 18 (eso es ETH)
7. **Nunca mezclar BigInt y Number** — `bigint + number` lanza `TypeError`. Convertir explicitamente con `BigInt(n)`
8. **Validar antes de cast** — `parseUnits` espera ` `${number}` `. Si tu input es `string`, validar con Zod/regex y luego castear
9. **Replacer para WS / multi-field** — si hay varios BigInt en el objeto, usar `bigintReplacer` centralizado; `.toString()` manual es propenso a omisiones

## Future Watch

| Tema | Estado 2026-10 | Accion |
|------|----------------|--------|
| ECMAScript Decimal proposal (TC39) | **Stage 1** — base IEEE 754 Decimal128. NO esta en ES2026 | Vigilar pero NO migrar — BigInt sigue siendo la opcion correcta para CryptoDuels (representamos enteros, no decimales arbitrarios) |
| `JSON.rawJSON()` (TC39) | **Stage 4** — parte de ES2026. Chrome/Firefox OK. Safari pendiente (2026-05) | NO usar aun en prod — Safari blocker. Revisar Q4 2026. Patron `.toString()` sigue siendo el correcto |
| viem 3.0 | No anunciado a 2026-10. v2.57.17 latest estable ([release](https://github.com/wevm/viem/releases/tag/viem%402.57.17)) | Sin accion |
| Wagmi v3 | **v3.7.7 release (2026-08) pero NO usar** — tanto-widget requiere v2. Pin `wagmi: ^2` (`apps/web/package.json`). Hooks Tempo (`useDepositStatus`, `useWaitForTempoBlock`) irrelevantes para CryptoDuels | No migrar — esperar tanto-widget compat con v3. Money patterns en viem, no afectados |
| USDC nativo en Ronin (no CCIP) | No anunciado | Si llega, reemplazar address — el patron BigInt/6-dec no cambia |

**Nota**: Aunque Decimal128 llegue eventualmente a JS, **CryptoDuels seguira usando BigInt** porque las cantidades on-chain son enteros (uint256), no decimales arbitrarios. La conversion a Decimal128 solo tendria sentido para display avanzado (porcentajes con muchos decimales, scoring), no para fee/balance arithmetic.

## Mapa de Contenido

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/rounding-strategies.md` | Comparativa de modos de redondeo con ejemplos numericos | Decidir estrategia de redondeo para fees |
| `references/display-formatting.md` | Intl.* completo: RelativeTimeFormat, DateTimeFormat, percent, anti-patrones | Formateo avanzado mas alla de `formatUSDC` |
| `docs/product/ECONOMY.md` | Tiers, fees, distribucion completa | Implementar economia del juego |

## CryptoDuels Cross-References

| Necesidad | Skill |
|-----------|-------|
| Validar inputs USDC del usuario (Zod schemas) | `data-validation-patterns` |
| Serializar BigInt en API responses y WS messages | `api-patterns` |
| Manejo de errores en calculos de fees y precision | `error-handling-patterns` |
| Cachear tiers y fee configs en Redis | `caching-strategies` |
