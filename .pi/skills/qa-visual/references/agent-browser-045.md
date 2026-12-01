# agent-browser 0.45.0 — Iframes y Firefox engine

Detalle del release 0.45.0 (2026-11-25, https://github.com/vercel-labs/agent-browser/releases/tag/v0.45.0)
que no encaja en la línea de decisión de `SKILL.md`.

## Iframes

`agent-browser frame` acepta iframes cross-origin, anónimos o anidados por selector CSS o `@ref`.
Sintaxis:

```bash
# seleccionar el frame por @ref del snapshot (cada iframe va etiquetado por su title/name desde 0.45.0)
agent-browser frame @e42
# o por selector CSS
agent-browser frame "iframe[src*='tanto']"

# dentro del frame seleccionado:
agent-browser find "Cerrar" click
agent-browser wait "connected"
agent-browser check @e51
agent-browser uncheck @e51

# volver al frame principal
agent-browser frame -m
```

Una vez seleccionado el frame, `find`, `wait`, `check` y `uncheck` actúan dentro de él, y
`eval`/`console`/`errors` corren en el frame seleccionado (ya no en el page target).

**Casos en CryptoDuels**: el modal del Tanto Widget y cualquier iframe de terceros en el flujo de
wallet. Sin `frame`, el `@ref` del control no resuelve. Desde 0.45.0 el snapshot etiqueta cada
iframe por su `title`/`name`, y `screenshot --annotate` dibuja sus cajas de elementos en
coordenadas de página (antes fallaba o descolocaba con frames scrolleados/escalados).

## Firefox engine

`--engine firefox` (WebDriver BiDi, Firefox 150+). Snapshots y refs `@eN` en shadow roots e
iframes, `find` y form commands con los mismos preconditions/codes de Chrome, attach a un Firefox
ya abierto, `--allowed-domains`, HAR. Para CryptoDuels el QA visual sigue corriendo Chrome CDP
9222 — Firefox es solo la opción de engine extra; el Track A no cambia.
