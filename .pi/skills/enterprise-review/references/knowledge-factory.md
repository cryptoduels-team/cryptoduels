# R4.2 — Knowledge Factory (circuito completo)

El circuito de R4-K. El ledger de R4.1 (las 4 preguntas, las 5 salidas, "Verificado"
estricto) vive en `references/permanencia.md` — no se repite aquí.

## Cuándo corre

Una sola vez: tras la salida limpia del loop adaptativo (CLEARED o STABLE) y con la
precondición adversarial cumplida: judgment-day `APPROVED` **o** judgment-day no aplicable
a este diff (MODERATE sin `--adversarial`, sin paths críticos). Qué la bloquea: el review
escaló (BLOQUEO en R0, tope duro de 5 rondas), el diff era adversarial y judgment-day
quedó en `ESCALATED`, o no hubo findings corregidos ni flags `knowledge-gap` → se marca
`R4-K: N/A`. No cuenta contra el tope de 5 rondas.

Excepción ejecutable explícita: R4.2 **sí auto-lanza** `jd-judge-a`/`jd-judge-b` sobre el
diff del curador aunque el resto del pipeline no auto-ejecute judgment-day — el curador es
el único que escribe conocimiento compartido a partir de estos flags y ese diff necesita un
gate que no dependa del orquestador.

## Emisión de flags

Los 6 agentes del toolkit son read-only. No emiten flags por contrato propio: **reciben la
cláusula en su prompt** (ver `SKILL.md` §Subagentes del toolkit → cláusula knowledge-gap).
Cuando detectan conocimiento compartido roto o faltante (una skill que contradice el
código, un doc/ADR desactualizado, una regla muerta o demasiado estrecha, un
procedimiento ausente que habría atrapado el finding), añaden a su output:

```
knowledge-gap: <qué está roto o falta> — <fuente path:line>
```

No lo corrigen: el orquestador los acumula en el dashboard de cada ronda y los entrega en
R4.2. Un flag sin fuente citada (y leíble en el repo) se descarta al acumular.

## Curador único

`knowledge-curator` (`.pi/agents/knowledge-curator.md`) es el único escritor de los flags
`knowledge-gap` del review — no del conocimiento compartido en general: el Paso 3.4 de la
skill edita la anti-patrón de un escape repetido y `skill-updater` refresca skills desde
sus fuentes, y ambas son legítimas.

Write scope: skills del proyecto (`.pi/skills/`) salvo `enterprise-review/`, `docs/adr/**`,
`docs/escaped-defects.md`. Nunca `.pi/agents/**`, `biome.json`, `scripts/check-*.mjs`,
`scripts/hooks/*` ni `apps/**`, `contracts/**`, `packages/**`.

**La salida mecánica del ledger no la escribe el curador.** La regla de Biome, el
`scripts/check-*.mjs` o el hook los materializa el orquestador o el director, que tienen
`bash`: el curador propone el texto exacto y lo registra bajo «Dónde queda» señalando
quién escribe, y quien ejecuta pega la salida real — el "Verificado" no lo firma el
curador.

## Jueces ciegos

El diff del curador pasa por `jd-judge-a` + `jd-judge-b` con el protocolo de `judgment-day`
(ciegos al review y a sus motivaciones). Los jueces emiten `VERDICT: CLEARED | FINDINGS` en
cada pase; el gate terminal es `JUDGMENT: APPROVED | ESCALATED`. Cuatro desenlaces:

1. Ambos jueces sin findings (`CLEARED`) → `APPROVED` → commit.
2. Algún judge con `FINDINGS` → confirmar cada finding contra fuente primaria y devolver
   al curador una ronda de corrección acotada, **máx 2 re-judgments**.
3. Si persiste tras las dos rondas → `ESCALATED` y el flag queda
   `open — curador no convergió` en el dashboard para el siguiente review.
4. Curador no instanciable tras 1 reintento → `curator unavailable` y se para; los flags
   quedan pendientes. El orquestador nunca hace de curador.

## Commit y Engram

Un commit único `docs(knowledge): curator sync — R4-K`. Engram:
`review/{branch}/{sha7}/R4-K/ledger` (ledger) y `review/{branch}/{sha7}/R4-K/curator`
(flags recibidos, cambios aplicados, veredictos).

## Fronteras

- **`permanencia.md`**: R4.1 consolida su mecánica (no la reinventa).
- **`judgment-day`**: se recicla el blind dual review como gate del curador; no se define
  otro protocolo de jueces.
- **Memoria privada de sesión** (`mem_save`): queda fuera — R4.2 es para conocimiento
  compartido en archivos.
