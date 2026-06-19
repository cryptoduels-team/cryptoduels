---
title: React 19 API Changes (ref, use(), Context Provider syntax)
impact: MEDIUM
impactDescription: cleaner component definitions, context usage, and provider syntax
tags: react19, refs, context, hooks, use
---

## React 19 API Changes

> **⚠️ React 19+ only.** Skip this if you're on React 18 or earlier.

React 19.x introduce tres cambios de API que afectan directamente la composicion:
1. `ref` como prop regular (sin `forwardRef`)
2. `use()` reemplaza `useContext()` con capacidad condicional
3. Context Provider como elemento directo (sin `.Provider`)

---

### 1. ref como prop regular (sin forwardRef)

**Incorrecto (forwardRef en React 19):**

```tsx
const ComposerInput = forwardRef<TextInput, Props>((props, ref) => {
  return <TextInput ref={ref} {...props} />
})
```

**Correcto (ref como prop regular):**

```tsx
function ComposerInput({ ref, ...props }: Props & { ref?: React.Ref<TextInput> }) {
  return <TextInput ref={ref} {...props} />
}
```

---

### 2. use() en lugar de useContext() — con lectura condicional

**Incorrecto (useContext en React 19):**

```tsx
const value = useContext(MyContext)
```

**Correcto (use() en lugar de useContext()):**

```tsx
const value = use(MyContext)
```

**Ventaja clave: `use()` puede llamarse condicionalmente**, algo imposible con `useContext()`:

```tsx
function DuelCard({ duel }: { duel: Duel }) {
  // Solo leer el contexto de admin si el usuario tiene rol admin
  if (duel.requiresAdminContext) {
    const adminCtx = use(AdminContext)  // ✅ Condicional OK con use()
    return <AdminDuelView duel={duel} admin={adminCtx} />
  }
  return <PublicDuelView duel={duel} />
}
```

`use()` es compatible con Suspense: si se le pasa una Promise, suspende el componente hasta que resuelve.

---

### 3. Context Provider — sintaxis simplificada en React 19

En React 19, el Context puede usarse directamente como Provider sin `.Provider`:

**React 18 (y antes):**

```tsx
<WalletContext.Provider value={{ state, actions }}>
  {children}
</WalletContext.Provider>
```

**React 19+ (forma preferida):**

```tsx
<WalletContext value={{ state, actions }}>
  {children}
</WalletContext>
```

Ambas formas funcionan en React 19, pero la forma directa es la preferida. En Next.js 16, los Context Providers siempre van en Client Components (`'use client'`).

---

### Resumen de cambios React 19 en composicion

| API | React 18 | React 19+ |
|-----|----------|-----------|
| Ref forwarding | `forwardRef(...)` | `{ ref, ...props }` como prop |
| Leer contexto | `useContext(Ctx)` | `use(Ctx)` |
| Lectura condicional | ❌ no permitido | ✅ `use()` dentro de `if`/loops |
| Proveedor de contexto | `<Ctx.Provider value>` | `<Ctx value>` |
