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
verified: 2026-12-01
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/rounding-strategies.md` — load only when choosing a rounding strategy (ROUND_DOWN vs ROUND_HALF_EVEN, etc.)
> - `references/display-formatting.md` — load when implementing display formatting beyond `formatUSDC` (timestamps relativos, fechas, porcentajes, anti-patrones detallados)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-12-01 — viem **2.58.8** latest estable ([releases](https://github.com/wevm/viem/releases), 26 nov 2026); 2.58.5–2.58.8 no tocan money semantics — op-stack withdrawals, `erc4626Abi`, viem/tempo y nuevas chains ([release 2.58.8](https://github.com/wevm/viem/releases/tag/viem%402.58.8)); sin advisories npm abiertas ([GitHub Advisory DB](https://api.github.com/advisories?affects=viem), consulta 2026-12-01).
>
> Verificación previa 2026-11-24 — viem 2.58.4 latest estable ([releases](https://github.com/wevm/viem/releases), 21 nov 2026). 2.58.0 fue minor de rendimiento (ABI encoding/decoding, event logs, RLP, hex utils, formatters — incluye los paths de `parseUnits`/`formatUnits` — y request batching; [release](https://github.com/wevm/viem/releases/tag/viem%402.58.0)); los parches 2.58.1–2.58.3 no tocan money semantics (SIWE hardened, empty body → `HttpRequestError`, `validateTypedData` array length [#5556](https://github.com/wevm/viem/issues/5556)). Sin advisories de seguridad abiertas ([GitHub Advisories](https://github.com/advisories?query=viem)). El repo pinnea **exacto `2.57.16`** en `apps/web`, `apps/worker`, `contracts` y `packages/shared` — no `^2.56.7`.
> `parseUnits`/`formatUnits` sin cambios de firma ni semantica ([fuente](https://github.com/wevm/viem/blob/viem%402.58.0/src/utils/unit/parseUnits.ts)). **Consecuencia del pin**: los fixes de `parseEventLogs` (2.57.17), `getLogs({ blockRange })`/`iterateLogs` y `waitForTransactionReceipt({ signal })` (2.57.18) NO estan en el repo — ver *Leer amounts on-chain*.
> Resto verificado: `sendTransactionSync` retry en code 4 ([2.57.15](https://github.com/wevm/viem/releases/tag/viem%402.57.15)) si esta en el pin; Isthmus operator fee [#4290](https://github.com/wevm/viem/pull/4290); `getStorageValues` [#5124](https://github.com/wevm/viem/pull/5124); QuickNode `-32007` retry [#5083](https://github.com/wevm/viem/pull/5083); Wagmi pin `wagmi: ^2` (tanto-widget); viem 3 solo en `next` (`3.0.0-next.15`) — NO migrar.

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

### TypeScript: `parseUnits` acepta `string` — el cast a `${number}` sobra

`parseUnits(value: string, decimals: number): bigint` desde viem 2.12.0 hasta 2.58.8 ([fuente](https://github.com/wevm/viem/blob/viem%402.58.0/src/utils/unit/parseUnits.ts)). No hace falta cast ni helper: `parseUnits(userInput, 6)` compila con `string`. Si ves un cast con el template literal `` `${number}` `` en el repo, es ruido — el parametro es `string` liso.

### Pero `parseUnits` redondea, no rechaza decimales de mas

Con 6 decimales, `'10.1234567'` **no lanza**: redondea half-up (digito 7 >= 5 → carry) a `10_123_457n`; con `'10.1234564'` trunca a `10_123_456n`. En un deposito o withdraw el monto ejecutado no es el que el usuario escribio (por encima si el 7º digito es >= 5, por debajo si no). La validacion real es el schema Zod (seccion Zod abajo), no el parser ([fuente](https://github.com/wevm/viem/blob/viem%402.57.16/src/utils/unit/Value.ts#L117)).

Comportamiento del `Value.from` en el pin 2.57.16:

| Input | Resultado |
|---|---|
| `''`, `'.'`, `'-'`, `'-.'` | `InvalidDecimalNumberError` (regex estricta) |
| `'-1.5'` | `-1_500_000n` — negativo **si** se acepta: rechazarlo en el schema, no en el parser |
| `'10.1234567'` | `10_123_457n` (redondeo, no error) |
| `'1e6'`, `'0x10'` | `InvalidDecimalNumberError` |

Sustenta miles de jugadores concurrentes porque el rechazo ocurre en el borde (WS/API) antes de tocar el contrato: un amount mal formado nunca llega a una tx que gaste gas.

### Wagmi v2 (`useBalance` sin campo `formatted`)

Wagmi v2 stable — `useBalance` no devuelve `formatted`, NO acepta `unit`. Llamar `formatUnits` de viem:

```typescript
import { formatUnits } from 'viem'
const { data } = useBalance({ address, token: USDC })
return <span>{data ? formatUSDC(data.value) : '—'}</span>
```

> **Nota wagmi v3**: v3.7.7 existe pero **CryptoDuels NO migra** — tanto-widget requiere wagmi v2 (pin `wagmi: ^2` en `package.json`). Los hooks Tempo DeFi (Tempo Zone) como `useDepositStatus`/`useWaitForTempoBlock` son irrelevantes para CryptoDuels (no usamos Tempo). Money patterns (formatUnits/parseUnits) viven en viem, no en wagmi — son independientes del versionado de wagmi.

### Leer amounts on-chain (event logs) — y que falta en el pin

Los amounts de `Deposited`/`Withdrawn`/`DuelResolved` son `bigint`. Cuatro cosas de viem afectan directamente esa lectura:

| Comportamiento | Version | Estado en el repo (2.57.16) | Impacto CryptoDuels |
|---|---|---|---|
| Filtros `args` con JS `number` nunca matchean un `bigint` decodificado (`===` estricto) | fix en [2.57.17](https://github.com/wevm/viem/releases/tag/viem%402.57.17) / [#5428](https://github.com/wevm/viem/pull/5428) | **NO incluido** | Filtrar con `bigint` (`{ player: address, amount: 1_000_000n }`) o los logs `Deposited` vuelven vacios → balance off-chain desincronizado del on-chain |
| `getLogs({ blockRange })` + `iterateLogs`: pide en paginas de N bloques y **parte a la mitad** el rango que el RPC rechaza | [2.57.18](https://github.com/wevm/viem/releases/tag/viem%402.57.18) / [#5447](https://github.com/wevm/viem/pull/5447) | **NO incluido** | El backfill de `Deposited` en boot del worker deja de necesitar chunking manual contra los limites de rango de los RPC de Ronin |
| `waitForTransactionReceipt({ signal })` aborta la espera con la razon del signal | [2.57.18](https://github.com/wevm/viem/releases/tag/viem%402.57.18) / [#5443](https://github.com/wevm/viem/pull/5443) | **NO incluido** | En `SIGTERM`, abortar los waits de withdraw/deposit en vez de retener el drain del worker |
| `sendTransactionSync`/`writeContractSync` reintenta cuando el nodo acepto la tx pero corto la espera (`eth_sendRawTransactionSync` code 4) | [2.57.15](https://github.com/wevm/viem/releases/tag/viem%402.57.15) / [#5377](https://github.com/wevm/viem/pull/5377) | **incluido** | Evita liberar el nonce y reenviar un withdraw ya aceptado — doble salida de fondos |

Regla practica: al tocar cualquier lectura de amounts por logs, escribir el filtro como `bigint` explicito. El bump a `2.57.18`+ es la unica via para `blockRange`/`signal`; mientras el pin no suba, el chunking manual de `getLogs` sigue siendo obligatorio (ver `on-chain-event-listener`).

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

### Replacer global para WS (aspiracional)

> **Estado (2026-11-18): NO implementado.** El archivo `apps/worker/src/ws/serializer.ts` no existe (es el serializador de ordenamiento de mensajes, `apps/worker/src/ws/message-serializer.ts`, que no toca serializacion JSON). Las respuestas WS actuales usan `ServerMessage` (type seguro, sin campos BigInt — todos los amounts se formatean a string antes de construir el payload, ver `formatUsdc` en `packages/shared/src/lib/format.ts`).
>
> Cuando se necesite un replacer centralizado para objetos con multiples BigInt, el patron seria:
>
> ```typescript
> export const bigintReplacer = (_k: string, v: unknown): unknown =>
>   typeof v === 'bigint' ? v.toString() : v
>
> // Uso en ws.send():
> ws.send(JSON.stringify(gameState, bigintReplacer))
> ```
>
> No implementarlo hasta que se tenga un caso real: el coste de mantenimiento supera el beneficio si los payloads siempre pasan por formatters explicitos.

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

## Testing de dinero: harness e2e (bot-funding, wallet-bridge)

Un harness de fondeo gasta dinero de testnet y es código de dinero: se valida como el producto.

- **Balance primero, transferencia después — y solo el déficit.** `scripts/e2e-integration/lib/bot-funding.ts:128-136` lee `vault.balances(bot)` y sale sin tocar nada si ya está fondeado; `:140-146` topa solo el RON que falta y `:148-172` solo el USDC que falta. Una transferencia incondicional duplica el fondeo entre runs (el bug original del PR #1814).
- **El gate es el escrow, no la wallet.** El early-return mira el balance del vault: es la condición que hace el harness idempotente en runs repetidos.
- **Assert del receipt, no del log.** Los movimientos de valor (`:166-169` transfer, `:190-192` deposit) hacen `waitForTransactionReceipt` + `status !== 'success'` → `throw`. Un revert logueado deja el harness corriendo como si hubiera fondeado. Gap residual declarado: el `approve` exacto (`:176-182`) y el envío RON (`:143-144`) awaits el receipt pero aún no inspeccionan `status` — la regla es la norma; cubrirlas es el follow-up.
- **Nonces: mismo principio.** `scripts/e2e-integration/wallet-bridge.ts:143-144` y `:210-229` no confían en el `pending` del RPC: leen una vez y firman por encima del nonce más alto ya usado (`Math.max(baseNonce, lastSignedNonce + 1)`), como la operator nonce queue.
- **«Idempotente» en un docblock no es una prueba.** Si el comentario afirma una propiedad, el harness la ejercita (re-run verde sin ninguna transferencia) o el comentario se borra: la claim narrativa fue el finding, no el código.

## Key Principles

1. **BigInt everywhere** — Desde Solidity uint256 hasta frontend display boundary
2. **parseUnits/formatUnits** — Unica conversion entre human-readable y raw
3. **Multiply before divide** — En BigInt, division trunca. Siempre multiplicar primero
4. **Remainder to last** — En distribuciones, el ultimo receptor absorbe el remainder
5. **String in JSON** — BigInt no es serializable. Siempre `.toString()` en API boundary
6. **6 decimales USDC** — `parseUnits(x, 6)`, `formatUnits(x, 6)`. NUNCA hardcodear 18 (eso es ETH)
7. **Nunca mezclar BigInt y Number** — `bigint + number` lanza `TypeError`. Convertir explicitamente con `BigInt(n)`
8. **Validar antes de parsear** — `parseUnits` acepta `string` pero **redondea** los decimales que sobren. El regex Zod (`^\d+(\.\d{1,6})?$`) es lo que impide que un monto con 7 decimales o negativo llegue al contrato
9. **Serializacion WS multi-field** — aspiracional: si hay varios BigInt en el objeto, un `bigintReplacer` centralizado evita omisiones; actualmente los amounts se formatean con `formatUsdc` antes de construir los `ServerMessage` (sin campos BigInt)

## Future Watch

| Tema | Estado 2026-10 | Accion |
|------|----------------|--------|
| ECMAScript Decimal proposal (TC39) | **Stage 1** — base IEEE 754 Decimal128. NO esta en ES2026 | Vigilar pero NO migrar — BigInt sigue siendo la opcion correcta para CryptoDuels (representamos enteros, no decimales arbitrarios) |
| `JSON.rawJSON()` (TC39) | **Stage 4** — parte de ES2026. Chrome/Firefox OK. Safari pendiente (2026-05) | NO usar aun en prod — Safari blocker. Revisar Q4 2026. Patron `.toString()` sigue siendo el correcto |
| viem 3.0 | Pre-release en el tag `next` (`3.0.0-next.15`); `latest` sigue en 2.58.8 ([npm dist-tags](https://registry.npmjs.org/viem)) | Sin accion — no migrar hasta que `latest` sea 3.x y hardhat-viem/rocketh/tanto-wagmi lo soporten |
| viem 2.58.x | Minor de rendimiento (ABI encode/decode, event logs, RLP, hex utils, formatters, request batching) + parches 2.58.1–3 sin money impact ([release 2.58.0](https://github.com/wevm/viem/releases/tag/viem%402.58.0), [releases](https://github.com/wevm/viem/releases)) | Bump candidato; el bloqueante real sigue siendo 2.57.18 (blockRange/signal) y 2.57.17 (fix de filtros bigint). La decision del bump es de otra tarea — esta skill solo documenta el pin exacto 2.57.16 |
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
