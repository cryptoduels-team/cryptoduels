# Infrastructure as Code (IaC) SDK — `.railway/railway.ts`

Verificado: 2026-12-01. Fuentes: [IaC docs](https://docs.railway.com/infrastructure-as-code),
[IaC reference](https://docs.railway.com/infrastructure-as-code/reference),
[CLI config](https://docs.railway.com/cli/config).

## 1. Estado: Config as Code está deprecado

| Sistema | Alcance | Archivo | Estado |
|---|---|---|---|
| Config as Code | Un deploy de un servicio | `railway.json` / `railway.toml` | **Deprecated** |
| IaC (TypeScript) | Proyecto/entorno completo | `.railway/railway.ts` | **Generally available** |
| IaC (Python / Go) | Mismo grafo, autoría en py/go | `.railway/railway.py` / `.go` | Beta |

Restricciones documentadas que cambian el procedimiento:

- Los servicios nuevos **no** pueden optar a Config as Code. Los archivos existentes
  **dejan de leerse el 2027-01-01** (hard cutoff).
- Un servicio **no puede** estar gestionado por los dos sistemas a la vez;
  `railway config plan` aborta indicando qué servicio migrar.
- **Un solo archivo de autoría por entorno.** No conviven `.ts` y `.py` en `.railway/`.
  El CLI busca el `.railway/railway.ts` más cercano subiendo por los directorios
  padres, así que en un monorepo puede correrse desde la raíz o desde un directorio anidado.
- **Railway NO lee `.railway/` durante un deploy.** El archivo se aplica con el CLI
  (`railway config apply`) o con la GitHub Action `railwayapp/config@v1`. Un `git push`
  no propaga cambios de infraestructura: es la diferencia operativa clave frente a
  Config as Code.

## 2. Comandos

| Comando | Para qué |
|---|---|
| `railway config init` | Crea `.railway/README.md` + `.railway/railway.ts` (TS por defecto) |
| `railway config pull` | Importa la config actual del proyecto linkeado al archivo de autoría |
| `railway config plan` | Preview sin aplicar (solo lectura) |
| `railway config apply` | Plan + apply con confirmación interactiva |
| `railway config migrate` | Flujo guiado `railway.json`/`railway.toml` → IaC (Oct 16 2026) |
| `railway config migrate --apply` | Escribe el archivo **sin** cambiar los servicios de sistema |
| `railway config migrate cutover` | Cambia los servicios a IaC (avisa de redeploys); guarda los paths previos |
| `railway config migrate status` / `undo` | Estado por servicio / revertir a los paths previos |
| `railway config partials` | Listar, liberar o transferir ownership de un partial |
| `railway upgrade` | Actualizar el CLI (necesario para features nuevas) |

Flags que importan en CI:

| Flag | Efecto |
|---|---|
| `plan --detailed-exit-code` | exit `0` = sin cambios, `2` = cambios pendientes → gate de drift |
| `plan --json` | Salida machine-readable |
| `plan --out railway-plan.json` | Persiste el change set para aplicarlo tal cual |
| `plan --show-values` | Imprime valores de variables (por defecto salen como `«hidden»`) |
| `apply --yes` | No interactivo |
| `apply --yes --confirm-destructive` | Obligatorio en no interactivo cuando el plan borra recursos |
| `apply --plan <file>` | Aplica el plan guardado; falla si `configEtag` o el árbol `.railway/` derivaron |

`apply` re-planifica justo antes de aplicar y rechaza el cambio si el entorno se movió
(apply concurrente o edición por dashboard): la respuesta correcta es re-planificar, no insistir.

## 3. DSL (TypeScript, GA)

```ts
import { defineRailway, project, service, github, preserve } from "railway/iac";

export default defineRailway((ctx) => {
  const prod = ctx.environment === "production";        // plan | apply en ctx.command
  const worker = service("worker", {
    source: github("owner/repo", { branch: "main" }),
    build: "pnpm --filter worker build",
    start: "node dist/index.js",
    healthcheck: "/healthz",
    healthcheckTimeout: 60,
    preDeploy: "node scripts/migrate.js",               // falla ⇒ no hay deploy
    replicas: prod ? { "us-west2": 2 } : 1,
    env: { REDIS_URL: cache.env.REDIS_URL, OPERATOR_PRIVATE_KEY: preserve() },
  });
  return project("CryptoDuels", { resources: [worker] });
});
```

Superficie documentada en la reference (lo que puedes afirmar sin inventar):
`service(name, config)` con `source` (`github()`, `image()`, `autoUpdates`), `build`,
`start`, `healthcheck`, `healthcheckTimeout`, `preDeploy`, `replicas` (número o mapa
por región), `tracing { enabled, autoInstrumentation }`, `env`, `domains`,
`volumeMounts`; más `postgres()`, `redis()`, `mysql()`, `mongo()`, `volume()`,
`bucket()`, `group()`, `preserve()` y `ctx.shared.NAME` (compila a `${{shared.NAME}}`).

`preserve()` significa "mantén el valor que ya está en Railway": es lo que usa
`railway config pull` para los secretos y lo que hace que el archivo nunca contenga
el valor. Se puede forzar el volcado literal de variables no selladas con
`config pull --include-variables` (el CLI avisa que descifra secretos: **no hacerlo
en este repo**).

**Caveat de drift documental:** la reference de IaC no documenta `watchPatterns`,
`drainingSeconds`, `restartPolicyType`, `sleepApplication` ni `multiRegionConfig`
en el shape de `defineRailway()` (el multi-región se expresa con `replicas`).
Son claves que el `.railway/railway.ts` de este repo sí usa; verifica con
`railway config plan`, no asumas que el apply las honra.

## 4. Partials (multi-repo / monorepo por slices)

```ts
export const partial = "worker";
```

- Con un solo repo que contiene todos los servicios: **un** archivo, sin partial.
- Con un archivo por repo/slice: **cada** archivo exporta un nombre estable y el CLI
  registra qué partial posee cada recurso.
- No se mezclan las dos formas: en cuanto un partial del entorno tiene nombre, todos
  los archivos que apuntan a ese entorno deben exportar uno.
- Omitting a resource only deletes it if your partial owns it.
- Renombrar el export no transfiere ownership: usar `railway config partials`.

Este repo declara `export const partial = "worker"` en `.railway/railway.ts` (slice del
worker; `apps/web` vive en Vercel y queda fuera de este proyecto de Railway).

## 5. Gate de drift en CI

Ya existe en el repo, y es el gate que se ejecuta:

```bash
node scripts/check-railway-iac.mjs   # .github/workflows/hooks.yml
```

Comprueba, por regex sobre `.railway/railway.ts`: `drainingSeconds >= 20`,
`restartPolicyType: "ALWAYS"`, que el `healthcheck` apunte a una ruta real de
`apps/worker`, que `watchPatterns` cubra `apps/worker`, y el gate de build del motor.

Opción nativa (no adoptada aún, sin workflow que la use): `railwayapp/config@v1`
con plan en PR y apply al merge, o `railway config plan --detailed-exit-code`
usando un **project token** en `RAILWAY_TOKEN`. Un project token está scoped a un
entorno, que es exactamente el nivel de privilegio que necesita el gate.