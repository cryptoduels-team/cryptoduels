<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# SBOM — <lanzamiento o despliegue>

Generado <AAAA-MM-DD> para <app/workspace @ versión>. Formato: CycloneDX 1.6
(JSON). Herramienta: `@cyclonedx/cdxgen` o `syft`, ejecutado por workspace.

## Workspaces

| Workspace | Administrador de paquetes | Lockfile | Artefacto SBOM |
|---|---|---|---|
| `apps/web` | pnpm | `pnpm-lock.yaml` | `sbom-web.cdx.json` |
| `apps/worker` | pnpm | `pnpm-lock.yaml` | `sbom-worker.cdx.json` |
| `packages/shared` | pnpm | `pnpm-lock.yaml` | `sbom-shared.cdx.json` |
| `contracts` | npm + solc | `contracts/package-lock.json` | `sbom-contracts.cdx.json` |

## Generación

```bash
npx -y @cyclonedx/cdxgen -o sbom-web.cdx.json apps/web
npx -y @cyclonedx/cdxgen -o sbom-worker.cdx.json apps/worker
```

Para contratos, incluir componentes del compilador y toolchain (solc, hardhat,
forge): la cadena de suministro de la construcción importa tanto como las
dependencias de ejecución.

## Revisión de procedencia

| Verificación | Frecuencia | Evidencia |
|---|---|---|
| Cada dependencia directa tiene una fuente publicada (campo de repo en el registro verificado) | Al ingreso + trimestral | enlace en `docs/dependencies.md` |
| Integridad del lockfile (sin deps `file:`/tarball git fuera de la política) | En cada PR | hook de dependencia-watch en CI |
| Escaneo de vulnerabilidades conocidas (npm audit / OSV) | CI diario | reporte de escaneo adjunto al PR si rojo |
| Política de licencias aceptable para la postura de este repositorio | Al ingreso | ADR de admisión |
| Verificación de mantenedor/bus-factor en deps adyacentes a fondos | Trimestral | notas en `docs/dependencies.md` |

## Inventario de componentes (resumen)

| Componente | Versión | Licencia | Origen | Directa/transitiva | Notas |
|---|---|---|---|---|---|
| <nombre> | <ver> | <spdx> | <URL del registro> | <D/T> | <¿adyacente a fondos? ¿versionado fijo?> |

Mantener la lista completa legible por máquina en el `.cdx.json` adjunto; esta
tabla solo rastrea componentes que un humano revisó o que tocan fondos, cadena o
autenticación.

## Atestación

- Construido por: <URL de ejecución de CI o persona>
- Revisado por: <nombre> — fecha: <AAAA-MM-DD>
- Distribución: adjuntar SBOM a los artefactos de lanzamiento; retener durante
  el período de gestión de vulnerabilidades del CRA.