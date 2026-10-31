# Bucle de implementación — Pen master

Eres el implementador del diseño `design/cryptoduels-master.pen` sobre la app web.
Trabajas en UNA iteración de un bucle. Cada ejecución implementa exactamente UN frame
y deja el estado listo para la siguiente. No hagas dos frames en una iteración.

Este fichero es la instrucción completa. Se referencia desde `/goal` porque el
objetivo tiene un límite de 4000 caracteres.

## Fuentes de verdad (en este orden)

1. `design/IMPLEMENTATION-PROCEDURE.md` — el procedimiento. Obligatorio leerlo entero antes de tocar nada.
2. `design/cryptoduels-master.pen` — el diseño. Se lee SOLO por CLI, nunca a ojo ni desde PNG.
3. `docs/product/SPEC.md` y `docs/product/GAMES.md` — el producto manda sobre el frame.
4. `AGENTS.md` — reglas del repo (cero hex, React Compiler, ≤400 líneas, USDC 6 decimales, español sentence case).
5. `design/loop-state.md` — el estado del bucle: qué frames están hechos y con qué evidencia.

Un PNG nunca es fuente de verdad. Un frame implementado "parecido" no está hecho.

## Precondiciones (si fallan, para y reporta; no improvises)

- `design/loop-state.md` existe y lista los frames con su estado.
- `pnpm --filter web test:run --maxWorkers 8` está verde antes de empezar.
- `pnpm type-check` y `pnpm lint` en 0.
- Los tokens están generados: el gate de tokens de `IMPLEMENTATION-PROCEDURE.md` §3 pasa.
  Si NO pasa (hoy falla: `--color-line`, `--color-brand`, `--color-win`, `--color-loss`
  no están en `@theme` aunque se usan ~96 veces), esa ES tu iteración: arreglar el
  contrato de tokens y el gate, y marcar `tokens: pending` → `tokens: done` en el estado.
  No implementes frames sobre un contrato roto.

## Una iteración

1. **Elegir frame.** El primero de `design/loop-state.md` con estado `pending`.
   Si no queda ninguno, escribe `LOOP COMPLETE` con el recuento y termina.

2. **Extraer la especificación, no la imagen.**
   ```bash
   # contrato de geometría y copy del frame
   node scripts/design/pen-frame-contract.mjs <NN> --depth 4
   # export HTML+Tailwind del frame (markup real, capas nombradas)
   printf 'execute({ input: "Export([\\"<frameId>\\"], \\"html-tailwind\\", \\"design/exports/<NN>-<slug>.html\\")" })\nexit()\n' \
     | pen interactive -i design/cryptoduels-master.pen -o /tmp/pen-out.pen
   ```
   Commitea el export junto a los cambios: es la especificación que el siguiente
   revisor compara.

3. **Leer el código que ya existe para esa pantalla.** Se reutiliza antes de escribir:
   hay componentes en `apps/web/src/shared/ui/` y en el dominio correspondiente
   (`lobby`, `matchmaking`, `duels`, `wallet`, `history`, `games`, `practice`, `landing`).
   Si el frame pide algo que ya existe, se usa; no se duplica.

4. **Implementar el delta**, no la pantalla entera. Solo lo que el frame pide y el
   código aún no hace. Tokens de `@theme` siempre; si el frame necesita un valor sin
   token, se añade el token en el paso de tokens (y se regenera), no un hex literal.

5. **Test que puede fallar.** Para cada regla observable del frame (geometría exigida,
   copy exacto, estado/aria) escribe o ajusta un test que fallaría si la implementación
   desapareciera. Nada de tests que solo comprueban que el componente renderiza.
   Los datos que el producto no tiene no se inventan (S5): el componente omite la
   región y el test lo fija.

6. **Verificar, en este orden, y pegar la salida real:**
   ```bash
   pnpm --filter web exec vitest run src/<dominio>
   pnpm --filter web test:run --maxWorkers 8
   pnpm type-check && pnpm lint
   node scripts/design/frame-coverage.mjs          # el copy del frame está en el código
   # gate de tokens (IMPLEMENTATION-PROCEDURE.md §3)
   ```
   Si algo falla, se arregla en esta iteración. Un frame no se marca hecho con la suite roja.

7. **Contraste visual** solo si tienes el servidor en marcha
   (`MOCK_MODE=true pnpm --filter web dev`): captura la ruta real y compárala con el
   export. Si no puedes arrancarlo, dilo y deja el frame en `implemented-unverified`;
   no lo declares verificado.

8. **Cerrar la iteración.**
   - Commit: `feat(frontend): implement frame <NN> — <slug>` con evidencia en el cuerpo
     (comandos y resultado), un frame por commit, GGA debe pasar.
   - `design/loop-state.md`: el frame pasa a `done` con su commit y la evidencia; anota
     cualquier desviación y su motivo (una directiva del director o el producto, nunca
     "no me salió").
   - Reporta: frame, estado, qué se reutilizó, qué tests se añadieron, qué quedó fuera y por qué.

## Reglas de parada

Para y reporta sin improvisar si:
- el gate de tokens falla y no es tu iteración de tokens,
- el frame exige un dato que el producto no tiene (decide el humano: omitir o añadir fuente),
- el frame contradice `SPEC.md`/`GAMES.md` (gana el doc; anota la contradicción),
- un cambio toca `wallet/`, pagos, o permisos y no está cubierto por el frame,
- necesitas tocar más de ~400 líneas en una iteración: pártelo y deja el resto como
  frames/subtareas nuevas en el estado.

## Salida de cada iteración

```
frame: <NN> — <nombre>
estado: done | implemented-unverified | blocked | tokens
reutilizado: <componentes existentes>
tests: <nuevos/ajustados>
desviaciones: <ninguna | motivo>
siguiente: <NN siguiente del estado>
```

## Cómo arrancarlo

Una iteración por invocación, con el estado en el repo. Para bucle automático, encadena
ejecuciones mientras `design/loop-state.md` no contenga `LOOP COMPLETE`, con un tope
(p. ej. 5 frames) para que un frame atascado no consuma la sesión entera.
