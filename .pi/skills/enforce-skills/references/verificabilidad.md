# Verificabilidad: ¿cómo hacemos que este cambio sea completamente verificable?

Referencia del paso 5 de `../SKILL.md`. Se lee completa antes de escribir la primera
línea, no al final.

## La pregunta va antes que el código

Si no sabes cómo vas a demostrar que el cambio funciona, el diseño no está listo: le
falta la costura que lo hace observable. Improvisar la prueba al final es cómo se acaba
aceptando «compila y los tests pasan» como si probara algo.

## Escalera de evidencia

Se usa la prueba más alta aplicable, no la más cómoda. De más fuerte a más débil:

1. **Clic real en el frontend** — el flujo completo en un navegador de verdad
   (`agent-browser` o Playwright), con captura de pantalla del paso y del resultado.
   Si el cambio se ve, se prueba viéndolo.
2. **El comando real de punta a punta** — el CLI, el handler de WS o el script que el
   usuario ejecutaría, contra estado aislado. Se guardan stdout, stderr y exit code.
3. **Test de integración por la interfaz pública** — el camino real, sin leer
   almacenamiento interno.
4. **Test unitario** — solo cuando los escalones de arriba no aplican.

Bajar de escalón se justifica por escrito; saltárselo porque es más rápido es un
riesgo, no una decisión. Un cambio de UI «probado» con un unit test es un cambio no
probado.

## Toda afirmación de verificación lleva tres cosas

O no es una afirmación:

- **Cómo se ejecuta**: el comando exacto o la ruta de clics exacta («Depositar → 5 →
  aprobar → confirmar»). «Lo he probado» no es una ruta.
- **Qué se observa**: exit code, línea de log, mensaje en pantalla, fila en la base de
  datos, mensaje WS, captura. Concreto y mirable.
- **La evidencia que queda**: ruta de la captura, nombre del test, salida pegada. Sin
  rastro, no cuenta.

## El caso contrario, siempre

**Demostrar que lo que debe fallar falla.** Una entrada rechazada deja los datos y los
contadores intactos; un duelo que no se puede iniciar no se inicia; un usuario sin
permiso recibe el error, no la pantalla. Solo el camino feliz es media prueba.

## Por zona

- **Frontend (obligatorio cuando hay UI visible):** recorrer el flujo a mano en el
  navegador, escritorio y móvil, con captura por paso. Wallet y transacciones se
  prueban con el mock o el entorno de test del repo, nunca simulando en la cabeza. Si
  no se puede hacer clic, se dice y se explica qué falta.
- **Worker, contratos y storage:** el comando real, el log estructurado que emite, la
  lectura on-chain o en storage que lo confirma, y el estado que **no** cambió cuando
  no debía.

## Lo que no cuenta como verificación

«Compila», «el lint pasa», «los tests están en verde» cuando no tocan el código
cambiado, «lo he leído y está bien», «el subagente dijo que funciona». Eso es higiene,
no prueba.

## Viaja con la tarea

El plan entra en el manifiesto (bloque `Plan de verificación`) y en el prompt de quien
implementa, con una sección explícita de **cómo probarlo**, porque un subagente que no
conoce la prueba se inventa una. Lo que hoy no se puede verificar se reporta como
bloqueo o como decisión pendiente del director: nunca se calla ni se da por bueno.

## Frontera

Aquí se **planifica** la prueba. Exigir la evidencia al cerrar es de
`.pi/skills/verification-before-completion/SKILL.md`, y ejecutar los gates es de ODD.
Los tres dicen lo mismo en tres momentos distintos: antes, después y en el cierre.
