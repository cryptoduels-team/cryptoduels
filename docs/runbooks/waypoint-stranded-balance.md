# Runbook: jugador con saldo en una dirección Waypoint no migrada

> **Clase: R (recetario)**

Severidad: **SEV2** si hay un jugador bloqueado; **SEV1** si el saldo bloqueado es material o si
aparecen varios casos a la vez (indica que el cierre del servicio afectó a una cohorte, no a un
individuo).

Audiencia: soporte + guardia. Requiere decisión del propietario para cualquier acción sobre fondos.

Estado: **no hay usuarios de producción afectados a la fecha de este documento (2026-10-25)**. Este
runbook es preventivo: existe porque el riesgo ya está creado y todavía no se ha materializado.

## El problema, en una frase

Ronin Waypoint fue retirado y reemplazado por Ronin Stash (Privy). Un jugador que tenga USDC en una
dirección creada por Waypoint **conserva sus fondos on-chain** —el vault no pierde nada— pero puede
haber perdido la capacidad de **firmar** el `withdraw`.

## Por qué el saldo queda bloqueado (mecánica, no especulación)

`withdraw(uint256)` es `external nonReentrant` en `CryptoDuelsVault.sol:126`: exige una transacción
firmada por la dirección dueña del saldo. No hay función administrativa que retire fondos de un
jugador — es deliberado, y es la propiedad que impide que la plataforma se apropie del dinero.

La documentación oficial de Waypoint lo describe como wallet **no-custodial con tecnología MPC**,
«sin necesidad de gestionar claves privadas», con recuperación mediante PIN/OTP. La consecuencia
técnica es la que importa aquí: la clave no está completa en ningún dispositivo del jugador. Firmar
requiere que la infraestructura de Sky Mavis coopere. Si esa infraestructura ya no responde para las
cuentas Waypoint antiguas, el jugador no puede firmar por sí solo, aunque el saldo siga intacto en
la cadena.

`apps/worker/src/auth/waypoint.ts` valida un JWT contra
`https://waypoint.roninchain.com/.well-known/jwks.json`. Ese endpoint es el que se apagó; por eso
Waypoint salió del camino crítico (ADR-0027).

## Lo que este runbook NO afirma

No está verificado que Sky Mavis haya dejado sin salida a las cuentas Waypoint antiguas, ni que
exista un procedimiento público de recuperación. **No inventar uno.** Los pasos de abajo son de
diagnóstico y de escalación; el paso de recuperación depende de una respuesta del proveedor que este
repositorio no puede producir.

## Diagnóstico (confirmar antes de prometer nada)

1. **Confirmar que el saldo existe y es del jugador.** Leer `balances(address)` en el vault de la red
   correspondiente. Si es 0, no hay nada que recuperar y el caso se cierra.
2. **Confirmar que la dirección es de origen Waypoint.** Preguntar cómo creó la wallet. Señales:
   login social/email, sin frase semilla, recuperación por PIN/OTP. Si el jugador tiene frase semilla
   o exportó la clave, **no es este caso** — puede retirar hoy mismo, y el problema es de interfaz,
   no de custodia.
3. **Confirmar que el bloqueo es de firma, no de red.** Pedir al jugador que intente `withdraw` con
   la wallet que tenga. Si la transacción se construye y falla al firmar, es este caso. Si falla en
   el RPC o en el gas, es otro runbook.
4. **Registrar**: dirección, importe, red, fecha del primer reporte, y qué se le dijo al jugador.
   Sin este registro no se puede medir la cohorte.

## Contención

1. **No prometer recuperación.** Decir la verdad verificable: *«tus fondos están en la cadena y no se
   han perdido; estamos trabajando en cómo puedas firmar el retiro»*.
2. **No pedir la clave ni la frase semilla.** Nunca. Un jugador de Waypoint probablemente no tiene
   una, y pedirla es el patrón exacto de una estafa. Si alguien la ofrece, rechazarla y documentarlo.
3. **No mover fondos «para ayudar».** No existe función para hacerlo, y crear una sería un cambio de
   contrato que rompe la propiedad de no-custodia.
4. **Escalar al propietario** con el registro del diagnóstico. La decisión de qué ofrecer es suya.

## Escalación al proveedor

Abrir caso con Sky Mavis / Ronin soporte describiendo: dirección afectada, red, importe, que el
servicio Waypoint fue retirado, y que se solicita un camino de migración o exportación de la cuenta a
una wallet de firma propia (Stash/Privy u otra). Pedir por escrito si existe procedimiento y cuál es
el plazo.

**Esta respuesta es el insumo que falta.** Hasta tenerla, no hay paso de recuperación que este
documento pueda prescribir honestamente.

## Decisión pendiente del propietario

Si el proveedor no ofrece camino de recuperación, quedan tres opciones y las tres son malas:

1. **Compensar desde tesorería** por el importe bloqueado, verificando la titularidad lo mejor posible.
   Riesgo: se paga dos veces si el jugador recupera después, y se abre un vector de fraude (cualquiera
   podría reclamar una dirección ajena).
2. **Dejar el saldo bloqueado y documentarlo** en los términos del servicio. Riesgo: reputacional, y
   es dinero real de una persona.
3. **Desplegar un mecanismo de migración asistida** en el contrato. Riesgo: introduce una vía
   administrativa sobre fondos de jugadores, que es justo lo que el diseño evita.

**Recomendación**: opción 2 con comunicación proactiva, salvo que el importe agregado sea material, en
cuyo caso opción 1 con verificación reforzada. La opción 3 no se recomienda: el coste de seguridad
permanente supera al de un reembolso puntual.

## Prevención (la parte que sí depende de nosotros)

- **No volver a integrar una wallet cuyo firmado dependa de un backend de terceros** en el camino del
  dinero. Es la razón de ADR-0027 y debe seguir siéndolo.
- **Antes de cualquier comunicación de lanzamiento**, verificar que ningún canal público invite a
  usar Waypoint: si se retiró del código pero un tutorial viejo lo promociona, el runbook se llena de
  casos evitables.
- **Registrar este riesgo en los términos del servicio** antes de mainnet, no después del primer caso.

## Criterio de cierre

El caso se cierra cuando el jugador retiró, o cuando el propietario decidió explícitamente una de las
tres opciones y se ejecutó, dejando registro en el postmortem. Un caso no se cierra por silencio del
jugador: se cierra por resolución o por decisión escrita.
