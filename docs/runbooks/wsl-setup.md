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
```bash
sudo apt-get update && sudo apt-get install -y curl python3 python3-pip
pip install slither-analyzer==0.11.6
npm i -g @cyfrin/aderyn@0.6.8
```

## Cableado del CI (cuando WSL exista)
Hoy los workflows se saltan fuera de Linux. Con WSL disponible, el hueco se
sustituye por un paso de Windows que ejecuta la herramienta dentro de la
distro, conservando la rama Linux para un runner futuro:
```yaml
      - name: Run Aderyn (via WSL)
        if: runner.os == 'Windows'
        shell: pwsh
        run: wsl -d Ubuntu -- bash -lc 'cd /mnt/y/cryptoduels/contracts && aderyn --highs-only -x test,mocks,node_modules,foundry --output aderyn-results.json'
```
Rendimiento: leer el repo por `/mnt/y` pasa por el puente 9p/drvfs. Para
corridas pesadas, clonar **dentro** de la distro (`~/cryptoduels`) y ejecutar
ahí, dejando el montaje de Windows sólo para recoger el informe.