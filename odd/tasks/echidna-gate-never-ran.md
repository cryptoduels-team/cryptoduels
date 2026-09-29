# El gate de Echidna nunca produjo un resultado

## Síntoma

El gate de Echidna no ha producido nunca un resultado de análisis.
Su historial de fallos:

1. **`|| true`**: el paso terminaba con `set -e` desactivado y la salida del
   script se ignoraba. El gate nunca fallaba, no importaba qué devolviera
   echidna.
2. **Binario de Linux bajo Git Bash**: el runner de Windows ejecutaba el binario
   directamente y el shell devolvía
   `cannot execute binary file: Exec format error`.
3. **Here-string de PowerShell con terminador indentado**: el script inline de
   PowerShell usaba `@'...@'` con el footer indentado; el parser devolvía
   `WhitespaceBeforeHereStringFooter`.

En cada caso el gate **no analizó ningún contrato**. El efecto es idéntico al
del gate de Slither descrito en `odd/tasks/slither-workflow-never-ran.md`: un
check que parece correr pero cuyo historial es 100 % falso, porque la verificación
nunca ocurrió.

## Causas medidas

Se midieron cinco problemas, en este orden:

### 1. `crytic-compile` no está en el PATH global

`crytic-compile` vive dentro del venv de Slither en `$HOME/venvs/sec/bin`; no
está en el PATH del runner. Echidna lo usa bajo el capó para compilar, así que el
gate fallaba antes de poder siquiera intentar compilar la propiedad. El arreglo fue
poner ese venv en el PATH del script.

### 2. El target `contracts/` no contiene el source de la propiedad

`contracts/foundry.toml` declara `src = "contracts"` y `test = "foundry"`.
La propiedad vive en `contracts/test/echidna/VaultEchidnaProperties.t.sol`, que
no coincide ni con `src` ni con `test`. Cuando se pasa `contracts/` como target,
crytic-compile usa foundry, busca el contrato y devuelve:

```
Given contract "VaultEchidnaProperties" not found in given file
```

Pasar el fichero entero (`contracts/test/echidna/VaultEchidnaProperties.t.sol`)
compila la propiedad junto con sus imports en ~35 segundos.

### 3. El constructor de la propiedad siempre reverte

El fichero `contracts/test/echidna/VaultEchidnaProperties.t.sol:91-92` mint a
`actors[0]` y luego hace `approve` y `deposit` sobre sí mismo. El `deposit` no
tiene USDC (nadie depositó fondos), así que reverte con:

```
ERC20InsufficientBalance(deployer, 0, 1000000000)
```

**La propiedad no se puede desplegar nunca.** Por eso echidna imprime:

```
Deploying the contract 0x00a3... failed (revert, out-of-gas, sending ether to a non-payable constructor, etc.)
```

y a continuación imprime `Done!` y **sale con código 0**. La salida no contiene
ningún resultado de propiedad: es solo la traza de despliegue. Un gate que
confiara en el código de salida reportaría verde mientras ninguna propiedad se
verificó.

### 4. `contracts/medusa.json` apunta al fichero equivocado

`contracts/medusa.json` apunta a
`foundry/invariant/VaultEchidnaProperties.t.sol`, que no existe. El fichero
vive en `contracts/test/echidna/VaultEchidnaProperties.t.sol`. Medusa, si se
ejecutara, fallaría del mismo modo.

### 5. `VaultHandler` depende de cheatcodes de Forge

La propiedad importa e instancia `VaultHandler`, que se declara como

```solidity
contract VaultHandler is Test
```

(`Test` viene de forge-std) y usa `vm.` cuatro veces. Bajo Echidna las
cheatcodes alcanzan a una dirección sin código, así que las llamadas del handler
son silenciosamente inertes: la impersonación de actores no funciona y el modelo
que la propiedad intenta verificar no se construye.

## Consecuencia

Cuatro piezas no se conectan entre sí:

- La propiedad (`contracts/test/echidna/VaultEchidnaProperties.t.sol`): no se
  despliega.
- La configuración de Echidna (`echidna.yaml`): apunta a un target que no
  compila el fichero correcto.
- La configuración de Medusa (`contracts/medusa.json`): apunta a un fichero que
  no existe.
- El workflow (`scripts/echidna-wsl.sh`): ya no puede reportar éxito cuando el
  despliegue falla, pero la raíz es que ninguna herramienta puede verificar la
  propiedad con el modelo actual.

La cobertura de invariantes que **sí corre** para el vault es la suite de
Foundry bajo `contracts/foundry/invariant/`.

## Decisión

Se eligió **retirar el gate de Echidna**. El razonamiento:

- La cobertura de invariantes que el gate pretendía aportar ya se ejecuta en el
  suite de Foundry bajo `contracts/foundry/invariant/`.
- El gate no podía volver verde sin antes arreglar el contrato de propiedades y
  reemplazar el modelo de actores del handler (que depende de cheatcodes de
  Forge inertes bajo Echidna); eso es un proyecto en sí mismo.
- Un gate que no puede volver verde enseña al equipo a ignorar rojo.

### Qué sigue

La suite de propiedades ya no existe: se retiró junto con el gate. Volver a
tener esa cobertura exige escribirla de nuevo para un modelo sin cheatcodes de
Forge, no portar un fichero que ya no está, y dar a Medusa un objetivo que
exista. Es una tarea separada, no una carga sobre esta rama.

### Ficheros retirados

- `.github/workflows/echidna.yml`
- `echidna.yaml`
- `scripts/echidna-wsl.sh`
- `contracts/test/echidna/VaultEchidnaProperties.t.sol`
- `contracts/medusa.json`

## Cobertura restante

La cobertura de invariantes que corre actualmente para el vault es la suite de
Foundry bajo `contracts/foundry/invariant/`, ejecutada por el paso
`Run invariant tests (Foundry)` del job `Contract Tests` en `contracts-tests.yml`.