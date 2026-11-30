# Runbook: desplegar el coordinador VRF propio en Saigon

> **Clase: R (recetario)**

> **Cuándo usar esto.** Hay que poner en marcha el coordinador de ADR-0034 en Saigon:
> primera vez, o repetir el procedimiento en otra red. Responde a "¿qué ejecuto, en qué
> orden, y cómo sé que salió bien?".
>
> **Lo que este runbook NO hace**: no improvisa valores. Cada `$VARIABLE` se sustituye
> por un dato real. Si falta uno, se para.

## Estado en Saigon (2026-11-13)

Ya ejecutado una vez, sirve de referencia de lo que queda en cadena:

| Pieza | Dirección |
|---|---|
| Coordinador (nuestro) | `0x68c8ff697d99317a2f62ef96c4d33a8ab39e5776` |
| Dueño del coordinador | `0x257cAd0e46E98c155765060Bed21DF70EbB5D11e` (deployer) |
| Vault (proxy vivo) | `0x7779d43095d3eee830b77aee9914e340d4253f20` |
| Implementación tras v12 | `0x2f8f6dd0bff3ded4e2eaf98c63303b3587e6fe2f` |

> ⚠️ **El vault tiene un doble.** Saigon conserva un despliegue anterior en
> `0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e` con 238 duelos y otra implementación.
> El vivo es el de la tabla — el que usa el worker (`VAULT_ADDRESS`) y la fuente única
> de direcciones. Se distinguen leyendo el tamaño de la struct: la implementación
> moderna devuelve 12 palabras en `duels(id)`, la vieja 10. El script de upgrade toma
> el proxy de `ADDRESSES.saigon.vault`, no de una constante escrita a mano: la v11
> heredó una dirección que quedó muerta cuando Saigon se redesplegó el 2026-10-23.

## Antes de empezar: qué se está moviendo

El coordinador es el contrato que entrega el azar. El vault le pide una semilla y él
verifica la prueba criptográfica del oráculo. Tres piezas cambian de sitio:

1. **El coordinador** — contrato nuevo, dirección nueva.
2. **La clave del oráculo** — la tiene el keeper (el worker). Su clave pública se
   compromete en el coordinador.
3. **El vault** — lleva la dirección del coordinador *horneada en su código*
   (`immutable`), así que no basta con desplegar: hay que **subir el vault** a una
   implementación nueva.

> ⚠️ **Orden obligatorio.** Si se sube el vault antes de que el coordinador tenga su
> clave comprometida, todos los duelos de azar quedan congelados hasta que alguien
> llame a `setOracleKey`. El script de upgrade se niega a hacerlo, pero conviene
> saberlo: el paso 3 no es opcional ni "para después".

## Variables

```bash
export RPC=${SAIGON_RPC_URL:-https://saigon-testnet.roninchain.com/rpc}
export VAULT=0x7779d43095d3eee830b77aee9914e340d4253f20
export OWNER=<la cuenta admin del vault>
```

Si no sabes `$OWNER`: es la cuenta con `DEFAULT_ADMIN_ROLE` en el vault. Compruébalo
con un candidato concreto (no hay forma de listar roles sin candidato: el vault no
expone `owner()` ni `defaultAdmin()`, y `getRoleMemberCount` revierte en el RPC de Saigon):

```bash
cast call $VAULT "hasRole(bytes32,address)(bool)" \
  0x0000000000000000000000000000000000000000000000000000000000000000 $OWNER --rpc-url $RPC
# true → esa es la que firma el upgrade y la que va como dueño del coordinador
```

## Paso 0 — Estado de partida (read-only)

```bash
# Sin duelos activos: el upgrade se niega si hay alguno en vuelo.
cast call $VAULT "activeDuelCount()(uint256)" --rpc-url $RPC          # esperado: 0
cast call $VAULT "paused()(bool)" --rpc-url $RPC                       # informativo
# Coordinador actual: NO está en el storage, está en el bytecode de la implementación.
cast storage $VAULT 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc --rpc-url $RPC
```

Si `activeDuelCount != 0`, **para**: espera a que resuelvan o cancélalos.

## Paso 1 — Generar la clave del oráculo (en tu máquina, no en un servidor)

```bash
cd contracts && npx tsx scripts/generate-vrf-oracle-key.ts
```

> ⚠️ **La salida contiene la clave privada, y se muestra UNA sola vez.** No la peges
> en un chat, un issue, un PR ni un log. Cópiala directamente al gestor de secretos
> (`VRF_ORACLE_KEY` en Railway) y cierra la terminal.

Del resultado guarda tres cosas: `VRF_ORACLE_PUBKEY_X`, `VRF_ORACLE_PUBKEY_Y` (públicas,
van al coordinador) y `private_key` (secreta, va al keeper).

## Paso 2 — Desplegar el coordinador

```bash
cd contracts
export VRF_ORACLE_PUBKEY_X=0x...
export VRF_ORACLE_PUBKEY_Y=0x...
export VRF_COORDINATOR_OWNER=$OWNER   # ver «¿Quién es el dueño?» abajo
npx hardhat deploy --network saigon --tags VRFCoordinator --skip-prompts
```

### ¿Quién es el dueño? Depende de la red

| Red | Dueño | Por qué |
|---|---|---|
| **Saigon (202601)** | la EOA del deployer | **No hay Safe en Saigon**: Safe v1.3.0 solo está desplegado en mainnet (`packages/shared/src/constants/safe.ts`, `RONIN_CONTRACT_NETWORKS` solo tiene la entrada 2020). No es una elección, es la única opción |
| **Mainnet (2020)** | el Safe | Ahí sí existe, y la clave del oráculo no debe quedar en una sola cuenta |

Sin `VRF_COORDINATOR_OWNER` el dueño es el deployer, que es lo correcto en Saigon. El script lo dice en voz alta: aceptable en testnet, **nunca** en mainnet.

Anota la dirección que imprime el log (`coordinator`). A partir de aquí es
`$COORD`.

## Paso 3 — Comprometer la clave pública

El dueño del coordinador es quien administra el vault (ver arriba según la red), así
que esta llamada se firma con esa cuenta:

```bash
cast send $COORD "setOracleKey(uint256[2])" \
  "[$VRF_ORACLE_PUBKEY_X,$VRF_ORACLE_PUBKEY_Y]" \
  --private-key $DEPLOYER_PRIVATE_KEY --rpc-url $RPC
```

## Paso 4 — Verificar el coordinador antes de tocar el vault

```bash
cast call $COORD "keyHash()(bytes32)" --rpc-url $RPC    # NO puede ser 0x0
cast call $COORD "owner()(address)"   --rpc-url $RPC    # debe ser $OWNER
cast call $COORD "oraclePk(uint256)(uint256)" 0 --rpc-url $RPC
```

Si `keyHash` es cero, **para**: el paso 3 no llegó a ejecutarse y el upgrade congelaría
los duelos.

## Paso 5 — Subir el vault

```bash
cd contracts
export VRF_COORDINATOR_ADDRESS=$COORD
npx tsx scripts/upgrade-vault-v12-vrf-coordinator.ts
```

El script verifica antes de firmar: que el coordinador nuevo tenga bytecode y `keyHash`
distinto de cero, que no haya duelos activos, que el layout de storage cuadre y que la
implementación actual no apunte ya ahí (idempotente). Después comprueba el slot
EIP-1967, el fingerprint del bytecode con los `immutable` y que `duelExpirationBlocks`
siga intacto.

## Paso 6 — Calibrar el coste del azar

`vrfFeeFallback` es el RON que **se le pide al jugador** al crear un duelo de azar.
Hoy son 0,05 RON; un cumplimiento gasta ~2,7M de gas que a 30 gwei son ~0,081 RON.
Si la reserva es menor que el coste, la diferencia la paga el keeper — nosotros.

```bash
# Como admin del vault ($OWNER), con la misma cuenta que firma el upgrade:
#   setVrfFeeFallback(<nuevo valor en wei>)
```

Recalibra cuando cambie el precio del gas o el coste del verificador.

## Paso 7 — Encender el keeper

En el worker (Railway), **tres** variables y reinicio:

```
VRF_ORACLE_KEY=<la clave privada del paso 1>
VRF_COORDINATOR_ADDRESS=$COORD
VRF_ADDRESS=$COORD
```

> ⚠️ `VRF_ADDRESS` no es opcional: el guard de arranque `vrf:coordinator_guard`
> compara el coordinator del vault contra `VRF_ADDRESS` (la fuente legacy), no
> contra `VRF_COORDINATOR_ADDRESS`. Dejarla apuntando al coordinator viejo tras
> un rebind pone el worker en crash-loop fail-closed (incidente 2026-11-22:
> tres deploys fallidos de healthcheck hasta alinearla).

Sin ellas el servicio arranca inerte y lo dice en una línea de log
(`vrf_oracle_disabled`). Con ellas debe aparecer `vrf_oracle_starting` seguido de
`vrf_oracle_polling_started`.

## Paso 8 — Comprobación de punta a punta

```bash
# 1. Crea un duelo de azar real desde la app.
# 2. En el coordinador, la petición debe existir y quedar cumplida:
cast call $COORD "getRequest(bytes32)((address,address,uint256,uint256,uint256,uint256,bool,uint256))" \
  <reqHash> --rpc-url $RPC
# seed != 0 y fulfilled == true
# 3. En el vault, el duelo debe haber pasado a RESOLVED.
cast call $VAULT "duels(uint256)(...)" <duelId> --rpc-url $RPC
```

Criterio de éxito: del `createDuel` al `DuelResolved`, **menos de 60 segundos**
(ADR-0034). Si tarda más, mira `vrf_request_seen` → `vrf_fulfill_confirmed` en los logs
del worker: el `elapsedMs` dice dónde se fue el tiempo.

## Si algo sale mal

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| Duelos de azar no resuelven, `keyHash` es 0 | Paso 3 no ejecutado | Ejecutarlo desde el Safe |
| `vrf_oracle_disabled` en los logs | Falta `VRF_ORACLE_KEY` o `VRF_COORDINATOR_ADDRESS` | Ponerlas y reiniciar |
| `vrf_fulfill_failed` con revert | Prueba rechazada: la clave del keeper no es la comprometida | Comprobar `oraclePk` contra la clave del worker |
| El vault sigue pidiendo al coordinador viejo | El upgrade no llegó a ejecutarse | Paso 5; verifica el slot EIP-1967 |
| Todo falla y hay prisa | — | La escalera de ADR-0033 devuelve los duelos por respaldo; no se pierde dinero |

**Rollback**: subir el vault a una implementación construida con el coordinador
anterior. Es el mismo procedimiento del paso 5 con otra dirección; no migra estado
porque el coordinador es un `immutable`.
