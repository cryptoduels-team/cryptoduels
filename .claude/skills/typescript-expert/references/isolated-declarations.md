# isolatedDeclarations — Parallel Declaration Emit

Introducido en **TypeScript 5.5**. Requiere anotar explícitamente todos los exports públicos
para que herramientas puedan generar `.d.ts` **sin ejecutar el type-checker completo**.
Resultado: declaraciones paralelas por archivo + `--noCheck` build ultra-rápido.

## Por qué importa en monorepos

Sin `isolatedDeclarations`, generar `.d.ts` de `packages/shared` requiere esperar
a que `tsc` resuelva todos los tipos → apps/web y apps/worker bloqueados en serie.

Con `isolatedDeclarations` + `transpileDeclaration` API → parallelización real:
- Cada archivo genera su `.d.ts` de forma independiente
- `tsgo --noCheck` (TS 7.0) usa goroutines cross-file, sin bottleneck topológico
- `--noCheck` + `isolatedDeclarations` → emit sin type-checking pass (TS 5.6+)

## Setup para `packages/shared` (CryptoDuels)

```json
// packages/shared/tsconfig.json
{
  "compilerOptions": {
    "composite": true,
    "declaration": true,
    "declarationMap": true,
    "isolatedDeclarations": true,
    "noEmitOnError": true,
    "verbatimModuleSyntax": true
  }
}
```

## Reglas obligatorias

Cada export público **debe** tener tipo explícito. TS reporta error TS9007 si no:

```typescript
// ✅ Correcto — tipo de retorno explícito
export function parseDuelId(raw: string): DuelId {
  return DuelIdSchema.parse(raw)
}

// ✅ Correcto — variable con tipo explícito
export const VAULT_ADDRESS: Address = '0x...' as Address

// ❌ Error TS9007 — retorno inferido de lógica interna
export function createDuel(params: CreateDuelParams) {
  return { id: generateId(), ...params }
}
```

**Permitido** inferir desde:
- Expresiones literales: `export const MAX_AMOUNT = 1000n` ✅
- Constructores estándar: `export const map = new Map<string, DuelId>()` ✅

**Requiere anotación explícita**:
- Cualquier función con lógica condicional en el retorno
- Funciones que llaman a otras funciones internas (el tipo depende de implementación)
- Objetos con propiedades computadas no triviales

## Restricciones actuales

- Computed property names en clases/objetos con `isolatedDeclarations` → no soportado aún
- No funciona con `declare const enum` (valor requiere type-checker)
- Path aliases (`@/*`) no resolubles sin type-checker → evitar en exports públicos de `packages/shared`

## Flujo CI recomendado (2026)

```bash
# Paso 1: Declaraciones paralelas (rápido, sin type-check)
pnpm turbo typecheck --filter=@cryptoduels/shared -- --noCheck

# Paso 2: Type-check completo en paralelo (TS 7.0 goroutines)
npx tsgo -b --noEmit

# Paso 3: Verificar parity si usas tsgo en beta
npx tsc --noEmit  # confirmar 0 errores con Strada también
```

## Relación con TS 7.0

`isolatedDeclarations` es la clave para el paralelismo máximo de TS 7.0:
> "Building project references is fundamentally bottlenecked by the dependency graph —
>  with the exception of type-checking on codebases that leverage `--isolatedDeclarations`
>  and separate syntactic declaration file emit." — TS 7.0 Beta announcement

## Referencias

- [TS 5.5 — isolatedDeclarations](https://devblogs.microsoft.com/typescript/announcing-typescript-5-5/)
- [TSConfig: isolatedDeclarations](https://www.typescriptlang.org/tsconfig/isolatedDeclarations.html)
- [TS 7.0 Beta — parallel builds](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0-beta/)
