# Patrones de composicion React

Repositorio estructurado de patrones de composicion React que escalan.
Estos patrones ayudan a evitar la proliferacion de boolean props usando
compound components, elevando estado, y componiendo internals.
Adaptado para CryptoDuels (React 19.3, Next.js 16.4, React Compiler).

## Estructura

- `rules/` - Archivos de reglas individuales (una por archivo)
  - `_sections.md` - Metadata de secciones (titulos, impactos, descripciones)
  - `_template.md` - Plantilla para crear nuevas reglas
  - `area-description.md` - Archivos de reglas individuales
- **`AGENTS.md`** - Documento compilado (generado)

## Reglas

### Arquitectura de componentes (CRITICO)

- `architecture-avoid-boolean-props.md` - No agregar boolean props para personalizar
- `architecture-compound-components.md` - Estructurar como compound components con
  contexto compartido

### Gestion de estado (ALTO)

- `state-lift-state.md` - Elevar estado a componentes provider
- `state-context-interface.md` - Definir interfaces claras de contexto
  (state/actions/meta)
- `state-decouple-implementation.md` - Desacoplar gestion de estado del UI

### Patrones de implementacion (MEDIO)

- `patterns-children-over-render-props.md` - Preferir children sobre renderX props
- `patterns-explicit-variants.md` - Crear variantes explicitas de componentes

### APIs de React 19 (ALTO)

- `react19-no-forwardref.md` - Sin forwardRef; useContext() incondicional, use() condicional
- `react19-browser.md` - `use(browser())` para optar un componente fuera del SSR
- `react19-actions-composition.md` - Actions, useActionState, useOptimistic

### React Compiler (ALTO) - NUEVO

- `compiler-no-manual-memoization.md` - NO useMemo/useCallback/React.memo manual

### Server/Client composition (ALTO) - NUEVO

- `nextjs-server-client-boundary.md` - Server Components por defecto, boundaries
- `nextjs-context-in-server-components.md` - `<Context value>` desde RSC sin Provider wrapper

## Principios core

1. **Composicion sobre configuracion** - En vez de agregar props, dejar que
   consumidores compongan
2. **Elevar estado** - Estado en providers, no atrapado en componentes
3. **Componer internals** - Subcomponentes acceden contexto, no props
4. **Variantes explicitas** - Crear ThreadComposer, EditComposer, no Composer
   con isThread
5. **Sin memoizacion manual** - React Compiler optimiza automaticamente
6. **Server-first** - Server Components por defecto en Next.js 16.4

## Niveles de impacto

- `CRITICO` - Patrones fundamentales, previene codigo inmantenible
- `ALTO` - Mejoras significativas de mantenibilidad
- `MEDIO` - Buenas practicas para codigo mas limpio
