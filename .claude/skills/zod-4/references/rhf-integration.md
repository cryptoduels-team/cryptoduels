# React Hook Form Integration

```typescript
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";  // v4+ requiere @hookform/resolvers v4+

const schema = z.object({
  email: z.email(),
  password: z.string().min(8),
});

type FormData = z.infer<typeof schema>;

function Form() {
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <input {...register("email")} />
      {errors.email && <span>{errors.email.message}</span>}
    </form>
  );
}
```

> Ecosystem v4-ready (May 2026): tRPC v11+, @tanstack/react-form, Conform, react-hook-form v8 + @hookform/resolvers v4+.

## Gotcha: z.coerce con react-hook-form

RHF deriva el tipo del formulario de `z.input<typeof schema>`. En Zod 4, `z.coerce.*` tiene `input: unknown`, lo que causa conflicto:

```typescript
// ❌ TypeScript error en RHF
const schema = z.object({ age: z.coerce.number() });
// Type 'unknown' is not assignable to type 'number | undefined'

// ✅ Solución: especificar el tipo de input explícitamente
const schema = z.object({ age: z.coerce.number<number>() });
```
