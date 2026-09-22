# Phosphor Icons v2.1.8+ — Deprecations Map

Phosphor Icons v2.1.8+ deprecate los nombres cortos de iconos. Todos los exports ahora requieren el `Icon` suffix.

| Deprecated (v2.1.7-) | Correcto (v2.1.8+) |
|----------------------|-------------------|
| `ArrowRight` | `ArrowRightIcon` |
| `ArrowLeft` | `ArrowLeftIcon` |
| `User` | `UserIcon` |
| `Trophy` | `TrophyIcon` |
| `Wallet` | `WalletIcon` |
| `Dice5` | `Dice5Icon` |
| `CoinFlip` | `CoinFlipIcon` |
| `Ghost` | `GhostIcon` |

**Importante**: El package `@phosphor-icons/react` en SSR también requiere el `*Icon` suffix:
```tsx
import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr";
```

**Migracion**: Usar `npx phosphor-icons-react-migrate` o migrar manualmente. El lockfile de CryptoDuels ya resuelve `2.1.10` donde estas deprecaciones estan activas.

**Fuente**: https://github.com/phosphor-icons/react/releases/tag/v2.1.8