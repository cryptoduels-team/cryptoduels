# Secciones

Este archivo define todas las secciones, su orden, niveles de impacto y
descripciones. El ID de seccion (entre parentesis) es el prefijo de nombre
de archivo usado para agrupar reglas.

---

## 1. Arquitectura de componentes (architecture)

**Impacto:** ALTO
**Descripcion:** Patrones fundamentales para estructurar componentes evitando
la proliferacion de props y habilitando composicion flexible.

## 2. Gestion de estado (state)

**Impacto:** MEDIO
**Descripcion:** Patrones para elevar estado y gestionar contexto compartido
entre componentes compuestos.

## 3. Patrones de implementacion (patterns)

**Impacto:** MEDIO
**Descripcion:** Tecnicas especificas para implementar compound components y
context providers.

## 4. APIs de React 19 (react19)

**Impacto:** ALTO
**Descripcion:** React 19+. No usar `forwardRef`; ref como prop regular. Context:
`useContext()` para lectura incondicional y `use()` solo para lectura condicional.
Componer mutaciones con Actions (`<form action>`, `useActionState`, `useOptimistic`);
Server Functions como props sin endpoints manuales.

## 5. React Compiler (compiler)

**Impacto:** ALTO
**Descripcion:** Con React Compiler activo (babel-plugin-react-compiler 1.0),
NO usar `useMemo`/`useCallback`/`React.memo` manualmente. El compiler
memoriza automaticamente en build time.

## 6. Server/Client composition (nextjs)

**Impacto:** ALTO
**Descripcion:** Server Components por defecto en Next.js 16.4.x App Router.
`'use client'` solo para interactividad. Composicion optima via children
pattern para pasar Server Components dentro de Client Components. React 19.3
permite renderizar `<Context value>` desde un Server Component sin wrapper Provider.
