# Task: Secret Scan CI gate — never ran (14 s install error, not a scan)

## Hallazgo

El gate de escaneo de secretos en CI **nunca se ejecutó**. La workflow utilizaba
`gitleaks/gitleaks-action` que pedía descargar el asset
`gitleaks_8.24.3_windows_x64.tar.gz` — un asset que **no existe** (la release de
gitleaks publica `.zip` para Windows, no `.tar.gz`). El job fallaba después de
~14 s con `could not install gitleaks ... Unexpected HTTP response: 404`
**antes** de escanear nada. Por lo tanto, cada "Secret Scan" en rojo en la
historia de este repositorio es ese error de instalación, no un hallazgo real.

## Auditoría del repositorio

Se ejecutó gitleaks 8.30.1 de forma real sobre la historia completa:

- **1753 commits, 65,93 MB, ~2,5 s** de escaneo.
- **30 hallazgos**, **todos son fixtures deliberados**:
  - **24** son claves deterministas de desarrollo de Hardhat/Anvil y valores hex
    repetidos en tests y fixtures.
  - Los **6 restantes** están en los tests del propio guardián de secretos y en
    documentación de red-team, con comentarios del tipo `fixture: formato público
    documentado por el proveedor`.
- **Sin secretos reales.**

Nota metodológica: el primer análisis fue circular porque el reporte se generó
con `--redact` y el campo `Secret` es literalmente `REDACTED`; hubo que repetir
el escaneo sin redactar para clasificar los hallazgos correctamente.

## Arreglo

1. **Workflow reescrito** — se reemplaza `gitleaks/gitleaks-action` por un
   instalación directa de la CLI oficial:
   - Se descarga `gitleaks_<version>_windows_x64.zip` (la extensión correcta).
   - Se fija la versión a `8.30.1` y se verifica contra el SHA256 del checksum
     publicado en la release.
   - Se ejecuta en `shell: powershell` (el runner self-hosted de Windows no tiene
     `pwsh`, solo Windows PowerShell 5.1).
   - Checkout con `fetch-depth: 0` y `persist-credentials: false`.
2. **`.gitleaks.toml`** (no modificado en este PR) — contiene allowlists por valor
   y por ruta, sin literales de claves (para no disparar el propio hook de
   TruffleHog).
3. Se añade `gitleaks.sarif` a `.gitignore` y se elimina el permiso
   `pull-requests: write` que ya no es necesario.

## Verificación

- **Historia completa** → `no leaks found`, exit 0.
- **Control negativo** (clave AWS y GitHub PAT realistas inyectados en memoria)
  → `leaks found: 1`, exit 1.
- Scanner version 8.30.1, digest verificado contra el checksums file del release.
- Los directorios exentos (`.opencode/`, `.claude/`) ya no existen en el árbol
  (historia únicamente).

## Pendiente

- Confirmar el verde del workflow en el CI del PR de este branch.
- Considerar un escaneo equivalente en un hook de `pre-push` para cobertura local
  idéntica.

## Files changed

- `.github/workflows/secret-scan.yml` — reescrito completo (ver workflow nuevo).
- `.gitignore` — añadida línea `gitleaks.sarif` bajo `# Security scan reports`.
- `.gitleaks.toml` — no modificado (ya estaba corregido por el parent).