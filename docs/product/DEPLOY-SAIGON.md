# Desplegar y configurar en Saigon

> **Clase: R (recetario)** · Versión **1.0** · 2026-10-26
>
> **Qué es este documento.** Los procedimientos para desplegar, configurar y verificar el stack en
> Saigon, más los límites conocidos y las lecciones de las reparaciones que ya se hicieron.
>
> **Qué NO es.** No dice qué hay desplegado ni con qué valores: eso es una foto y vive en
> [`ENVIRONMENTS.md`](ENVIRONMENTS.md) (clase F), con fecha.
>
> **Contrato de un recetario:** si un paso de aquí no funciona, **el recetario está roto** y hay que
> arreglarlo. No es una norma ni una foto.

---

## Orden obligatorio

```
1. Desplegar o actualizar     →  2. Configurar tipos de juego  →  3. Arrancar el worker
```

**Invertir el orden 2 y 3 no rompe el dinero, pero parece que sí.** Un vault recién desplegado llega
con `isSkillGameType` **vacío a propósito**: el contrato no puede adivinar qué juegos se resuelven por
attestation. Mientras no se configure, `_validateGameType` rechaza ajedrez (3) y pong (4) con
`InvalidGameType` tanto en la ruta de intent como en la del operator.

El resultado es *fail-closed*: no se mueve dinero. Pero el bucle de emparejamiento parece roto cuando
solo está sin configurar.

---

## 1. Desplegar

### Stack completo desde cero

```bash
cd contracts
set -a && . ./.env && set +a
pnpm run deploy:saigon          # resolver + implementación + proxy + initialize
```

El script compila primero y despliega después con `--no-compile`, para que el artefacto usado sea el
que se generó con `viaIR` y no otro.

### Sobre un despliegue existente

**Límite conocido.** Re-ejecutar el pipeline sobre un registro existente toma la ruta de
*actualización*, que envía su transacción sin el override de comisión y falla con
`transaction underpriced`.

Hasta que eso se arregle, redesplegar significa **limpiar los registros de esa red** (el reinicio
honesto) o usar `--reset`. Los registros se reconcilian **borrando**, nunca editando a mano.

---

## 2. Configurar los tipos de juego

Una llamada por tipo, firmada con `DEFAULT_ADMIN_ROLE`:

```bash
# chess = 3, pong = 4
cast send <proxy> "setSkillGameType(uint8,bool)" 3 true --rpc-url $SAIGON_RPC_URL --private-key $ADMIN_KEY
cast send <proxy> "setSkillGameType(uint8,bool)" 4 true --rpc-url $SAIGON_RPC_URL --private-key $ADMIN_KEY

# Leer de vuelta: que la transacción se mineye no prueba que el estado cambiara.
cast call <proxy> "isSkillGameType(uint8)" 3 --rpc-url $SAIGON_RPC_URL   # 0x…01
cast call <proxy> "isSkillGameType(uint8)" 4 --rpc-url $SAIGON_RPC_URL   # 0x…01
```

### No cambies esta configuración con duelos en vuelo

**Doce sitios leen `isSkillGameType[duel.gameType]` durante la vida de un duelo**, incluidas todas las
rutas de resolución de habilidad y `cancelDuel`.

Reclasificar un tipo de juego que tenga un duelo **ACTIVE** deja ese duelo sin salida salvo
`emergencyCancel` (operator) o `expireDuel` (tras la ventana de expiración, que se queda con la
entrada).

**Trátalo como configuración de despliegue, no como un dial en caliente.** Congelar la marca en el
propio duelo —como ya hace `feeBpsAtMatch` con la comisión— está registrado como cambio pendiente.

---

## 3. Verificar

```bash
cd contracts
NETWORK=saigon VAULT_ADDRESS=<proxy> REQUIRE_ALL_SEEDED=1 \
  node --import tsx scripts/check-tier-parity.ts
```

Y configurar los tiers si es un vault nuevo:

```bash
VAULT_ADDRESS=<proxy> node --import tsx scripts/configure-tiers.ts
```

`configure-tiers` lee `packages/shared/src/constants/tiers.ts` y **se niega a correr sin
`VAULT_ADDRESS`**. Una dirección escrita en el código fuente es cómo los tiers acabaron una vez en un
vault retirado: la copia local de la tabla había derivado a tres tiers a 500/400/350 bps mientras el
producto había aprobado una escalera de seis.

---

## Lecciones de las reparaciones ya hechas

Cuatro defectos bloqueaban el pipeline. Se conservan porque el primero es de la clase que vuelve:

**1. Registro obsoleto (nuestro, no de la librería).** Los registros versionados nombraban un vault
antiguo, así que rocketh tomó la ruta de *actualización* contra un proxy que este deployer no
administra, leyó una ranura de admin EIP-1967 vacía (normal en UUPS) e intentó firmar con la
dirección cero. El error decía `UnknownSignerError: Unknown signer for account 0x000…`, que no
señala la causa.

Ahora `assertRecordedVaultIsControllable` se niega antes, con la instrucción que sí arregla el
problema. **Los registros se reconcilian borrando, nunca editando.**

**2. Scripts muertos en la ruta.** Un script desplegaba un `TimelockController` que nunca se compiló, y
otro llamaba a `network.provider`, eliminado en Hardhat 3. Ninguno podía funcionar nunca. Ambos fuera.

**3. Comisiones de gas.** rocketh construía su propio cliente e ignoraba el precio de la red, así que
Saigon rechazaba cada transacción por underpriced. Los scripts pasan comisiones EIP-1559 explícitas
(`deploy/tx-fees.ts`).

**4. Direcciones incrustadas.** Dos scripts llevaban el vault antiguo en el código fuente. Ahora leen
`VAULT_ADDRESS` y se niegan a correr sin ella.

---

## Secretos

**Fuera de alcance de este documento hoy.** Cómo se rotan las claves (operador, Redis, API keys) no
está escrito en el repositorio y se ha registrado como deuda en
[`CODE-STATE.md`](CODE-STATE.md) §5.

Lo único decidido: los secretos se rotan **solo** en el panel o la CLI de Railway, nunca en este
documento ni en git.

---

## Docs Relacionadas

- [**ENVIRONMENTS.md**](ENVIRONMENTS.md) — Clase F. Qué hay desplegado hoy, con fecha
- [CODE-STATE.md](CODE-STATE.md) — Clase F. Estado medido del código
- [SAFE-RUNBOOK.md](SAFE-RUNBOOK.md) — Clase R. Multisig, hardware wallet, upgrades vía Safe
- `contracts/deployments/saigon/README.md` — Qué significa cada fichero de registro

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-26 | Creado al reclasificar `ENVIRONMENTS.md` como clase F. Recoge los procedimientos que estaban mezclados con las direcciones: desplegar, configurar tipos de juego con su advertencia de duelos en vuelo, verificar, los cuatro defectos del pipeline y sus lecciones, y el límite conocido de redespliegue. |
