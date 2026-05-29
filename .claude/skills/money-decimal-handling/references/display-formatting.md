# Display Formatting (Intl API) — CryptoDuels

Formateo de USDC, fechas, tiempos relativos y porcentajes con `Intl.*` para `es-ES` (norma RAE).

## Por que NO `style: 'currency'`

USDC **no es ISO 4217**. No existe un codigo de moneda registrado para USDC, asi que `Intl.NumberFormat` con `style: 'currency', currency: 'USDC'` lanza `RangeError`. Tampoco usar `currency: 'USD'` — USDC no es USD, y mostraria `$` o `US$` que es incorrecto.

**Patron correcto**: formato numerico plano + sufijo "USDC" manual.

## Locale es-ES (obligatorio)

Toda la UI es es-ES (norma RAE) segun CLAUDE.md. Los separadores son:

| Locale | Miles | Decimal | Ejemplo |
|--------|-------|---------|---------|
| `es-ES` | `.` | `,` | `1.500,00` |
| `en-US` | `,` | `.` | `1,500.00` |

**SIEMPRE usar `es-ES`** en formatters. Si en el futuro se soportan otros locales, el locale se sacara de contexto (i18n), pero el default es `es-ES`.

## formatUSDC — Funcion principal (implementacion real)

La implementacion real en `apps/web/src/shared/lib/format.ts` usa aritmética de string sobre BigInt directamente — **cero floats, cero `parseFloat`**. Trunca (no redondea) para nunca mostrar mas de lo que el usuario tiene.

```typescript
// apps/web/src/shared/lib/format.ts — implementacion real
export function formatUSDC(amount: bigint, decimals: 2 | 6 = 2): string {
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const str = abs.toString().padStart(7, '0');
  const whole = str.slice(0, -6) || '0';
  const decimal = str.slice(-6).slice(0, decimals);
  return `${negative ? '-' : ''}${whole}.${decimal}`;
}

export function formatUSDCFull(amount: bigint): string {
  return formatUSDC(amount, 6);
}

export function formatUSDCIntl(amount: bigint): string {
  const raw = formatUSDC(amount, 6);
  const [whole, frac] = raw.split('.');
  const withThousands = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const trimmed = frac.replace(/0+$/, '') || '00';
  const padded = trimmed.length < 2 ? trimmed.padEnd(2, '0') : trimmed;
  return `${withThousands},${padded}`;
}

export function formatUSDCWithPrefix(amount: bigint): string {
  return `USDC ${formatUSDCIntl(amount)}`;
}

// Ejemplos:
formatUSDC(10_000_000n)          // "10.00"
formatUSDC(1_500_000_000n)       // "1500000.00" — usar formatUSDCIntl para miles
formatUSDC(1_005_000n)           // "1.00"  (trunca, no "1.01")
formatUSDC(1_234_560_000n, 6)    // "1234.560000"
formatUSDCIntl(1_500_000_000n)   // "1.500,00"
formatUSDCWithPrefix(1_234_560_000n) // "USDC 1.234,56"
```

**Principios clave**:
- El sufijo `USDC` lo añade el caller salvo `formatUSDCWithPrefix`
- `formatUSDC` devuelve punto (`.`) como separador decimal — es el formato interno. `formatUSDCIntl` convierte a es-ES (`,` decimal, `.` miles)
- No se instancian formatters `Intl.NumberFormat` — toda la logica es aritmetica de string

> **Anti-patron historico**: en versiones anteriores de este skill se documentaba `formatUSDC` usando `parseFloat(formatUnits(rawAmount, 6))` + `Intl.NumberFormat`. Ese patron introduce float y redondeo involuntario. El codebase real NUNCA usa ese enfoque.

## Intl.RelativeTimeFormat — Timestamps de duelos

Para mostrar "hace 3 minutos", "hace 1 hora" en resultados de duelos y actividad:

```typescript
const relativeFormatter = new Intl.RelativeTimeFormat('es', {
  numeric: 'auto',  // "ayer" en vez de "hace 1 dia"
  style: 'long',
})

const DIVISIONS: { amount: number; name: Intl.RelativeTimeFormatUnit }[] = [
  { amount: 60, name: 'seconds' },
  { amount: 60, name: 'minutes' },
  { amount: 24, name: 'hours' },
  { amount: 7, name: 'days' },
  { amount: 4.34524, name: 'weeks' },
  { amount: 12, name: 'months' },
  { amount: Infinity, name: 'years' },
]

export function timeAgo(dateMs: number): string {
  let duration = (dateMs - Date.now()) / 1000

  for (const division of DIVISIONS) {
    if (Math.abs(duration) < division.amount) {
      return relativeFormatter.format(Math.round(duration), division.name)
    }
    duration /= division.amount
  }

  return relativeFormatter.format(Math.round(duration), 'years')
}

// Ejemplos:
timeAgo(Date.now() - 30_000)      // "hace 30 segundos"
timeAgo(Date.now() - 180_000)     // "hace 3 minutos"
timeAgo(Date.now() - 86_400_000)  // "ayer"
```

## Intl.DateTimeFormat — Fechas absolutas

Para historial de duelos, registros, y cualquier fecha que no sea reciente:

```typescript
const dateFormatter = new Intl.DateTimeFormat('es-ES', {
  dateStyle: 'medium',
  timeStyle: 'short',
})

const dateOnlyFormatter = new Intl.DateTimeFormat('es-ES', {
  dateStyle: 'long',
})

// Ejemplos:
dateFormatter.format(new Date())      // "26 mar 2026, 14:30"
dateOnlyFormatter.format(new Date())  // "26 de marzo de 2026"
```

## Porcentajes y basis points

```typescript
const percentFormatter = new Intl.NumberFormat('es-ES', {
  style: 'percent',
  minimumFractionDigits: 1,
})

// 0.05 → "5,0 %"   (nota: es-ES pone espacio antes de %)

function bpsToPercent(bps: number): string {
  return percentFormatter.format(bps / 10000)
}

bpsToPercent(500)   // "5,0 %"
bpsToPercent(250)   // "2,5 %"
```

## Anti-patrones de formateo

```typescript
// MAL: toFixed() — ignora locale, separador siempre es "."
(10.5).toFixed(2)  // "10.50" (ingles, no es-ES)

// MAL: template literals con interpolacion manual
`${(amount / 1_000_000).toFixed(2)} USDC`  // Float + toFixed = doble error

// MAL: style: 'currency' con USDC
new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'USDC' })
// RangeError: Invalid currency code

// MAL: currency: 'USD' como workaround
new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'USD' })
// "10,00 US$" — incorrecto, USDC ≠ USD

// MAL: crear Intl formatter dentro de un render/loop
function BadComponent({ amount }: { amount: bigint }) {
  // Se crea un nuevo formatter en CADA render — costoso
  const fmt = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2 })
  return <span>{fmt.format(Number(formatUnits(amount, 6)))} USDC</span>
}

// MAL: usar parseFloat para formatear amounts USDC
import { formatUnits } from 'viem'
const display = parseFloat(formatUnits(amount, 6)).toFixed(2) + ' USDC'
// Introduce float → perdida de precision y redondeo no controlado

// BIEN: usar los formatters del codebase real (string-safe, cero float)
import { formatUSDCIntl } from '@/shared/lib/format'
const display = formatUSDCIntl(amount) + ' USDC'  // "1.234,56 USDC"

// BIEN: formatter fuera del componente o en un modulo de utilidades
```

## Nota sobre expansion futura

Toda la UI es actualmente **es-ES (norma RAE)** segun CLAUDE.md. Si en el futuro se soportan mas locales, los formatters deben recibir el locale como parametro (o via React context i18n). `Intl` maneja esto nativamente — por eso se usa en vez de formateo manual con `toFixed()` o string manipulation, que solo funcionaria para un locale hardcoded.
