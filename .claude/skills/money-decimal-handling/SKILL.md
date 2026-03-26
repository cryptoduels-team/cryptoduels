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
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-03-18

# Money & Decimal Handling

## Contexto CryptoDuels

Campos monetarios en la plataforma:
- **Entry fees**: monto USDC por duelo. Precision: 6 decimales (USDC standard)
- **Prize pool**: entry fee x 2 - fee
- **Fees**: `fee = (2 * entryAmount * feeBps) / 10000` sobre pot total. Distribucion: 20% RON + 20% treasury + 60% ops
- **Balances**: depositos/retiros en USDC

Stack: Solidity uint256 (on-chain) → viem BigInt (backend/frontend) → string (API/JSON) → formatted display.
Moneda unica: USDC (6 decimales, address `0x0b7007c13325c48911f73a2dad5fa5dcbf808adc`).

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

### En el cliente: formateo para display

```typescript
// Formatear USDC para mostrar
function formatUSDC(rawAmount: bigint | string): string {
  const value = typeof rawAmount === 'string' ? rawAmount : formatUnits(rawAmount, 6)
  const num = parseFloat(value)

  // Para montos >= 1, mostrar 2 decimales
  if (num >= 1) {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num) + ' USDC'
  }

  // Para montos < 1, mostrar hasta 6 decimales significativos
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(num) + ' USDC'
}

formatUSDC(10_000_000n)   // "10.00 USDC"
formatUSDC(500_000n)      // "0.50 USDC"
formatUSDC(1_234_567n)    // "1.23 USDC"
formatUSDC(123n)          // "0.000123 USDC"
```

## Intl.NumberFormat — Referencia Rapida

```typescript
// USDC standard (2 decimales)
new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
// 1234.5 → "1,234.50"

// Porcentaje (fee display)
new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 1 })
// 0.05 → "5.0%"

// Basis points → porcentaje
function bpsToPercent(bps: number): string {
  return (bps / 100).toFixed(2) + '%'
}
bpsToPercent(500)  // "5.00%"
```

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

1. Log to Sentry as `fatal` level with full context (expected vs actual, block number, timestamp)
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

Cross-reference: `monitoring-observability` covers the Sentry alerting and dashboard side. This section covers the verification logic itself.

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
```

## Key Principles

1. **BigInt everywhere** — Desde Solidity uint256 hasta frontend display boundary
2. **parseUnits/formatUnits** — Unica conversion entre human-readable y raw
3. **Multiply before divide** — En BigInt, division trunca. Siempre multiplicar primero
4. **Remainder to last** — En distribuciones, el ultimo receptor absorbe el remainder
5. **String in JSON** — BigInt no es serializable. Siempre `.toString()` en API boundary
6. **6 decimales USDC** — `parseUnits(x, 6)`, `formatUnits(x, 6)`. NUNCA hardcodear 18 (eso es ETH)

## Mapa de Contenido

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/rounding-strategies.md` | Comparativa de modos de redondeo con ejemplos numericos | Decidir estrategia de redondeo para fees |
| `docs/ECONOMY.md` | Tiers, fees, distribucion completa | Implementar economia del juego |

## CryptoDuels Cross-References

| Necesidad | Skill |
|-----------|-------|
| Validar inputs USDC del usuario (Zod schemas) | `data-validation-patterns` |
| Serializar BigInt en API responses y WS messages | `api-patterns` |
| Manejo de errores en calculos de fees y precision | `error-handling-patterns` |
| Cachear tiers y fee configs en Redis | `caching-strategies` |
