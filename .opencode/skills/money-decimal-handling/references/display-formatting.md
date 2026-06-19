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

## formatUSDC — Funcion principal

```typescript
import { formatUnits } from 'viem'

const usdcFormatter = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const usdcFormatterPrecise = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
})

/**
 * Formatea un monto USDC raw (bigint 6 decimales) para display.
 * Montos >= 1 USDC: 2 decimales. Montos < 1 USDC: hasta 6 decimales.
 */
export function formatUSDC(rawAmount: bigint): string {
  const value = formatUnits(rawAmount, 6)
  const num = parseFloat(value)

  if (num >= 1) {
    return usdcFormatter.format(num) + ' USDC'
  }

  return usdcFormatterPrecise.format(num) + ' USDC'
}

// Ejemplos:
formatUSDC(10_000_000n)   // "10,00 USDC"
formatUSDC(1_500_000_000n) // "1.500,00 USDC"
formatUSDC(500_000n)      // "0,50 USDC"
formatUSDC(1_234_567n)    // "1,23 USDC"
formatUSDC(123n)          // "0,000123 USDC"
```

**Nota**: Los formatters se instancian UNA vez fuera de la funcion — `Intl.NumberFormat` es costoso de crear, barato de usar.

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

// BIEN: formatter fuera del componente o en un modulo de utilidades
```

## Nota sobre expansion futura

Toda la UI es actualmente **es-ES (norma RAE)** segun CLAUDE.md. Si en el futuro se soportan mas locales, los formatters deben recibir el locale como parametro (o via React context i18n). `Intl` maneja esto nativamente — por eso se usa en vez de formateo manual con `toFixed()` o string manipulation, que solo funcionaria para un locale hardcoded.
