# WSL 2 en el runner de CI — instalación, endurecimiento y límites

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
El distro está externamente gestionado (PEP 668), por lo que **nunca se ejecuta
`pip install` a nivel global**. Se usa un venv:
```bash
python3 -m venv /home/ci/venvs/sec
source /home/ci/venvs/sec/bin/activate
pip install slither-analyzer==0.11.6
```
El binario se enlaza en `/usr/local/bin` para que sea visible en PATH:
```bash
sudo ln -sf /home/ci/venvs/sec/bin/slither /usr/local/bin/slither
sudo ln -sf /home/ci/venvs/sec/bin/slither-check-upgradeability /usr/local/bin/slither-check-upgradeability
```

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
Invocación verificada y resultado:
```bash
cd /mnt/y/cryptoduels/contracts
slither . --filter-paths "node_modules|test" --fail-high --json slither-results.json
# exit 0 — 42 contracts analysed, 100 detectors, 5 non-HIGH findings
```

### Rendimiento del montaje
Leer el repo por `/mnt/y` funciona correctamente a través del puente
9p/drvfs. Para corridas largas, clonar **dentro** de la distro
(`~/cryptoduels`) y ejecutar allí, dejando el montaje de Windows sólo
para recoger el informe generado.

## Cableado del CI
El gate de Slither ahora corre a través de WSL en el runner Windows (ver
`.github/workflows/slither.yml`). El gate de Aderyn permanece saltado
por el bug upstream (ver `.github/workflows/aderyn.yml`).

Invocación de WSL en el workflow (PowerShell):
```yaml
      - name: Run Slither (Linux userland via WSL)
        if: runner.os == 'Windows'
        shell: pwsh
        run: |
          wsl -d Ubuntu -- bash -lc 'cd /mnt/y/cryptoduels/contracts && slither . --filter-paths "node_modules|test" --fail-high --json slither-results.json'
```