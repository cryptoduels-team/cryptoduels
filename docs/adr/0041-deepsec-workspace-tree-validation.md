# El workspace de scanning acota sus overrides y su árbol pasa por el gate del repo

`.deepsec/` tiene su propio lockfile y sus propios overrides de supply chain; los selectores que existen para acotar un rango vulnerable deben acotar la major afectada, y un gate del repo debe leer ese árbol, porque hoy ningún job lo hace.

> **Estado: propuesta.** La decisión D2 depende de un gate que aún no existe; queda firmada cuando el director lo materialice y mergee.

## Contexto

- `.deepsec/` es un workspace de pnpm **independiente**: `pnpm install` se corre dentro del directorio (`.deepsec/README.md:11`) y el árbol vive en `.deepsec/pnpm-lock.yaml`. La pertenencia la declara `.deepsec/pnpm-workspace.yaml:1` (`packages: []`) junto a su propio `.deepsec/package.json:8` (`packageManager`) — el campo `workspaces` de ese `package.json` (`.deepsec/package.json:7`) lo ignora pnpm, así que no es la fuente. Ningún fichero de `.github/` lo menciona: **no hay gate que valide ese árbol**.
- Sus overrides (`.deepsec/package.json:11-22`) dejan la major abierta por dos vías distintas:
  - **Suelo abierto** — `tar: ">=8.0.2"` (`.deepsec/package.json:14`), y también `hono`, `brace-expansion`, `body-parser`, `ip-address`, `fast-uri`, `minimatch`: un `>=X` sin techo no acota la major; un consumidor futuro que pida la major siguiente la resuelve sin aviso. `tar` además fuerza una major 8.x fuera de la línea que deepsec declara sobre `tar`, un acoplamiento que nadie re-verifica.
  - **Techo en la major actual** — `"cross-spawn@>=7.1.0 <8": "^7.1.2"` (`.deepsec/package.json:21`). El advisory que justificaba ese suelo se parcheó en 7.1.0 (`pnpm-workspace.yaml:167-170`), así que el riesgo del `<8` no es el parche de hoy: es la **reaparición** de un advisory futuro en cross-spawn 8.x, que el selector no cubre y nada avisa.
- No es un workspace de producto: es una herramienta que corre `pnpm install` y escanea el repo. Un paquete comprometido ahí no llega a producción, pero ejecuta con las credenciales de la máquina que firma y despliega.
- El patrón correcto ya está escrito para el otro workspace: cada override del root lleva el advisory que lo justifica en el comentario (`pnpm-workspace.yaml:166-170`).
- Visto en el PR #1814: `.deepsec/package.json:21` sobrevivió dos rondas de review como residual INFO precisamente porque no hay mecanismo que lo cierre.

## Decisión

**D1 — Techo en la major afectada; los suelos de línea-parche se quedan.** Los overrides que existen para **acotar un rango vulnerable** (selector range, p.ej. `cross-spawn@>=7.1.0 <8`) llevan techo en la major afectada; si el advisory reaparece en la major siguiente, se añade otra entrada para esa major en vez de ensanchar el techo. Los **floors de línea-parche** (`>=X.Y.Z` sobre una versión-fix, como `zod: ">=4.6.6"`) son válidos tal como opera hoy el root workspace (`pnpm-workspace.yaml:57`, `:99`): acotan por debajo de la versión parchada y no pretenden cerrar la major.

**D2 — El árbol de `.deepsec` lo lee el gate del repo, no la cabeza de quien instala.** Un job corre `pnpm install --frozen-lockfile` y la auditoría de dependencias dentro de `.deepsec/`, en cada PR que toque `.deepsec/**` o `pnpm-workspace.yaml`, más un disparo programado semanal. Lo materializa el orquestador/director (`scripts/check-deepsec-tree.mjs` o job de CI): el curador de conocimiento no escribe gates.

**D3 — Un override caduca con su advisory.** Cada entrada nombra el advisory en el comentario. La caducidad con advisory ya opera en el root, pero sobre el objeto distinto: `.audit-allowlist.json` (revisión a 90 días tras `reviewDate`) y `audit.ignorePrune: true` rigen los *ignores* de `pnpm audit`, no entradas de `pnpm.overrides` (`pnpm-workspace.yaml:206-215`). Extender la caducidad a overrides es maquinaria nueva que el gate de D2 materializa — el precedente es de política, no de mecanismo ya operante.

## Consecuencias

- **Positiva (cuando D2 exista)**: el re-float silencioso deja de depender de que alguien lea `.deepsec/package.json` en el review; el árbol de scanning entra en el mismo régimen de evidencia que el del root, y el coste es un job sobre un directorio pequeño.
- **Negativa**: un job más en CI y un `.deepsec` que hay que mantener instalable (hoy es un `pnpm install` manual). D1 puede requerir tocar el techo cuando una dependencia salte de major.
- **Compensación**: se acepta mantener los selectores a mano —acotados y caducables— en vez de delegar en un `pnpm audit` que nadie ejecuta; la auditoría automática se limita a detectar, no a decidir el rango.
- **Riesgo residual**: una major futura (9.x) con su propio advisory no está cubierta hasta que se escriba su entrada; el job programado de D2 es lo que la vigilaría, y hoy ese job no existe.

## Alternativas consideradas

- **Sacar `.deepsec/` del repo** (instalarlo fuera, en la máquina de quien escanea): borra la ruta de raíz, pero pierde la configuración y los matchers versionados que el equipo hereda (`.deepsec/README.md:1-6`). Rechazada por ahora; es la salida si el gate resulta caro.
- **Meter `.deepsec` en el workspace raíz** (un solo lockfile, hereda gate y overrides): arrastra `deepsec` y el SDK MCP a la instalación de la app y al deploy, por una herramienta de desarrollo. Rechazada.
- **Dejar los selectores como están y confiar en la revisión**: es exactamente lo que falló dos rondas seguidas en el PR #1814. Rechazada.

## PER — Path Erasure Rate

- **Rutas borradas**: *pendiente de materialización* — este ADR no ha aplicado ningún borrado. Cuando el job de D2 exista, el árbol de `.deepsec` entra en el régimen de evidencia del root y una resolución vulnerable no mergea sin que CI la vea. Mientras no exista, la ruta del re-float silencioso sigue abierta.
- **Rutas restringidas**: `.deepsec/` conserva su lockfile separado —no hay resolución cruzada con el del root— y D1 reduce la superficie de selector (techo en la major afectada) sin tocar el lockfile del producto; la lectura del árbol queda delegada al job de D2, también pendiente.
- **Residual monitorizado**: *pendiente de materialización*. Una major futura con advisory nuevo quedaría vigilada por el job programado semanal de D2. Mientras ese job no exista, **el residual está sin monitoreo, y esa es la deuda que este ADR fija**. `check-adr-per.mjs` valida que estas viñetas existan y no estén vacías, no que sean ciertas: la verdad la firma quien materialice D2.
- **Invariantes intactas**: no toca las invariantes contables del vault ni `packages/shared` (ADR-0030) — el workspace de scanning no firma transacciones ni comparte árbol de dependencias con el producto.
