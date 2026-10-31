# Implementar el diseño de `cryptoduels-master.pen` sin copiar a ojo

Esta nota responde a una pregunta concreta: cómo se pasa un `.pen` a código de forma
**verificable**, y qué estamos haciendo mal hoy. Todo lo que sigue está comprobado
ejecutándolo contra `design/cryptoduels-master.pen` en este repo, o citado de la
documentación del proveedor.

## 1. Qué falló

La migración de los frames 00–19 se hizo leyendo **PNG exportados** y transcribiendo
valores a mano. Ese método pierde precisamente lo que no se ve: los nombres de token,
las referencias y la geometría exacta. Resultado medido en `main` (`fcc13b8b`) con
`node scripts/design/check-tokens.mjs`: **175 usos de clase** que referencian un token de
color que `@theme` no declara, repartidos así:

| Utilidad Tailwind | Usos | ¿Existe la clase en el CSS compilado? |
| --- | ---: | --- |
| `border-line` | 38 | **no** |
| `text-text-primary` | 24 | **no** |
| `text-win` | 20 | **no** |
| `text-brand` | 13 | **no** |
| `ring-brand` | 12 | **no** |
| `bg-line` | 10 | **no** |
| `bg-brand` | 6 | **no** |
| `bg-win` | 5 | **no** |
| `bg-ink-950` | 5 | **no** |
| `text-loss` | 4 | **no** |
| `border-line-strong` | 3 | **no** |

`@theme` declara `--color-background`, `--color-usdc`, etc., pero **no** `--color-line`,
`--color-brand`, `--color-win` ni `--color-loss`. Tailwind v4 solo genera utilidades a
partir de lo que está en `@theme`: las clases de la tabla son no-ops silenciosos —
borde inexistente, color heredado. La mayor parte ya estaba antes del PR; el resto lo
anadió la migración de frames.

La causa raíz no es un descuido puntual: es el método. Un PNG no puede decirte que el
frame referencia `$line` y que `$line` no tiene equivalente en el código.

## 2. Qué ofrece pen.dev para implementar (verificado)

El fichero `.pen` es JSON y **referencia variables en las propiedades**:

```json
{ "fill": "$background", "stroke": "$line", "cornerRadius": "$r-sm", "fontFamily": "$font-display" }
```

Y la CLI (`pen`, ya instalada y autenticada) expone el motor del editor en headless:

| Capacidad | Cómo | Verificado |
| --- | --- | --- |
| Leer el set de tokens con temas | `execute({input: 'Print(GetVariables())'})` | sí (34 variables, `themes: {mode: [dark, light]}`) |
| Escribir tokens (sync inverso) | `execute({input: 'SetVariables({...})'})` | sí (documentado en `execute.md`) |
| Exportar un frame a **HTML + Tailwind** | `execute({input: 'Export(["<frameId>"], "html-tailwind", "<out>")'})` | sí |
| Exportar a HTML + CSS plano | idem, `"html-css"` | sí |
| Resolver variables o dejarlas como `$var` | `Get(id, {resolveVariables: true})` | sí |
| Export raster | `pen --in x.pen --export x.png --export-scale 2` | sí |

El export HTML no es una captura: es markup real, con la geometría y los colores
resueltos y el nombre de cada capa viajando como `data-pencil-name`:

```html
<div data-pencil-name="Nav" class="... h-[63.5px] p-[0px_64px] ... [border-color:#202824]">
<div data-pencil-name="Mark" class="w-[15px] h-[15px] bg-[#F4552B] rounded-[2px]">
<div data-pencil-name="Link Arena" class="text-[14px] text-[#F4F7F5] font-[Archivo,...] font-extrabold">
```

Eso es la especificación de implementación: no hay nada que estimar.

La documentación del proveedor lo plantea como flujo bidireccional
(<https://docs.pencil.dev/design-and-code/design-to-code>): variables ↔ CSS custom
properties, diseño → código y código → diseño, con el `.pen` dentro del workspace.

## 3. El procedimiento

Cuatro pasos, cada uno con una comprobación automática. Ninguno depende de mirar una
imagen.

### Paso 1 — Contrato de tokens (una sola fuente de verdad)

Los 34 variables del `.pen` son la fuente. El código no las transcribe: se generan.

```bash
# extraer el set con sus temas
printf 'execute({ input: "Print(GetVariables())" })\nexit()\n' \
  | pen interactive -i design/cryptoduels-master.pen -o /tmp/pen-out.pen
```

Con esa salida se emite `apps/web/app/tokens/*.css` (bloque `@theme` incluido) desde un
script del repo, y el script comprueba que el fichero versionado coincide con lo que
produce el `.pen`. Un token que existe en el diseño y no en el CSS —o al revés— falla.

Regla de nombres: el nombre del variable es el nombre del token. `$line` →
`--color-line`. Nada de `$line` → `--color-border` traducido a mano: la traducción
manual es exactamente el punto donde se rompió.

### Paso 2 — Export por frame como especificación

```bash
printf 'execute({ input: %s })\nexit()\n' \
  "'Export([\"o92dU\"], \"html-tailwind\", \"design/exports/01-lobby.html\")'" \
  | pen interactive -i design/cryptoduels-master.pen -o /tmp/pen-out.pen
```

Se commitea el HTML exportado junto al frame. El implementador trabaja contra ese
fichero, no contra un PNG: la geometría, el copy y las capas están ahí. Ver la sección
"Fuera de límites" para lo que este fichero **no** decide.

### Paso 3 — Gate de tokens en código

Un script que lee los `.tsx`, extrae las clases y falla si una clase usa un token que
`@theme` no declara. Es la comprobación que habría cazado las 96 clases de la tabla del
punto 1. Coste: un fichero, sin dependencias nuevas; el set de tokens válidos sale del
paso 1.

Se engancha en el hook de pre-push (`scripts/hooks/pre-push.sh`) y se puede invocar
como `pnpm check:tokens`. No se añadió a `scripts/ci-local.mjs`: esa lista ya contiene
llamadas `npx` previas y el revisor de GGA bloquea el fichero completo por ellas, así
que añadirlo ahí obligaría a arreglar de paso una deuda ajena a este trabajo. El
pre-push da la misma garantía: nada llega al remoto sin pasar el gate.

### Paso 4 — Contraste geometría y copy contra el export

Dos niveles, ambos ya esbozados en `scripts/design/`:

- `pen-frame-contract.mjs` — imprime el contrato de layout de un frame (flex, gap,
  padding, tamaños) para que el test lo fije como expectativa.
- `frame-coverage.mjs` — comprueba que el copy del frame está en el código. Hoy solo
  mira texto; el export HTML permite además contrastar la jerarquía de capas.

Y una pasada visual con Playwright (`toHaveScreenshot`) para lo que ningún contrato
captura: alineaciones ópticas, pesos tipográficos, sombras.

## 4. Fuera de límites: lo que el export no decide

Un export HTML es fiel al lienzo, no al producto. Al implementarlo hay que seguir
aplicando el criterio que ya está escrito y que gana sobre el frame:

- `docs/product/SPEC.md` y `docs/product/GAMES.md` mandan sobre la copia del frame
  (cola única, juegos retirados, datos no inventados).
- Tokens de `@theme`, no valores literales: `bg-[#F4552B]` del export se convierte en
  `bg-brand` **solo si** `--color-brand` existe; si no existe, se añade el token.
- Componentes existentes antes que markup nuevo: el export describe píxeles, no la
  reutilización.
- React Compiler, `min-h-[100dvh]`, cero hex literales: reglas de `AGENTS.md`.

## 5. Estado actual y siguiente paso

- `pen` CLI: instalada y autenticada; export HTML verificado.
- `scripts/design/pen-frame-contract.mjs` y `frame-coverage.mjs`: existen.
- **Paso 1 y Paso 3 implementados**: `scripts/design/gen-tokens.mjs` genera
  `design/tokens.json` y `apps/web/app/tokens/pen-tokens.css` desde el `.pen`;
  `scripts/design/check-tokens.mjs` (drift + uso) está en el hook de pre-push y se
  invoca como `pnpm check:tokens`; su propia suite es `pnpm test:design-tokens`.
- **Un alias nunca se adivina.** El generador solo aliasa cuando el nombre está en
  `PREFERRED_ALIAS` y los valores coinciden en los dos climas (o la desviación está en
  `DAY_DEVIATIONS` con su motivo); cualquier otro caso se emite como literal. Esto
  corrige el error que la primera versión cometió: `--color-line` apuntaba a
  `var(--background-elevated)`, que en el clima día es crema en lugar de `#D8D1BF`.
- Falta: el export por frame del paso 2 (solo hay PNG en `.tmp/`) y el contraste
  geométrico del paso 4 dentro del bucle.
