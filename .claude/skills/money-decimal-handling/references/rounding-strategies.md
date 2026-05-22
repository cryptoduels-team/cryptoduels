# Rounding Strategies para USDC

## El problema del redondeo en BigInt

BigInt division trunca (floor division). No hay punto flotante, no hay "0.5 rounding".

```typescript
10n / 3n  // 3n (not 3.333...)
7n / 2n   // 3n (not 3.5)
```

## Cuando importa

| Contexto | Estrategia | Razon |
|----------|-----------|-------|
| Fee calculation | Truncar (BigInt default) | Jugador nunca paga mas de lo declarado |
| Fee distribution | Remainder to last | Garantiza sum == total (ver abajo) |
| Display al usuario | formatUnits + parseFloat + Intl.NumberFormat | UX standard |
| On-chain | Solidity integer division (trunca) | Consistente con contrato |

## Truncation is OK for CryptoDuels

A diferencia de contabilidad tradicional donde banker's rounding importa para grandes volumenes, en CryptoDuels:

1. **USDC tiene 6 decimales** — la minima unidad es 0.000001 USDC
2. **Las fees son sobre el pot total** — `(amount * 2 * feeBps) / 10000`
3. **BigInt trunca** — el jugador nunca paga mas, la plataforma absorbe el rounding loss (fraccion de centavo)
4. **Consistencia** — el contrato Solidity hace lo mismo (integer division trunca)

## Remainder Pattern (Fee Distribution)

El unico rounding que importa: cuando distribuyes fees entre 3 wallets.

```typescript
function distributeFee(totalFee: bigint): { ron: bigint; treasury: bigint; ops: bigint } {
  const ron = (totalFee * 20n) / 100n       // 20% — trunca
  const treasury = (totalFee * 20n) / 100n  // 20% — trunca
  const ops = totalFee - ron - treasury      // 60% + remainder

  // INVARIANTE: ron + treasury + ops === totalFee (siempre!)
  return { ron, treasury, ops }
}

// Ejemplo: totalFee = 1_000_001n (1.000001 USDC)
// ron = 200_000n, treasury = 200_000n, ops = 600_001n
// Sum = 1_000_001n
```

**Regla**: El ultimo receptor siempre recibe `total - sum_of_others`. Esto garantiza que no se pierde ni se crea dinero.

## Display Rounding

Para display, usar los formatters string-safe del codebase real (`apps/web/src/shared/lib/format.ts`). **No usar `parseFloat` ni `Number()` sobre amounts** — el codebase hace aritmética de string directamente sobre el BigInt para evitar pérdida de precisión y redondeo involuntario.

```typescript
import { formatUSDC, formatUSDCIntl } from '@/shared/lib/format'

// formatUSDC: punto como separador decimal, sin miles, TRUNCA (no redondea)
formatUSDC(1_234_567n)    // "1.23"   (trunca, no "1.24")
formatUSDC(1_235_000n)    // "1.23"   (trunca — display conservador, nunca muestra más de lo que hay)
formatUSDC(999_999n)      // "0.99"   (trunca — nunca "1.00")

// formatUSDCIntl: locale es-ES, separador de miles con punto, decimal con coma
formatUSDCIntl(1_234_567n)    // "1,23"
formatUSDCIntl(1_500_000_000n) // "1.500,00"
```

**Diferencia clave con Intl.NumberFormat**: `Intl` redondea por defecto (`halfExpand`). Los formatters del codebase **truncan** — el usuario nunca ve más USDC de los que tiene. Esto es deliberado para dinero.

Ver implementación completa en `references/display-formatting.md`.

## Recomendacion CryptoDuels

- **On-chain**: BigInt truncation (Solidity default). Consistente, predecible, seguro
- **Fee distribution**: Remainder to last receiver. Invariante: sum == total
- **Display**: `Intl.NumberFormat` con `halfExpand` (default del navegador)
- **NO usar banker's rounding** — innecesario para USDC con BigInt truncation
