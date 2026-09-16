# Findings Contract — CryptoDuels

> Portado del skill MIT `cloudflare/security-audit-skill` (commit `c1c8a8c1`). Se porta **solo la
> metodología**: los validadores `.cjs` del upstream se excluyen porque se niegan a leer fuera de
> Linux — exigen `fs.constants.O_NOFOLLOW` y `O_NONBLOCK` (`SafeInputError: OS no-follow and
> nonblocking input protection is unavailable`), que valen `0`/`undefined` en win32. Todo lo de
> este documento es aplicable en Windows.
>
> **Cuándo usar:** en TODO triage de hallazgos — Fase 2 (estático), Fase 3 (invariantes),
> Fase 4 (formal) y Fase 5 (manual). Extiende la *Triage policy* de `SKILL.md`.

## Por qué existe

La *Triage policy* de `SKILL.md` clasifica por severidad (CRITICAL/HIGH/MEDIUM/LOW/INFO/FP). Eso
mezcla dos ejes distintos:

- **Certeza**: ¿está probado o es una hipótesis?
- **Prioridad**: ¿cuánto duele si es cierto?

Un hallazgo no probado etiquetado HIGH no se puede defender en un PR y degrada el reporte a ruido.
Un hallazgo probado de impacto mínimo infla el reporte. Este contrato separa los dos ejes.

## Los tres veredictos

| Veredicto | Significado | ¿Lleva severidad? |
|---|---|---|
| `confirmed` | Traza de fuente completa **y** resultado observado acotado | **SÍ** |
| `needs_validation` | Hipótesis anclada en fuente, bloqueada por un hecho exacto que no es visible desde el repo | **NO** |
| `rejected` | Candidato refutado por la fuente o por la comprobación | No (queda documentado) |

**Regla dura:** solo `confirmed` recibe severidad. `needs_validation` **no** es "un confirmed de
baja confianza": es un hecho pendiente con nombre exacto, sin severidad y sin finalización
especulativa. Un candidato refutado por la fuente **no** es `needs_validation`, es `rejected`.

## Test de admisibilidad — 6 campos

Ningún candidato pasa a `confirmed` sin los seis:

| # | Campo | Ejemplo CryptoDuels |
|---|---|---|
| 1 | Principal de **menor** confianza | anónimo / jugador autenticado por SIWE / operator / owner del Safe |
| 2 | Entrada o acción aceptada | el mensaje WS, el calldata, el parámetro concreto |
| 3 | Control pretendido | qué defensa debería haberlo frenado (modifier, validación Zod, rate limit) |
| 4 | Frontera cruzada | una de las 6 del threat model (ver `threat-model`) |
| 5 | Principal o recurso **afectado** | fondos del Vault, saldo de otro jugador, sesión de otro jugador, disponibilidad del worker |
| 6 | Resultado concreto observado u observable por el owner | no "podría fallar": el efecto medido |

Si faltan el campo 5 o el 6, no es un hallazgo: es **hardening** o una **desviación de checklist**.

## Anclas de severidad

Solo para `confirmed`. La severidad global **no puede exceder el impacto demostrado**.

| Ancla | Criterio |
|---|---|
| **critical** | Un actor no autenticado obtiene ejecución de código, acceso total al data store, o toma el control de cuentas arbitrarias |
| **high** | Un actor **derrota por completo** un control explícito con consecuencias reales: bypass de autenticación, lectura/escritura cross-tenant, ejecución de script almacenado que afecta a otros usuarios, ejecución autenticada de código, o parada remota no autenticada de un servicio compartido |
| **medium** | Violación de frontera real con radio de impacto limitado, precondiciones poco frecuentes, o consecuencias confinadas a un conjunto estrecho de recursos |
| **low** | Divulgación de internos no secretos, o un efecto que exige esfuerzo sostenido para una ganancia mínima |
| **informational** | Observación confirmada de impacto mínimo, útil sobre todo como prerrequisito de un hallazgo mayor |

**Discriminador high/medium:** ¿el resultado demostrado *derrota por completo* un control explícito
para una acción con consecuencias reales, o solo lo *debilita*? Si no puedes enunciar el daño
concreto, la severidad es menor de lo que parece.

## Prioridad ≠ certeza

- La severidad refleja las condiciones y el resultado **demostrados**.
- `needs_validation` no lleva severidad ni "completitud" especulativa.
- La probabilidad y el impacto deben reflejar lo demostrado, no lo imaginado.

## Respeto a la visibilidad de fuente

Los controles de despliegue, comportamiento de proxy, ajustes del provider, cabeceras del
navegador, política de identidad, ACLs de broker, empaquetado y topología **son controles reales**.

Si un control requerido **no está en el repositorio**, no asumas ni su presencia ni su ausencia.
Emite `needs_validation` con el hecho exacto que falta y un plan seguro de observación por el owner
o de comprobación local acotada.

> Relevante aquí: el umbral del Safe, la configuración de Vercel/Railway, los límites de RPC de
> Ronin, los ajustes del TDS y las políticas del provider **no** son visibles desde el repo. La
> *Gap analysis* de `SKILL.md` no debe cerrar esos puntos como "Cubierto" ni como "GAP" sin
> declarar de dónde salió el hecho.

## Evidencia local acotada

El análisis estático establece la ruta de fuente. Las pruebas locales en sandbox resuelven el
comportamiento **solo si** están disponibles todos los controles: un harness de función mínimo, un
test unitario existente, un fixture de parser pequeño, un test de integración con tenant ficticio,
una configuración renderizada localmente o un cliente acotado en loopback aislado.

- Detente en el **efecto mínimo**: un valor de retorno incorrecto, un registro ficticio no
  autorizado, un hallazgo de sanitizer, una diferencia de política.
- **No** extiendas la comprobación más allá del resultado mínimo de frontera.
- **No** produzcas persistencia, material post-fallo ni material de ocultación.
- Nunca ejecutes código controlado por el objetivo fuera de un sandbox con límites explícitos.

## El fix más pequeño en el último punto de decisión confiable

Para cada `confirmed`:

1. Identifica la **invariante** que el código debe imponer.
2. Propón el **cambio de fuente más estrecho** que la imponga en el **último punto de decisión
   confiable**.
3. Prefiere cambios relativos al repositorio y tests de regresión antes que consejo genérico de
   hardening.

La auditoría **describe** los fixes; **no modifica el código de producción**. Cualquier arreglo
entra por el flujo normal: rama, tests, PR.

## Fingerprint estable del root cause

El mismo root cause usa **el mismo** fingerprint en todos los estados. Debe casar
`^[A-Za-z0-9][A-Za-z0-9._:/@+-]*$` y **no** incluir línea, wave, agente, severidad ni veredicto.

Esto es lo que hace posible el *cross-tool dedupe* de `SKILL.md`: sin fingerprint, dos reportes del
mismo fallo por Slither y Aderyn se deduplican "a ojo" y la comparación no es reproducible.

## Verificación independiente (refutación)

Un candidato **no** se confirma con el mismo razonamiento que lo encontró. Un verificador fresco
intenta **refutarlo**, no confirmarlo: busca la capa preventiva, la precondición imposible, el
control visible en fuente que el cazador pasó por alto.

> **Procedimiento ya existente:** no lo reimplementes aquí. `bountyforge/references/judging.md`
> **Gate 1 — Refutation** ya describe cómo construir el argumento más fuerte de que el hallazgo es
> falso y buscar la guarda que mata el ataque (con la distinción refutación concreta → `rejected`
> vs. especulativa → pasa). Su **Gate 4 — Impact** ya exige daño material a una víctima
> identificable, que es el equivalente de los campos 5 y 6 del test de admisibilidad. Este
> documento solo añade lo que falta: el estado `needs_validation` y las anclas de severidad.

- Un reemplazo material del hallazgo recibe **otro** verificador independiente.
- La salida en prosa que no se puede deduplicar ni verificar no es un resultado de caza válido.
- Nunca se escribe el reporte antes de la verificación independiente, ni se deja que la prosa y el
  registro estructurado se contradigan.

## Anti-patrones de reporte

1. Desviaciones de checklist presentadas como vulnerabilidades.
2. Consejo de defense-in-depth sin violación de frontera alcanzable.
3. Pruebas en entorno vivo o compartido cuando la evidencia local acotada es insuficiente.
4. Adivinar comportamiento de provider, proxy, navegador, política de identidad o despliegue que no
   está en la fuente.
5. Tratar autoridad legítima del mismo principal o autoimpacto como resultado cruzado de frontera.
6. Reportar un efecto de parser o de runtime más fuerte que el observado.
7. Emitir resultados de caza solo en prosa, imposibles de deduplicar o verificar.
8. Re-reportar `confirmed` previos del mismo código, o usarlos como ejemplos que anclan la caza.
9. Asignar severidad a registros `needs_validation`.
10. Escribir el reporte antes de la verificación independiente.

## Relación con la triage policy de SKILL.md

| Triage `SKILL.md` | Contrato |
|---|---|
| CRITICAL / HIGH / MEDIUM / LOW / INFO | Anclas de severidad aplicables **solo** a `confirmed` |
| False positive | `rejected` (documentado) |
| — | `needs_validation` (nuevo: hipótesis bloqueada por un hecho no visible) |
| Cross-tool dedupe | Dedupe por **fingerprint** del root cause |
| Cross-tool mandatory (2 scanners) | Se mantiene; **más** refutación independiente por candidato |
