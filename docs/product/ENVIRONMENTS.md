# Entornos — Direcciones y Configuración por Red

> **Clase: F (ficha técnica)** · Versión **2.0** · **Medido 2026-10-26** · Owner: director de producto
>
> **Qué es este documento.** La foto de **qué hay desplegado y con qué configuración**, con la fecha
> de la medición. Nada más.
>
> **Qué NO es.**
> - **No es una norma.** Si una dirección de aquí no coincide con la cadena, el documento está viejo.
>   La cadena manda, siempre.
> - **No es un recetario.** Cómo desplegar, configurar tipos de juego o reparar el pipeline vive en
>   [`DEPLOY-SAIGON.md`](DEPLOY-SAIGON.md) (clase R).
> - **No contiene la política de fases.** «Solo se opera en Saigon hasta cerrar la estabilización» es
>   una regla, y las reglas viven en [`PHASES.md`](PHASES.md) (clase N).
> - **No lista variables de entorno.** Ese listado tiene dueño propio (ver §«Variables del worker»).
>
> La clasificación (N / F / R / D) está definida en [`docs/README.md`](../README.md).

---

## Cómo se verificó esto

No se copió de la versión anterior del documento. Se leyó de dos sitios, el mismo día:

1. **Los registros de despliegue versionados** en `contracts/deployments/saigon/`.
2. **La cadena**, por RPC, consultando la ranura de implementación de ERC-1967 y las funciones de
   configuración del vault.

Bloque de referencia de la medición: **56.870.930**.

Los comandos están en §«Cómo volver a medirlo», al final.

---

## Stack canónico de Saigon

| Contrato | Dirección | Cómo se comprobó |
|---|---|---|
| `CryptoDuelsVault` (proxy ERC-1967) | `0x7779d43095d3eee830b77aee9914e340d4253f20` | Registro de despliegue |
| `CryptoDuelsVault` (implementación **viva**) | `0x5c136410c1e529177921319b55062ddf1fd70385` | **Ranura ERC-1967 en cadena** |
| `GameResolver` | `0xced36bca3fcd83e8ac518726721f22a028a9e8d7` | Registro de despliegue |
| USDC (CCIP bridged) | `0x067FBFf8990c58Ab90BaE3c97241C5d736053F77` | `packages/shared/src/constants/addresses.ts` |
| Coordinador VRF de Ronin | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` | `packages/shared/src/constants/addresses.ts` |

> **La implementación se lee de la cadena, no del registro.** El proxy no cambia de dirección al
> actualizarse, así que mirar solo las direcciones no detecta una actualización. Un documento que
> copia la implementación de un JSON se queda obsoleto sin que nadie lo note — y eso ya pasó en la
> versión 1.0 de este documento, que daba `0x1abd4dd1…`, una implementación **archivada**.

### Bloques de despliegue

| Hecho | Bloque |
|---|---|
| `GameResolver` desplegado | **56.573.676** |
| `CryptoDuelsVault` (proxy + implementación) desplegado | **56.756.658** |
| `VAULT_DEPLOY_BLOCK` que usa el worker | **56.573.678** |

El tercero es el bloque del **resolver** más dos, no el del vault. Es correcto y conservador: al
indexar desde ahí se cubre la pila entera por el principio, sin saltarse eventos. La versión 1.0
decía «deploy block 56573678» sin esta explicación, y quien lo leyera podía creer que era el bloque
del vault.

---

## Configuración leída de la cadena

Leída el 2026-10-26 desde el proxy. **Estos valores pueden cambiar** por decisión del admin; la fecha
es la garantía.

| Parámetro | Valor | Significado |
|---|---|---|
| `duelExpirationBlocks` | **300** | 10 minutos a 2 s/bloque |
| `expirationBounty` | **100.000** | 0,10 USDC para quien expire un duelo abandonado |
| `paused` | **false** | El vault acepta operaciones |

### Clasificación de juegos (azar vs. habilidad)

Esta distinción mueve dinero: un juego de **azar** se resuelve por VRF y **cuesta una petición**; uno
de **habilidad** se resuelve por attestation y no la necesita.

| `gameType` | Juego | `isSkillGameType` |
|---|---|---|
| 0 | Coin Flip | `false` (azar) |
| 1 | Dice | `false` (azar) |
| 2 | Higher/Lower | `false` (azar) |
| 3 | Chess | **`true`** (habilidad) |
| 4 | Pong | **`true`** (habilidad) |
| 5 | *retirado* (ADR-0029) | `false` |

> **La versión 1.0 decía que Pong estaba deliberadamente como juego de azar en este stack.** Ya no es
> cierto: la cadena devuelve `true` para el `gameType` 4. Quien hubiera leído el documento para
> calcular el coste de VRF habría contado de más.

### Tiers

Los seis niveles, coincidiendo con `packages/shared/src/constants/tiers.ts`:

| Tier | Entrada (USDC) | Comisión | Premio |
|---|---|---|---|
| Nano | 1,00 | 10 % | 1,80 |
| Micro | 5,00 | 6 % | 9,40 |
| Standard | 10,00 | 5 % | 19,00 |
| Pro | 25,00 | 4 % | 48,00 |
| Elite | 50,00 | 3 % | 97,00 |
| Champion | 100,00 | 2,5 % | 195,00 |

La tabla existe aquí **solo** para que se pueda comprobar contra la cadena. La fuente de verdad del
producto es [`ECONOMY.md`](ECONOMY.md) (clase N); la del código, `tiers.ts`.

### Administración

| Aspecto | Estado |
|---|---|
| Dirección que despliega y administra | `0x257cAd0e46E98c155765060Bed21DF70EbB5D11e` |
| Modelo de permisos | **AccessControl por roles**, no `Ownable`: `owner()` revierte |
| Fee receivers | Los tres apuntan a esa misma dirección. Multisig llega después |

---

## Variables del worker

**Este documento no las lista a propósito.** Hoy hay cuatro sitios que las declaran y todos pueden
divergir:

| Sitio | Qué es | Cuántas declara |
|---|---|---|
| `apps/worker/src/config/env-schema.ts` | **La verdad de la validación.** Si una variable no está aquí, no se lee | 68 |
| `.railway/railway.ts` | **La verdad de los valores** del servicio desplegado | 39 |
| `apps/worker/.env.example` | Documentación para desarrollo local | 12 |
| ~~`ENVIRONMENTS.md`~~ | Copiaba 6 y se quedaba vieja | — |

**Regla para añadir una variable:** se declara en `env-schema.ts` (con validación) **y** en
`.railway/railway.ts` (con su valor o `preserve()`). Los secretos se rotan solo en el panel de
Railway, nunca en este documento ni en git.

---

## Dónde vive cada pieza

| Pieza | Dónde | Restricción |
|---|---|---|
| Worker | Railway, servicio `worker` | Construye `main`. Nada llega a staging sin estar mergeado |
| Keeper (expira duelos huérfanos) | Railway, servicio `keeper` | **Servicio largo, no cron**: el suelo del cron son 5 min y un duelo atascado esperaría 10 |
| Redis | Railway, host `redis.railway.internal` | **Red privada de Railway**: un worker local no puede usarlo |
| Frontend | Vercel | Plan gratuito solo para uso no comercial |
| Logs | Axiom vía **OTLP** estándar | Cambiar de proveedor es cambiar una variable, no reescribir código |

El keeper tiene su propio `Dockerfile.keeper` y su propia clave de operador, para no competir por el
nonce con el worker.

---

## Vaults de Saigon retirados

Se conservan solo para poder interpretar el historial de transacciones. **Nada debe apuntar aquí.**

| Vault | Por qué se retiró |
|---|---|
| `0xc1f3f384eb75e1b18e70f9d189e2b14464204e38` | Código anterior al bounty; su duelo 1 se expiró a mano para probar el reembolso |
| `0xdc16bd9698d6e3c8c1176a882722bcd17ce11809` | Validación del keeper; tiers escritos a mano (5 USDC al 8 %) |
| `0x9c8c8ea6a2504477da9dbf3a7ef6ceca30d58ad4` | Ejecución de arnés (Nano al 10 %) |
| `0xc3934f1737ae4812da14fb1fccd02c52aefbc104` | Ejecución de arnés (Micro al 6 %) |
| `0x298060b301d77fa2f984beb0a15f76befbc51626` | Arnés con tiers canónicos, antes del cambio de escalera |
| `0x657bc7d47bc5d1c172cc3c97177165b33d9c5145` | Prueba del pipeline: primer stack desplegado de punta a punta |
| `0xc4e050bbfc3782b6faf8e541f9f81679dd9e775a` | Validado por el keeper; retirado al llegar el snapshot de comisión |

---

## Mainnet

**No existe.** En `packages/shared/src/constants/addresses.ts` el vault y el resolver de mainnet son
`undefined` con el comentario «pendiente».

El único dato de mainnet que el código conoce son las direcciones del USDC y del coordinador VRF, que
son de Ronin y no los desplegamos nosotros.

El guard `contracts/rocketh/deploy-guard.ts` rechaza desplegar en la cadena 2020 sin
`CONFIRM_MAINNET_DEPLOY=true`. Es la única cosa que separa «mainnet no existe» de «mainnet existe
por accidente».

---

## Cómo volver a medirlo

```bash
# 1. Qué implementación está viva de verdad (no el registro: la cadena).
#    La ranura ERC-1967 es 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc
#    y los últimos 20 bytes son la dirección.
cd contracts && node --input-type=module -e '
import {createPublicClient,http} from "viem";
const c=createPublicClient({transport:http("https://saigon-testnet.roninchain.com/rpc")});
const raw=await c.getStorageAt({address:"0x7779d43095d3eee830b77aee9914e340d4253f20",
  slot:"0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc"});
console.log("implementation:", "0x"+raw.slice(26));
'

# 2. Configuración del vault.
cd contracts && node --input-type=module -e '
import {createPublicClient,http,parseAbi} from "viem";
const c=createPublicClient({transport:http("https://saigon-testnet.roninchain.com/rpc")});
const vault="0x7779d43095d3eee830b77aee9914e340d4253f20";
const abi=parseAbi(["function duelExpirationBlocks() view returns (uint256)",
 "function expirationBounty() view returns (uint256)",
 "function paused() view returns (bool)",
 "function isSkillGameType(uint8) view returns (bool)"]);
for(const [n,a] of [["duelExpirationBlocks",[]],["expirationBounty",[]],["paused",[]]])
  console.log(n, await c.readContract({address:vault,abi,functionName:n,args:a}));
for(const g of [0,1,2,3,4,5])
  console.log("isSkillGameType("+g+")", await c.readContract({address:vault,abi,functionName:"isSkillGameType",args:[g]}));
'

# 3. Paridad de tiers contra el código.
NETWORK=saigon VAULT_ADDRESS=0x7779d43095d3eee830b77aee9914e340d4253f20 REQUIRE_ALL_SEEDED=1 \
  node --import tsx scripts/check-tier-parity.ts
```

Si un dato de este documento no sale con estos comandos, **el documento está mal**.

---

## Docs Relacionadas

- [**DEPLOY-SAIGON.md**](DEPLOY-SAIGON.md) — Clase R. Desplegar, configurar tipos de juego, límites conocidos
- [CODE-STATE.md](CODE-STATE.md) — Clase F. Estado medido del código y de los servicios
- [PHASES.md](PHASES.md) — Clase N. En qué fase se opera en qué red
- [RONIN.md](RONIN.md) — Clase F. Direcciones del ecosistema Ronin, gas, VRF
- [PRE-MAINNET-CHECKLIST.md](PRE-MAINNET-CHECKLIST.md) — Clase F. Qué falta antes de arriesgar dinero real
- `contracts/deployments/saigon/README.md` — Qué significa cada fichero de registro

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-19 | Direcciones, política de Saigon, configuración, historial del pipeline. Declarado «normativo». |
| 2.0 | 2026-10-26 | **Reclasificado a clase F.** Corregidos cuatro defectos verificados: (1) la implementación de la cabecera era una **archivada** (`0x1abd4dd1…`) cuando la viva en cadena es `0x5c136410…`; (2) la prueba de arranque del worker mostraba un vault (`0xc36fb606…`) que no existe en el repositorio salvo en dos ficheros de test; (3) el documento afirmaba que Pong estaba como juego de azar «a propósito» cuando la cadena devuelve `isSkillGameType(4) = true`; (4) el bloque en inglés. La política de red se muda a `PHASES.md`; los procedimientos, a `DEPLOY-SAIGON.md`; el listado de variables se sustituye por un puntero a sus fuentes reales, porque había cuatro y divergían. Añadidos los comandos para volver a medir cada dato. |
