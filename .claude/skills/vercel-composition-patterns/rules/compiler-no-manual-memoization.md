---
title: No manual memoization with React Compiler
impact: HIGH
impactDescription: eliminates manual optimization burden, prevents double-memoization
tags: react-compiler, useMemo, useCallback, React.memo, performance
---

## No manual memoization con React Compiler

CryptoDuels tiene React Compiler activo (`babel-plugin-react-compiler 1.0`).
El compiler analiza el codigo en build time e inserta memoizacion automatica
donde es necesario. Esto elimina la necesidad de `useMemo`, `useCallback`,
y `React.memo` manuales.

**Incorrecto: memoizacion manual (innecesaria con compiler)**

```tsx
// Anti-patron en CryptoDuels — el compiler ya optimiza esto
function DuelCard({ duel }: { duel: Duel }) {
  const formattedPrize = useMemo(
    () => formatUnits(duel.prizePool, 6),
    [duel.prizePool]
  )

  const handleJoin = useCallback(() => {
    joinDuel(duel.id)
  }, [duel.id])

  return (
    <Card>
      <span>{formattedPrize} USDC</span>
      <Button onClick={handleJoin}>Unirse</Button>
    </Card>
  )
}

const MemoizedDuelCard = React.memo(DuelCard)
```

**Correcto: codigo limpio, el compiler memoriza automaticamente**

```tsx
// El React Compiler inserta cache boundaries por reactive scope
function DuelCard({ duel }: { duel: Duel }) {
  const formattedPrize = formatUnits(duel.prizePool, 6)

  return (
    <Card>
      <span>{formattedPrize} USDC</span>
      <Button onClick={() => joinDuel(duel.id)}>Unirse</Button>
    </Card>
  )
}
```

**Escape hatch temporal (si un componente se comporta mal tras compilacion):**

```tsx
function ProblematicComponent() {
  "use no memo"
  // El compiler NO optimizara este componente
  // Usar solo temporalmente mientras investigas el problema
}
```

### Reglas clave

1. **NO usar `useMemo`/`useCallback`/`React.memo`** — el compiler lo hace mejor
2. **El compiler respeta hooks existentes** — si ya existen, no rompen nada,
   pero generan double-memoization (overhead marginal)
3. **Migracion gradual**: dejar hooks existentes, remover en cleanup pass dedicado
4. **`"use no memo"`**: escape hatch temporal, NO solucion permanente
5. **Seguir Rules of React**: no mutar estado, no efectos en render — el compiler
   depende de que el codigo sea puro
6. **Compiler-powered lint rules**: con React Compiler 1.0, `eslint-plugin-react-hooks`
   recommended preset incluye reglas que detectan render loops, trabajo costoso
   en effects, y acceso inseguro a refs durante render

### Contexto Next.js 16.2

Next.js 16.2 incluye optimizacion SWC que solo aplica el compiler a archivos
con JSX o React Hooks, manteniendo builds rapidos. La configuracion en
`next.config.ts`:

```ts
const nextConfig = {
  reactCompiler: true,
}
```

### Referencias

- [React Compiler v1.0 announcement](https://react.dev/blog/2025/10/07/react-compiler-1)
- [React Compiler introduction](https://react.dev/learn/react-compiler/introduction)
- [Next.js reactCompiler config](https://nextjs.org/docs/app/api-reference/config/next-config-js/reactCompiler)
