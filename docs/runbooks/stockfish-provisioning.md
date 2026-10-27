# Runbook: Stockfish engine provisioning

> **Clase: R (recetario)**

Severidad: SEV3 (infrastructural) — la detección de motores está desactivada por
defecto (`ENGINE_DETECTION_ENABLED=false`).  Un fallo de provision no bloquea
duelos ni el startup del worker.

Audiencia: ingeniería de infraestructura y QA que despliegue o mantenga el worker.
Ejecutable a las 3am: cada paso tiene un resultado esperado.

## ¿Qué se fija (pin) y dónde

| Campo | Valor actual |
|-------|-------------|
| Version | 19 |
| Tag | `sf_19` |
| Binary | `stockfish-linux-x86-64-universal` |
| SHA-256 | `9defc0d4e55d49c65a6d042f3e571a39fcea499ade6dbe741b53b8c65e03611f` |
| Manifest | `apps/worker/stockfish.manifest.json` |
| Build script | `scripts/verify-stockfish.mjs` |
| Nixpacks phase | `phases.stockfish-provision` → instala en `/app/bin/stockfish` |
| Runtime env | `STOCKFISH_PATH` (set by operator, points to the provisioned path) |

### Fuentes oficiales (URLs verificadas)

- Release page: `https://github.com/official-stockfish/Stockfish/releases/tag/sf_19`
- Asset download: `https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-linux-x86-64-universal.tar.gz`
- Release API (SHA-256 via `assets[].digest`): `https://api.github.com/repos/official-stockfish/Stockfish/releases/latest`

El SHA-256 se verificó descargando el tarball y ejecutando `sha256sum` contra el
valor del campo `digest` de la API de GitHub. Coincide:
`9defc0d4e55d49c65a6d042f3e571a39fcea499ade6dbe741b53b8c65e03611f`.

### ¿Por qué "universal"?

Stockfish 19 consolida todos los builds x86-64 en un solo binary "universal"
que cubre AVX2, BMI2 y SSE4.1.  No hay builds separados de AVX2/BMI2 ni de
SSE4.1.  Esto elimina el problema de elegir el variant equivocado: el binary
universal funciona en cualquier CPU x86-64.

## Cómo se provisiona

### Build time (Nixpacks)

El worker se construye con Nixpacks en Railway (`.railway/railway.ts` →
`build.buildCommand: "pnpm turbo build --filter worker"`).  El archivo
`nixpacks.toml` añade una fase `stockfish-provision` que:

1. Ejecuta `scripts/verify-stockfish.mjs --install /app/bin/stockfish`.
2. El script descarga el tarball desde la URL oficial.
3. Compara SHA-256 contra el manifest comprometido (`stockfish.manifest.json`).
4. Extrae y copia el binary a `/app/bin/stockfish`.
5. **Falla el build** (exit ≠ 0) si cualquier paso falla.

Los artefactos creados en la fase de build **sí sobreviven** al runtime: Nixpacks
genera un Dockerfile OCI donde los side-effects de los shell commands (escribir
files) se reflejan en las capas de la imagen y están disponibles cuando se
ejecuta el `start` command.

> Nixpacks docs ("How it Works"): *"Run shell commands"* y *"Add assets to the
> image"* — source: `https://nixpacks.com/docs/how-it-works`

### Runtime (probe + UCI handshake)

Al inicio, `bootstrap-chess.ts` (o el punto de composición donde se decide si
habilitar la detección):

1. Lee `STOCKFISH_PATH` del env.
2. Llama a `probeStockfish(path)` → lee `/proc/cpuinfo`, selecciona variant,
   verifica UCI con spawnSync (timeout 2 s, bounded output).
3. Si `usable === true` → log info + habilita detección.
4. Si `usable === false` → log **una sola vez** structured warning con la razón,
   **nunca retry en loop**, **nunca bloquea startup**.

## Confirmar en producción que el motor está saludable

1. Verificar que `STOCKFISH_PATH` apunta a `/app/bin/stockfish`:
   ```bash
   kubectl exec <worker-pod> -- env | grep STOCKFISH
   # o en Railway: Railway dashboard → Variables del servicio
   ```
2. Verificar el binary en el runtime:
   ```bash
   /app/bin/stockfish --version
   # Debe imprimir "Stockfish 19"
   ```
3. Verificar UCI handshake:
   ```bash
   echo "uci" | /app/bin/stockfish
   # Debe incluir "uciok"
   ```
4. Verificar logs del worker al boot:
   - Línea de info: `engine:detection_enabled` con variant y reason.
   - Línea de warn: `engine:detection_disabled` si el binary es inválido.

## Qué pasa cuando falta

- Si el binary no existe o no responde UCI: la detección se queda en OFF.
- El worker inicia sin errores, sin duels perdidos, sin crash.
- El log de boot muestra un warning estructurado con la razón:
  `engine:detection_disabled { reason: "Binary does not speak UCI" }`.
- El build script falla si el SHA-256 no coincide → **nada se despliega** con
  un binary corrupto o substituido.

## Cómo actualizar la versión (upgrade)

### Paso a paso

1. **Leer la nueva release** en las fuentes oficiales:
   ```bash
   curl -s https://api.github.com/repos/official-stockfish/Stockfish/releases/latest | \
     node -e "const d=JSON.parse(require('fs').readFileSync('/dev/stdin','utf8'));
              console.log(d.tag_name, d.assets.find(a=>a.name.includes('linux-x86-64'))?.name)"
   ```
2. **Actualizar el manifest** (`apps/worker/stockfish.manifest.json`):
   - Cambiar `version`, `tag`, `downloadUrl`, `assetName`.
   - **Copiar el SHA-256 del campo `digest`** de la API de GitHub (nunca inventar).
3. **Verificar el SHA-256** descargando manualmente:
   ```bash
   curl -L "NUEVA_URL" -o /tmp/stockfish.tar.gz
   sha256sum /tmp/stockfish.tar.gz  # debe coincidir con manifest
   rm /tmp/stockfish.tar.gz
   ```
4. **Commit** el manifest actualizado.
5. **Desplegar** — el build en Railway fallará si el hash no coincide.

### Regla de oro

**NUNCA editar un hash a mano.** El hash viene de la fuente oficial (GitHub API
`digest` field) y se verifica descargando y ejecutando `sha256sum`.

## Rollback

Si un deploy introduce un binary que falla UCI:

1. El build pasa (el hash es correcto) pero el probe de runtime falla.
2. Detección queda OFF (seguro).
3. **Rollback**: revertir el commit del manifest y hacer deploy de nuevo.
4. El nuevo build reinstala el binary anterior verificado.

## Calibración de thresholds (gap de conocimiento)

Los thresholds de detección (`ENGINE_STD_CPL_THRESHOLD`, `ENGINE_CV_THRESHOLD`)
están marcados como "calibration-pending".  Necesitan datos reales de juegos
humanos para calibrar los valores actuales (80 stdCPL, 60 cv).  Hasta que se
completan:

- El sistema de detección está OFF por defecto.
- Los thresholds se calibran con datos de producción y luego se actualiza
  `env-schema.ts`.

## Referencias

- Manifest: `apps/worker/stockfish.manifest.json`
- Build script: `scripts/verify-stockfish.mjs`
- Runtime probe: `apps/worker/src/chess/stockfish-provisioning.ts`
- Wiring: `apps/worker/src/chess/engine-detection-wiring.ts`
- Nixpacks docs: `https://nixpacks.com/docs/how-it-works`
- Stockfish release: `https://github.com/official-stockfish/Stockfish/releases/tag/sf_19`
- Nixpacks toml: `nixpacks.toml`

- Última prueba: — (sin prueba registrada; el próximo upgrade de versión con
  `DRY_RUN`/build en rama cuenta como prueba).