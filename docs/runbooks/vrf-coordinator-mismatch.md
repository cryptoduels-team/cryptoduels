# Runbook: coordinador VRF desalineado (arranque rechazado)

> **Clase: R (recetario)**

> **Alcance.** Dos síntomas distintos, el mismo origen: el coordinador de VRF que el *vault* usa
> on-chain no es el que el worker tiene configurado.
> (a) **Arranque rechazado** — el worker no levanta y sale con código 1.
> (b) **Firma pausada en caliente** — el worker sigue vivo pero deja de firmar.
> Si el síntoma es un duelo colgado con el worker sano, el recetario correcto es
> [`vrf-callback-stuck.md`](vrf-callback-stuck.md).

Severidad: SEV1 en (a) — todas las instancias se caen y no se recuperan sin cambiar configuración
o desplegar. SEV2 en (b) — no se crean duelos, pero la web sigue sirviendo y los duelos en curso
terminan por su cuenta o por el reaper.
Audiencia: guardia + quien tenga acceso a variables del worker.

## Qué comprueba el worker

Al arrancar, `config/rpc-guards.ts` compara dos direcciones y **aborta si no coinciden**:

| Lado | De dónde sale |
|---|---|
| On-chain | `vault.vrfCoordinator()` — pregunta al propio contrato |
| Configurado | `TESTNET_VRF_ADDRESS` si está puesta; si no, `VRF_ADDRESS` (la constante del coordinador oficial de Ronin en `packages/shared/src/constants/addresses.ts`) |

El mensaje exacto es `VRF coordinator mismatch: vault resolves via 0x… but worker fulfills 0x…`
(clase `VrfCoordinatorMismatchError`), y el log de arranque que lo envuelve es
`rpc:connection_failed` seguido de la salida del proceso (`apps/worker/src/bootstrap.ts`).

En caliente, el vigilante repite la comprobación cada 60 s y, si detecta desalineación, llama a
`pauseController.pause('VRF_COORDINATOR_MISMATCH')`: se deja de firmar y **no** se reanuda solo.

> **Alcance hoy (2026-11-09).** En mainnet todavía **no hay vault** (`addresses.ts` lo deja en
> `undefined` y `VAULT_ADDRESS` es obligatoria), así que el arranque rechazado no puede ocurrir en
> mainnet: hoy solo se ve en Saigón y en entornos de QA. La ruta de pausa en caliente sí puede
dispararse en cualquier entorno con vault desplegado. Cuando exista el vault de mainnet, esta
> sección pasa a ser la ruta crítica.

## Detección

1. El proceso del worker no arranca y el log repite `rpc:connection_failed` con
   `VRF coordinator mismatch`. Railway lo muestra como reinicio en bucle.
2. El proceso está vivo pero los duelos no se crean: buscar el evento de pausa
   `VRF_COORDINATOR_MISMATCH` en los logs del worker.

## Triaje (en este orden)

1. **Lee la dirección on-chain del propio vault** con
   `cast call <VAULT> "vrfCoordinator()(address)" --rpc-url <rpc>`.
2. **Compárala** con la configurada en el worker (`VRF_ADDRESS`, o `TESTNET_VRF_ADDRESS` si la
   hay). Si `TESTNET_VRF_ADDRESS` está puesta fuera de un entorno de QA, ese es el problema:
   `env-validator.ts` ya avisa de que es una trampa en producción.
3. **Decide quién tiene razón:**
   - El vault apunta a un coordinador que **no** es el oficial de Ronin → el vault está mal
     (proxy actualizado con una inicialización equivocada). No lo arregla un cambio de variable:
     escala a quien lleve contratos.
   - El vault apunta al coordinador **actual** de Ronin y nuestra constante está vieja → Ronin rotó
     el coordinador. Es un cambio de código (constante) o de variable (`TESTNET_VRF_ADDRESS` como
     override temporal, dejando constancia), y requiere desplegar.

## Mitigación

- **Override** (si el vault tiene razón y la constante está vieja): poner `VRF_ADDRESS` con la
  dirección que devuelve `vault.vrfCoordinator()` y reiniciar. Esa es la variable que el worker lee
  en el arranque; el seguimiento del PR debe cambiar la constante de
  `packages/shared/src/constants/addresses.ts` para que el override no viva para siempre.
- **Nunca uses `TESTNET_VRF_ADDRESS` para esto.** Es una variable de QA: con
  `VRF_AUTO_FULFILL_QA=true` haría que el worker llamara `fulfillPending()` contra el coordinador de
  producción, y `env-validator.ts` ya la documenta como trampa en producción. Si alguien ya la puso
  ahí, quítala antes de cualquier otra cosa.
- **Pausa en caliente**: la firma no se reanuda sola. Tras corregir, reinicia la instancia; una
  reanudación manual sin corregir la causa vuelve a pausar en el siguiente tick de 60 s.
- **Nunca** desactives la comprobación para "salir del paso": con el coordinador desalineado, cada
  duelo instantáneo se queda esperando un resultado que no llega (incidente de Saigón,
  2026-10-10).

## Por qué el worker prefiere caerse

Antes de 2026-11 la comprobación solo corría en testnet: en mainnet era un no-op y una
desalineación se manifestaba como duelos colgados 90 s, en silencio, uno por uno. El modo actual
cambia un fallo silencioso por uno ruidoso y localizado en el arranque.
