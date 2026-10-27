# WSL 2 en el runner de CI — instalación, endurecimiento y límites

> **Clase: X (registro)**
>
> **ESTADO: RETIRADO (2026-09-28).** WSL y todos los runners self-hosted fueron
> eliminados; el CI corre en GitHub-hosted `ubuntu-latest` (política vigente en
> `ci-runners.md`). Este documento se conserva **solo como valor histórico** —
> no sigue ninguna de sus instrucciones hoy. Si se reconsidera self-hosted,
> tratar este runbook como borrador a revalidar, no como procedimiento.

## Por qué
Dos gates de seguridad de contratos no pueden correr en Windows y la cuenta no
tiene minutos de runner hosted (todo job histórico con `ubuntu-latest` aparece
con runner vacío y cero pasos), así que hoy ambos quedan **saltados con aviso
visible**:
- **Aderyn** publica binarios sólo para darwin/linux.
- **Slither** se instala con `uv`, pero no puede analizar este proyecto en
  Windows: `crytic-compile` sale 120 con el AST de Foundry y su ruta Hardhat
  exige un `build-info` que Hardhat 3 no produce aquí.

WSL 2 es la vía más barata para darle al runner un userland Linux de verdad.

## Precondiciones (verificadas el 2026-09-23)
- `HypervisorPresent=True`: la virtualización está disponible.
- `Y:` es un volumen **fijo, local y NVMe** con NTFS y ~184 GB libres: el sitio
  recomendado para la distro (nunca en un recurso de red).
- WSL **no está instalado**: `wsl --status` devuelve
  `Wsl/CallMsi/Install/REGDB_E_CLASSNOTREG` (feature sin registrar).
- Instalarlo exige **shell elevado** y **reinicio**.

## Instalación (PowerShell elevado, una vez)
```powershell
wsl --install --no-distribution      # habilita WSL + VirtualMachinePlatform
# reiniciar cuando lo pida
wsl --set-default-version 2
wsl --install -d Ubuntu --location Y:\wsl\Ubuntu
```
Si la versión de WSL no soporta `--location`, importar en su lugar:
```powershell
wsl --import Ubuntu Y:\wsl\Ubuntu <ruta-a-ubuntu-rootfs.tar.gz>
```

## Endurecimiento (dentro de la distro)
```bash
sudo adduser --gecos "" ci
sudo usermod -aG sudo ci
printf '[user]\ndefault=ci\n[boot]\nsystemd=false\n[interop]\nappendWindowsPath=false\n[automount]\noptions="metadata,umask=22,fmask=11"\n' | sudo tee /etc/wsl.conf
```
Después, desde Windows: `wsl --terminate Ubuntu`.
- `systemd=false`: sin gestor de servicios, nada mantiene la VM viva de fondo.
- `appendWindowsPath=false`: menos superficie de ataque y shells más rápidos.
- Sin GUI, sin Docker y sin paquetes extra: esta distro existe para dos CLI.

## Límites de recurso (lado Windows)
`%UserProfile%\.wslconfig` ya está preparado (8 GB, 4 vCPU, sin swap, VHDX
sparse, `autoMemoryReclaim=gradual`, `vmIdleTimeout=60000` y firewall activo):
la VM está acotada, devuelve la memoria ociosa y se apaga sola cuando no hay
nada corriendo, así que **no se queda residente 24/7**. Comprobable con
`wsl --shutdown` y el Administrador de tareas.

## Herramientas dentro de la distro

La distro Ubuntu está instalada en **`Y:\wsl\Ubuntu`** y el usuario `ci`
es el default. El archivo `/etc/wsl.conf` contiene:
```
[user]
default=ci
[boot]
systemd=false
[interop]
appendWindowsPath=false
```

### Python y Slither

El intérprete del venv es **Python 3.12** (uv-managed). La versión del sistema
(distro) es 3.14 y **no se usa**: slither 0.11.6 falla en 3.14 dentro de `main_impl`
con `UnboundLocalError: cannot access local variable 'sys'` (línea 844; 893 con
`--disable-color`), y lo peor: **el fallo sale 0**, por lo que un gate ingenuo
parece correcto mientras no se analiza nada.

Instalación actual:
```bash
# uv por usuario en ~/.local/bin (fuente oficial: https://astral.sh/uv)
# Instalador: curl -L https://astral.sh/uv/install.sh | sh
uv python install 3.12
uv venv --python 3.12 /home/ci/venvs/sec
uv pip install --python /home/ci/venvs/sec/bin/python slither-analyzer==0.11.6
```

El binario se enlaza en `/usr/local/bin` (como root, porque `/usr/local/bin`
requiere privilegios):
```bash
sudo ln -sf /home/ci/venvs/sec/bin/slither /usr/local/bin/slither
```

**Nota:** `slither-check-upgradeability` no forma parte del paquete
`slither-analyzer==0.11.6`; `command -v` falla tanto dentro como fuera del venv.
El gate de CI no lo usa (la seguridad de upgrades UUPS se cubre con
`@openzeppelin/upgrades-core`, ver nota de cobertura no mapeada más abajo).

**Por qué `--fail-high` no basta:** Slither 0.11.6 ignora `--fail-high`: un
finding HIGH sigue saliendo 0 (verificado con un contrato de prueba con reentrancy).
Por eso el veredicto viene de `scripts/security-slither-wsl.sh` parseando el
informe JSON y fallando en modo cerrado cuando no existe o no tiene la clave
`results.detectors`. El runbook debe decir esto porque es la razón de ser del
script.

**Cobertura no mapeada:** La seguridad de upgrades UUPS **no está cubierta** por
el gate de Slither. Se valida con OpenZeppelin
`@openzeppelin/upgrades-core` (el motor detrás de `hardhat-upgrades`). El gate
usa `scripts/security-slither-wsl.sh` como única fuente de verdad sobre cómo se
ejecuta el gate.

### Foundry y solc
Foundry se instaló con el `foundryup` oficial (versión **1.8.3**, coincide con
el pin de CI) y `solc 0.8.28` con `solc-select`:
```bash
curl -L https://foundry.paradigm.xyz | bash
~/.foundry/bin/foundryup --version 1.8.3
source ~/.profile
solc-select install 0.8.28
solc-select use 0.8.28
```
Ambos se enlazan en `/usr/local/bin`.

### Aderyn — instalación y resultado
Aderyn se instaló desde el tarball oficial `x86_64-unknown-linux-gnu` publicado
por Cyfrin, verificando su `.sha256` (el digest coincidió). Tras la instalación
y verificación, el resultado fue:

```
$ aderyn --highs-only -x test,mocks,node_modules,foundry
...
Ingesting 6 compiled files [solc : v0.8.28]
error: Fatal compiler bug!
...
```

**Conclusión:** Aderyn 0.6.8 sigue fallando con este proyecto por un bug
upstream al procesar los ASTs compilados. El gate de CI se mantiene saltado
y el bug debería reportarse upstream a Cyfrin/aderyn.

### Verificación de Slither
Invocación verificada (script `security-slither-wsl.sh` como fuente de verdad):
```bash
bash /mnt/y/cryptoduels/scripts/security-slither-wsl.sh /mnt/y/cryptoduels /tmp/_summary.md
# exit 0 — 5 non-HIGH findings (3 INFO, 2 MEDIUM)
# Escribe slither-results.json (relativo al dir contracts/) y resumen en stdout.
# Escribe el markdown en la ruta del step summary de GitHub.
```

### Rendimiento del montaje
Leer el repo por `/mnt/y` funciona correctamente a través del puente
9p/drvfs. Para corridas largas, clonar **dentro** de la distro
(`~/cryptoduels`) y ejecutar allí, dejando el montaje de Windows sólo
para recoger el informe generado.

## Cableado del CI
El gate de Slither corre a través de WSL en el runner Windows (ver
`.github/workflows/slither.yml`). El gate de Aderyn permanece saltado
por el bug upstream (ver `.github/workflows/aderyn.yml`).

Script principal: `scripts/security-slither-wsl.sh` — fuente de verdad
para cómo se ejecuta el gate. Recibe el path del repo (Linux) y opcionalmente
la ruta del step summary de GitHub.
