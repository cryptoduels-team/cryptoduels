<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# <Título declarativo de la decisión>

<Resumen de una línea sobre lo que se decidió.>

## Contexto

<¿Qué problema o restricción obligó a tomar una decisión? Incluye el estado
actual, los interesados y cualquier número que haga concreta la tensión. Mantén
el tono factual — referencia archivos, ADRs o incidentes por ruta.>

## Decisión

<La decisión en sí, expresada de forma afirmativa ("Vamos a ..."). Nombra la
tecnología, patrón o proceso elegido y dónde se aplica.>

## Consecuencias

- **Positiva**: <beneficios que obtiene la decisión>
- **Negativa**: <costos, riesgos o limitaciones asumidos>
- **Compensación**: <qué se sacrificó por qué, en una línea>

## Alternativas consideradas

- **<Alternativa A>**: Rechazada — <motivo>.
- **<Alternativa B>**: Rechazada — <motivo>.
- **<Alternativa C>**: Opción futura — <por qué se pospone>.

## PER — Path Erasure Rate

- **Rutas borradas**: <exposición, protocolos, cuentas, privilegios o confianzas que esta
  decisión elimina por completo>.
- **Rutas restringidas**: <las que no pueden borrarse y el diseño hace imposibles>.
- **Residual monitorizado**: <lo que queda y con qué alerta o check se vigila>.
- **Invariantes intactas**: <cuáles toca el borrado y por qué siguen en pie>.

---

Convenciones de archivo (obligatorias):

- Guardar como `docs/adr/NNNN-slug.md` — número secuencial de cuatro dígitos,
  slug kebab-case (p. ej. `0009-operator-wallet-rotation.md`). Nunca tres dígitos.
- H1 es solo el título declarativo — sin prefijo "ADR-NNNN:".
- Referenciar otros ADRs como `ADR-NNNN` (cuatro dígitos).
- Un ADR registra una decisión; sobreponer uno implica escribir un nuevo ADR que
  cite al anterior, no editar la historia sobre la marcha.