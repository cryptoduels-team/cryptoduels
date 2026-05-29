# Gotchas de `.refine()` / `.superRefine()` en Zod 4

## ctx.path no disponible en `.superRefine()`

La nueva arquitectura de parsing de Zod 4 mejora el rendimiento eliminando el tracking de rutas en tiempo de refinement. `ctx.path` ya no existe como propiedad.

```typescript
// ❌ ctx.path NO disponible (eliminado en v4)
z.string().superRefine((val, ctx) => {
  ctx.path; // undefined — no lanza error, simplemente no existe

  // ✅ path dentro de addIssue sí funciona (es la path de la issue, no del schema)
  ctx.addIssue({ code: "custom", message: "Error en campo", path: ["confirmPassword"] });
});
```

## Type predicates en `.refine()` no narrowan

En Zod 4, los type predicates pasados a `.refine()` no cambian el tipo inferido del schema:

```typescript
// ❌ YA NO funciona para narrowing
const mySchema = z.unknown().refine((val): val is string => typeof val === "string");
type MySchema = z.infer<typeof mySchema>;
// Zod 3: string
// Zod 4: unknown  ← el tipo no se estrecha

// ✅ Para narrowing real, usar z.instanceof() o z.union() con tipos concretos
const stringSchema = z.string(); // z.infer → string
```

## Segundo argumento de `.refine()` como función — eliminado

El overload que aceptaba una función como segundo argumento fue eliminado:

```typescript
// ❌ Zod 3: segundo arg podía ser una función
z.string().refine(
  val => val.length > 10,
  val => ({ message: `"${val}" is too short` }) // ❌ overload eliminado
);

// ✅ Zod 4: segundo arg es siempre un objeto
z.string().refine(val => val.length > 10, { message: "String too short" });

// ✅ O usar el param error con callback para mensajes dinámicos:
z.string({
  error: (issue) => issue.code === "too_small" ? "Too short" : "Invalid",
});
```

## `.check()` — solo en `zod/mini`

Zod 4 introduce `.check()` como generalización de refinements en la variante mini:

```typescript
import * as z from "zod/mini";

z.array(z.number()).check(
  z.minLength(5),
  z.maxLength(10),
  z.refine(arr => arr.includes(5))
);
```

> En Zod estándar (`import { z } from "zod"`), seguir usando `.refine()` / `.superRefine()` directamente.
