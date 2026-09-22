# Formato de la narrativa final (Paso 12)

Referencia para `enforce-skills/SKILL.md` Paso 12. Estructura fija de 5 secciones narrativas que el director recibe en lenguaje simple antes del cierre con `engram save`.

## Estructura

```
[OUTPUT] Narrativa final

### Contexto: que pasaba
<Narrativa de 3-5 frases explicando la situacion. Que estaba roto, ausente, o necesitado.
Por que importaba para CryptoDuels — que impacto tenia en los jugadores, en los fondos,
en la experiencia. Sin jerga; cualquier termino tecnico se define entre parentesis la
primera vez.>

### Como se abordo
<Narrativa contando la historia del proceso: que codigo se leyo para entender el problema,
que skills se cargaron y que reglas aportaron, que se consulto en Context7 (doc oficial
de librerias), que busquedas web se hicieron (issues upstream, patrones en grep.app),
que alternativas se consideraron y descartaron, y como se diseno e implemento la solucion.
Si el Clarify gate (Paso 6.5) se ejecuto, mencionar que terminos de dominio se sharpened
en CONTEXT.md y si se crearon ADRs. No es una lista — es un relato que el director pueda
leer de principio a fin.>

### Que soluciona
<Ejemplos concretos aplicados a CryptoDuels. Antes vs. ahora. Escenarios reales del
proyecto: "Antes, cuando un jugador pulsaba X, pasaba Y. Ahora, pasa Z." Si la tarea
toco botones, pantallas, flujos de wallet, matchmaking, duelos, o cualquier feature
visible — describir el antes y el despues desde la perspectiva del usuario o del sistema.>

### Como se verifico
<Evidencia concreta: tests escritos (N), tests pasando (N/N), comandos ejecutados,
URLs desplegadas, PR abierto. Datos que el director pueda comprobar.>

### Fuentes consultadas (si aplica)
- Context7: <libreria> <feature>
- Web: <URL/issue concreto>
- Skills: <skills cargadas y que reglas aportaron>
```

## Principio sobre vocabulario

Cualquier termino de dominio (blockchain, async, Redis, smart contract, etc.) se define una vez entre parentesis la primera vez que aparece. Ejemplo correcto:

> "El bug estaba en el VRF callback (la funcion que llama el oraculo de aleatoriedad cuando ya tiene el numero generado). Si llegaba tarde..."

NO usar listas cerradas de jerga prohibida — el principio es abierto: si el lector no es ingeniero del stack, todo termino tecnico cuenta como dominio y se explica.

## Principio sobre narrativa

El desglose NO es un listado de bullets. Es un relato que el director puede leer de principio a fin y entender:
1. **Que pasaba** — el contexto del problema, por que importaba
2. **Como se investigo** — el proceso real: codigo leido, skills consultadas, Context7, web
3. **Que se implemento** — la solucion, con ejemplos antes vs. ahora en CryptoDuels
4. **Como se verifico** — evidencia concreta de que funciona

Si el director puede leer la narrativa y explicarle a otro humano que paso y por que, el desglose cumple su proposito.

## Ejemplo aplicado a CryptoDuels

```
[OUTPUT] Narrativa final

### Contexto: que pasaba

Tras ejecutar verify-skills contra las skills de diseno del proyecto, detectamos que
habia 14 apartados documentados en las skills pero sin implementar en el codigo. Estos
afectaban a accesibilidad (botones sin ARIA para lectores de pantalla), SEO (falta de
datos estructurados JSON-LD), tokens de diseno (valores CSS que no coincidian con el
codigo TypeScript), y cumplimiento legal (sin pagina de privacidad ni banner de
cookies). Sin estos, la pagina podia ser penalizada por Google, ser inaccesible para
usuarios con discapacidades visuales, y no cumplir el RGPD (el reglamento europeo de
proteccion de datos).

### Como se abordo

Se cargo la skill verify-skills que comparo el contenido de 6 skills de diseno contra
el codigo real en apps/web/. Esto produjo una lista de 14 items NOT_IMPL (no
implementados). Para cada item, se leyo el codigo afectado con LSP (Language Server
Protocol — el analizador de codigo que detecta errores de tipos), se cargaron las
skills relevantes (accessibility, apple-experience, seo, high-end-visual-design), y se
consulto Context7 para Next.js 16 (App Router, metadata API, JSON-LD). Para el banner
de cookies, se investigo el patron de localStorage con try/catch via web (Safari
private browsing lanza QuotaExceededError). Se implementaron los 14 items siguiendo
TDD (tests primero) y SDD (planificacion estructurada). El filtro senior valido cada
cambio contra el estandar "¿un ingeniero de Apple/Microsoft/Google aprobaria esto?".

### Que soluciona

Antes, cuando un usuario con lector de pantalla (software que lee la pagina en voz
alta para personas ciegas) abria el Command Palette (el menu de busqueda con Ctrl+K),
no habia atributos ARIA que indicaran que era una lista expandible — el usuario no
sabia que habia resultados. Ahora, el Command Palette tiene aria-haspopup, aria-expanded
y aria-controls, y el lector de pantalla anuncia "lista de resultados, N elementos".

Antes, los valores de duracion de animacion en CSS (200ms, 300ms, 500ms, 800ms) no
coincidian con los del codigo TypeScript (150ms, 250ms, 400ms, 600ms) — las
animaciones se veian distintas segun si venian de CSS o de Framer Motion. Ahora, ambos
usan los mismos valores y la experiencia visual es consistente.

Antes, no habia pagina de privacidad ni banner de cookies — CryptoDuels podria recibir
multas del RGPD. Ahora, hay una pagina /privacy con la politica completa, un banner de
cookies que respeta la decision del usuario, y enlaces en el Footer.

### Como se verifico

- 31 tests nuevos escritos (TDD RED → GREEN), 246 tests totales pasando (0 regresiones)
- Semgrep: 0 findings ERROR, 0 WARNING
- pnpm audit: 0 vulnerabilidades HIGH/CRITICAL
- Senior gate 9/9 preguntas aprobadas
- Enterprise review R0+R1+R3 CLEARED (3 CRITICAL + 4 WARNING encontrados y fixados en R1)
- PR #730 creado, reviewado, y mergeado a main (ca9bb16e)

### Fuentes consultadas
- Context7: Next.js 16 App Router metadata API, JSON-LD structured data
- Web: Safari private browsing localStorage QuotaExceededError (MDN, Stack Overflow)
- Skills: accessibility (ARIA), apple-experience (prefers-reduced-transparency),
  seo (JSON-LD), high-end-visual-design (oklch tokens), web-design-guidelines (text-wrap)
```

## Si el director pide ajustes

1. Aplicar el ajuste (volver al Paso 9 o Paso 10 segun corresponda).
2. Re-ejecutar el filtro senior del Paso 10 si tocaste codigo.
3. Volver al Paso 12 con la narrativa actualizada.
4. Solo despues de aprobacion → Paso 13 (`engram save`).

Razon: si guardas en Engram antes de los ajustes, las memorias reflejan trabajo ya superado.

## Diferencia con `engram save` (Paso 13)

| Aspecto | Paso 12 (narrativa) | Paso 13 (`engram save`) |
|---------|---------------------|----------------------|
| Audiencia | director (humano) | Claude futuro (otra invocacion) |
| Lenguaje | simple, narrativo, con ejemplos CryptoDuels | tecnico, denso, buscable |
| Formato | 5 secciones narrativas + fuentes | title + type + topic_key + content |
| Persistencia | output efimero | persistente en Engram |
| Cuando | obligatorio MODERADO+, opcional TRIVIAL | obligatorio en todos los niveles si hay aprendizaje |
