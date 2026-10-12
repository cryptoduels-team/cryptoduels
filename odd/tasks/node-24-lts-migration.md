# Feature: Migración a Node 24 LTS (fuente única de verdad)

**Creado:** 2026-10-12 · **Rama:** `main` (flujo autorizado; WARN de rama declarado)
**Origen:** decisión del director — "Quiero node 24, no 22".

## Estado oficial verificado (nodejs.org, 2026-10-12)

| Versión | Estado | Fin de soporte |
|---|---|---|
| **v24.21.0 "Krypton"** | **LTS** (desde 2025-10-28) | **2028-04-30** |
| v22.23.3 "Jod" | LTS anterior, en maintenance desde 2025-10-21 | 2027-04-30 |
| v26.11.1 | **Current** (no LTS todavía) | — |
| v25.9.0 | **EOL** (2026-06-01) | — |

Conclusión: **Node 24 es la elección correcta** — es el LTS vigente con el ciclo de vida más
largo (hasta abril 2028) y es lo que **Vercel ya ejecuta** (24.x), así que elimina un drift
real entre entornos. Node 26 no es LTS todavía; Node 22 muere un año antes.

## Estado actual del repo (medido)

- `engines: {"node": ">=22"}` en `package.json` (root), `apps/web` y `apps/worker`
  (ausente en `packages/shared` y `contracts`).
- **16 workflows** declaran Node, con **dos formatos distintos** para el mismo valor:
  `node-version: '22'` (10) y `node-version: 22` (8, contando el matrix de `bdd.yml`).
- **Sin `.nvmrc`**, sin `.node-version`, sin `mise.toml`.
- Sin `engine-strict` en `.npmrc` (pnpm avisa, no bloquea).
- Drift detectado: **Vercel 24.x** vs CI/Railway/local 22.

## Decisiones de diseño

1. **`engines.node` = `"24.x"`** (no `">=24"`): fija la major y garantiza que CI, local,
   Railway y Vercel resuelvan la MISMA línea. Un rango abierto permitiría que un entorno
   saltara a 25/26 sin que nadie lo decidiera — para producción el determinismo manda.
2. **`node-version-file: 'package.json'` en todos los workflows** en lugar de repetir
   `node-version: '24'` 18 veces: `engines.node` queda como **fuente única de verdad**, y
   el próximo cambio de versión es una línea, no 18. setup-node 7.1.0 lo soporta (y ese
   soporte es parte de por qué acabamos de mergear ese bump).
3. **Eliminar el matrix de una sola entrada** en `bdd.yml` (`node-version: [22]`): un matrix
   de un solo valor no aporta información y su único efecto es duplicar el nombre del
   artefacto (`html-node${{ matrix.node-version }}`). La propia guía del repo dice que un
   matrix solo se justifica cuando aporta.
4. **Verificación con Node 24 real, no declarativa**: descargar el binario oficial
   `v24.21.0-win-x64`, ponerlo en el PATH y ejecutar la suite. Declarar la migración sin
   haberla ejecutado sería exactamente el fallo que esta sesión ya cazó dos veces.

## Archivos afectados

- `package.json`, `apps/web/package.json`, `apps/worker/package.json` — `engines.node`.
- `.github/workflows/*.yml` (16 archivos) — `node-version` → `node-version-file`.
- `bdd.yml` — además, eliminar el matrix y su interpolación en el nombre del artefacto.
- Documentación de la versión requerida (README raíz si declara requisitos).

## Casos cubiertos (por riesgo)

| R | Caso | Esperado |
|---|---|---|
| Alto | La suite completa passa en Node 24 (no solo "debería") | verificado con el binario real |
| Alto | CI resuelve Node desde `engines` sin ambigüedad | `node-version-file` + `24.x` |
| Medio | Workflow con matrix de un solo valor | eliminado (sin pérdida de cobertura) |
| Medio | Vercel/Railway alineados con CI | los tres resuelven 24.x desde `engines` |
| Bajo | Formato homogéneo en los workflows | un único mecanismo |

## Fuera de alcance

- Subir a Node 26 (no es LTS; cuando lo sea, es un cambio de una línea).
- Adoptar `mise.toml` (lo trae setup-node 7.1.0, pero el repo no usa Mise salvo en Railway).
- Actualizar el Node local del director (paso manual, documentado).

## Estado

- [x] `engines` a `24.x` en los 3 package.json
- [x] Workflows a `node-version-file`
- [x] `bdd.yml` sin matrix
- [x] Verificación con el binario oficial de Node 24

## Defectos encontrados al verificar (corregidos)

1. **El gate local de tests bloqueaba el push de este mismo commit**: `execFileSync` mataba el
   proceso del worker al superar su `maxBuffer` por defecto (1 MiB) — el worker emite miles de
   líneas JSON. Un hijo muerto se leía como test fallido. Subido a 64 MiB y verificado: el gate
   pasa ahora (45.8 s) donde antes fallaba.
2. **Cuatro nombres de paso seguían diciendo «Setup Node 22»** mientras el workflow resuelve
   Node 24 desde `package.json`. Corregidos: una etiqueta que contradice el comportamiento
   engaña a quien lee los logs.
3. Los advisories sobre los artefactos de `bdd.yml` **no eran un defecto**: los cuatro shards
   corren dentro del MISMO job (`for i in 1 2 3 4`), así que los nombres `html`, `json` y
   `junit` no colisionan.

## Cómo se hace cumplir realmente (medido)

Se probaron los tres mecanismos declarativos y **ninguno** impone la versión del runtime:

| Mecanismo | Resultado medido |
|---|---|
| `engine-strict=true` en `.npmrc` | **ignorado**: pnpm 11+ lee settings solo de `pnpm-workspace.yaml` |
| `engineStrict: true` en `pnpm-workspace.yaml` | aceptado, pero con Node 22 `pnpm install` y `pnpm exec` **pasan sin error** — solo protege la compatibilidad de DEPENDENCIAS |
| `useNodeVersion: 24.x` | **rechazado** por pnpm 12 (`ERR_PNPM_UNRECOGNIZED_WORKSPACE_SETTINGS`) |
| `nodeVersion: 24.x` | aceptado por pnpm 12 pero **sin efecto**: `pnpm exec node --version` y `pnpm run` siguen usando el Node del sistema |

**Lo que sí funciona** (comando oficial de pnpm):

```bash
pnpm env use --global 24
```

Descarga node 24.21.0 al almacén de pnpm y ejecuta **todos** los scripts con esa versión, sin
tocar el Node del sistema. Verificado: `pnpm exec node --version` → `v24.21.0` y
`pnpm --filter @cryptoduels/shared exec node --version` → `v24.21.0`. Es reversible con
`pnpm env remove --global 24`. Documentado en el README.

Para lo que se ejecute FUERA de pnpm (`node`, `npx`): `fnm install 24 && fnm default 24`
(fnm y Volta ya están instalados en la máquina).

- [x] Documentación — README.md no tiene sección de requisitos (solo menciona "Node.js" en el stack); AGENTS.md no menciona versión de Node en ninguna parte. No se modifica ningún documento.

## Verificación real (orquestador, binario oficial)

Ejecutada con `node-v24.21.0-win-x64` en el PATH (`node --version` → v24.21.0):

| Paquete | Resultado |
|---|---|
| packages/shared | 504 tests ✓ |
| apps/web | 2 146 tests ✓ |
| apps/worker | 2 842 tests (+4 skipped) ✓ |
| contracts | 578 passing, estable e idéntico con Node 22 ✓ |

El conteo de contratos (578) es el mismo en ambos nodos: la migración no salta ni pierde tests. Además: actionlint limpio, 16 workflows con node-version-file, cero node-version sueltas, bdd.yml sin matrix.

**Observación abierta**: en una medición anterior de este mismo turno leí 587 en contratos; el árbol tenía tests parametrizados (deploy-config.test.ts itera sobre OFFICIAL_VRF_COORDINATORS), así que la cardinalidad depende de datos de configuración. No se ha identificado el commit exacto del delta y queda anotado.
