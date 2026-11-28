# R4.2 — Knowledge Factory (circuito completo)

El circuito de R4. El ledger de R4.1 (las 4 preguntas, las 5 salidas, "Verificado" estricto)
vive en `references/permanencia.md` — no se repite aquí.

## Cuándo corre

Una sola vez: tras la salida limpia del loop adaptativo (CLEARED o STABLE) y tras
judgment-day `APPROVED`. Qué la bloquea: el review escaló (BLOQUEO en R0, tope duro de 5
rondas), judgment-day quedó en `NEEDS-FIXES`, o no hubo findings corregidos ni flags
`knowledge-gap` → se marca `R4: N/A`. No cuenta contra el tope de 5 rondas.

## Emisión de flags

Los 6 agentes del toolkit son read-only. Cuando detectan conocimiento compartido roto o
faltante (una skill que contradice el código, un doc/ADR desactualizado, una regla muerta o
demasiado estrecha, un procedimiento ausente que habría atrapado el finding), añaden a su
output:

```
knowledge-gap: <qué está roto o falta> — <fuente que lo prueba>
```

No lo corrigen: el orquestador los acumula en el dashboard de cada ronda y los entrega en
R4.2. Un flag sin fuente citada se descarta al acumular.

## Curador único

`knowledge-curator` (`.pi/agents/knowledge-curator.md`) es el único escritor de conocimiento
compartido. Write scope: `.pi/skills/**`, `docs/adr/**`, `docs/escaped-defects.md` y
(`biome.json`, `scripts/check-*.mjs`, `scripts/hooks/*`) cuando la salida mecánica del ledger
sea de ese tipo. Nunca `apps/**`, `contracts/**`, `packages/**`.

## Jueces ciegos

El diff del curador pasa por `jd-judge-a` + `jd-judge-b` con el protocolo de `judgment-day`
(ciegos al review y a sus motivaciones). Tres desenlaces:

1. Ambos `CLEARED` → commit.
2. Algún `NEEDS-FIXES` → confirmar contra fuente y devolver al curador, **máx 2
   re-judgments**. Si persiste → `open — curador no convergió` en el dashboard para el
   siguiente review.
3. Curador no instanciable tras 1 reintento → `curator unavailable` y se para; los flags
   quedan pendientes. El orquestador nunca hace de curador.

## Commit y Engram

Un commit único `docs(knowledge): curator sync — R4`. Engram:
`review/{branch}/{sha7}/R4/ledger` (ledger) y `review/{branch}/{sha7}/R4/curator`
(flags recibidos, cambios aplicados, veredictos).

## Fronteras

- **`permanencia.md`**: R4.1 consolida su mecánica (no la reinventa).
- **`judgment-day`**: se recicla el blind dual review como gate del curador; no se define
  otro protocolo de jueces.
- **Memoria privada de sesión** (`mem_save`): queda fuera — R4.2 es para conocimiento
  compartido en archivos.
