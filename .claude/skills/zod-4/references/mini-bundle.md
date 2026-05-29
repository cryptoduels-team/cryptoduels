# Zod Mini — Bundle Size Variant

| Variant | Gzipped | Tree-shakable |
|---------|---------|---------------|
| Zod v3 | ~20 KB | No |
| Zod v4 standard | ~17 KB | Limitado |
| `zod/mini` | ~1.88 KB | Sí |
| Valibot | ~1.37 KB | Sí |

`zod/mini` usa API funcional en lugar de method chaining — los bundlers pueden eliminar lo que no se usa:

```typescript
// Zod standard (method chaining — difícil de tree-shake)
z.string().optional().nullable()

// zod/mini (funcional — tree-shakable)
import { z } from "zod/mini";
z.nullable(z.optional(z.string()))
```

**Gotcha**: `zod/mini` no carga el locale `en` automáticamente — todos los errores muestran "Invalid input" por defecto. Si necesitas mensajes de error legibles, configurar locale explícitamente.

**CryptoDuels Q3**: evaluar migración del frontend a `zod/mini` para reducir bundle. **No migrar aún** — prioridad actual es cobertura funcional. Decisión en Q3 tras medir bundle real con `bundlephobia` o `next-bundle-analyzer`.

## Entry points del paquete `zod`

```typescript
import { z } from "zod";          // Full Zod — uso estándar
import * as z from "zod/mini";    // Zod Mini (API funcional, tree-shakable)
import * as core from "zod/v4/core"; // Core internals — solo para autores de librerías
```

> El alias `"zod/v4/mini"` era la ruta durante el período de transición (zod@3.25.x). Con `zod@4.x` instalado directamente, el import canónico es `"zod/mini"`. **CryptoDuels usa `zod@^4.4` en el worker** — usar `"zod/mini"` si se adopta.
