#!/usr/bin/env -S node --import tsx
/**
 * CLI para storage-layout gate.
 *
 * Uso:
 *   pnpm --filter contracts storage:check    # exit 1 si UNSAFE diff o si SAFE diffs sin baseline update
 *   pnpm --filter contracts storage:update   # regenera baseline (interactivo, requiere TTY)
 *
 * Filosofía:
 *   - Toda la lógica de comparación vive en lib.ts (puro, testeado)
 *   - Esta CLI solo hace I/O: leer build-info, leer/escribir baseline,
 *     dispatch a lib.ts, format output
 *   - `--update` requiere confirmación explícita ("¿Es INTENCIONAL? y/N")
 *     en TTY interactivo. En non-TTY (CI, pipe), aborta para evitar deadlock
 *   - `--check` con SAFE diffs sin actualizar baseline trata como UNSAFE
 *     (acumulación silenciosa de drift es peligrosa — fuerza al dev a commitear
 *     baseline tras un cambio antes de mergear)
 */
export {};
//# sourceMappingURL=cli.d.ts.map