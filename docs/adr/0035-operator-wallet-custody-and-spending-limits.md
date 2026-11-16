# The operator wallet is a sealed secret with a rehearsed rotation and a spending cap

Five operator-wallet decisions taken together, because they only make sense as a set: where the key
lives, how it is replaced, when the operator is considered low, how much it can spend in a day, and
when a rotation may happen.

> **Estado: propuesta.** Este ADR queda firmado cuando el director mergea su PR. Hasta entonces es
> la recomendación del agente, no una decisión del proyecto.

## Contexto

El worker firma con una clave caliente: cumplimientos del VRF y break-glass (`emergencyCancel`).
Medido el 2026-11-16 (`docs/runbooks/vrf-fee-calibration.md`): un cumplimiento cuesta
**0,002226 RON** de mediana sobre Saigon, y el coordinador topa el pago al keeper en la cuota del
jugador, devolviendo el sobrante. Es decir: el operator gasta su propio RON en gas y no puede
recuperar más que lo presupuestado por petición.

Hechos que condicionan la decisión:

- `railway-sealed-variables.md` ya exige sellar `OPERATOR_PRIVATE_KEY`. La política existe; lo que
  falta es la rotación y el control de gasto.
- `VRFCoordinator.setOracleKey(pk)` **sustituye** una única clave (`keyHash` único,
  `contracts/contracts/VRFCoordinator.sol:59-64`). No hay convivencia de dos claves, así que **toda
  rotación abre una ventana** en la que las peticiones en vuelo dejan de verificar.
- La escalera de ADR-0033 (VRF → fallback blockhash → expiración) hace que esa ventana **no
  atrape al jugador**: el duelo resuelve igual.
- Hay un solo director. Cualquier control que exija una segunda persona no se ejercerá.

## Decisión

**D1 — La clave vive sellada en Railway; la copia de recuperación vive fuera del repositorio.**
Railway es la fuente en runtime (sealed variable, write-only). La copia para recuperación es del
director, en un gestor de contraseñas con segundo factor, nunca en el repositorio ni en
`docs/`. *Alternativa descartada*: custodia en multisig — rompe la automatización, porque el
keeper firma sin humano en el bucle.

**D2 — La rotación es la Opción A: ventana baja apoyada en la escalera.** No se añade un
`setOracleKeys` con solape. Los duelos en vuelo durante la ventana se resuelven por el fallback de
blockhash. *Alternativa descartada*: upgrade del coordinador con convivencia de claves — cambia
código auditado para eliminar una ventana que la escalera ya hace inofensiva.

**D3 — El saldo se juzga en duelos servibles, con un piso absoluto.** Aviso por debajo de **2 000
duelos servibles** y crítico por debajo de **500**, calculados como `saldo / 0,002226`. Además, un
piso absoluto independiente para break-glass, porque `emergencyCancel` no puede depender de un
umbral de tráfico. *Alternativa descartada*: umbral fijo en RON — caduca en silencio cuando se mueve
el gas.

**D4 — Tope de gasto diario en el worker, no una segunda firma.** El operator tiene un máximo de
transacciones y de RON por ventana de 24 h; al alcanzarlo, el keeper deja de enviar y emite la
alerta en vez de detenerse en silencio. *Alternativa descartada*: multisig con aprobación por
transacción — incompatible con automatizar cumplimientos. **Límite asumido**: un tope en código lo
puede subir quien pueda desplegar código; no protege de un director equivocado ni de una clave
robada con acceso al despliegue. Protege de la clase que sí ocurre: un bucle que vacía el saldo.

**D5 — La rotación se ensaya en Saigon y se ejecuta en ventana anunciada.** Ensayo previo
obligatorio con el coordinador de testnet; en producción, ventana de baja actividad con el keeper
drenado y el canal de alertas vigilado. La clave vieja se destruye **solo después** de verificar un
cumplimiento real con la nueva.

## Consecuencias

- **Positiva**: el sistema deja de depender de que el director recuerde mirar un saldo; el gasto
  tiene un techo conocido; la rotación deja de ser un procedimiento imaginario y pasa a ser uno
  probado. Y nada de esto añade un servicio que operar.
- **Negativa**: D1 concentra el riesgo en una sola persona y un solo proveedor (Railway). D4 no
  protege del atacante con acceso al despliegue, y así queda escrito en lugar de implícito. D2
  acepta que algunos duelos en la ventana se resuelvan por fallback y no por azar puro.
- **Riesgo residual**: si el director desaparece, nada de esto mantiene el proyecto operativo; eso
  depende del multisig del owner (B1–B4 de `PRE-MAINNET-CHECKLIST.md`), que este ADR no cubre.

## Alternativas consideradas

| Alternativa | Por qué no |
|---|---|
| Custodia totalmente en multisig (owner y operator) | Elimina la automatización que hace autónomo al proyecto |
| Rotación con dos claves convivientes en el coordinador | Requiere upgrade auditado para una ventana que la escalera ya absorbe |
| Sin tope de gasto | Un bucle convierte un bug en pérdida total; el techo la acota |
| Umbral de saldo en RON | Se queda obsoleto en cuanto cambia el gas |

## Referencias

- `docs/runbooks/operator-wallet-custody.md` — el procedimiento, marcado como boceto hasta su
  primer ensayo.
- `docs/runbooks/vrf-fee-calibration.md` — de dónde sale 0,002226 RON.
- `docs/adr/0033-chance-duel-resolution-single-owner.md` — la escalera que hace segura la ventana.
- `docs/product/PRE-MAINNET-CHECKLIST.md` — B5, B6, B7, D6.
