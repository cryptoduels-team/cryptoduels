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

Para mostrar al usuario, usar Intl.NumberFormat que maneja rounding internamente:

```typescript
import { formatUnits } from 'viem'

function formatUSDC(raw: bigint, decimals = 2): string {
  const human = formatUnits(raw, 6)
  const num = parseFloat(human)

  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num) + ' USDC'
}

formatUSDC(1_234_567n)     // "1.23 USDC"
formatUSDC(1_235_000n)     // "1.24 USDC" (halfExpand by default)
formatUSDC(999_999n)       // "1.00 USDC" (rounds up)
```

## Recomendacion CryptoDuels

- **On-chain**: BigInt truncation (Solidity default). Consistente, predecible, seguro
- **Fee distribution**: Remainder to last receiver. Invariante: sum == total
- **Display**: `Intl.NumberFormat` con `halfExpand` (default del navegador)
- **NO usar banker's rounding** — innecesario para USDC con BigInt truncation
