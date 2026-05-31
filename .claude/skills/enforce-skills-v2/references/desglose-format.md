# Formato del desglose final (Paso 12)

Referencia para `enforce-skills-v2/SKILL.md` Paso 12. Estructura fija de 4 secciones que el director recibe en lenguaje simple antes del cierre con `mem_save`.

## Estructura

```
[OUTPUT] Desglose final

### Que pasaba
<problema en lenguaje simple, sin jerga. 2-4 frases.>

### Como se abordo
<decisiones tomadas y alternativas descartadas. Cita skills/fuentes externas usadas.
Si hubo bifurcaciones, explicar por que se eligio una via y no otra.>

### Como se cerro
<resultado verificable: tests verdes, archivos cambiados, comando ejecutado, URL desplegada,
PR abierto. Datos concretos que el director pueda comprobar.>

### Resumen
<1-2 frases finales que un newcomer entienda sin contexto previo.>

### Fuentes consultadas (si aplica)
- Context7: <libreria> <feature>
- Web: <URL/issue concreto>
```

## Principio sobre vocabulario

Cualquier termino de dominio (blockchain, async, Redis, smart contract, etc.) se define una vez entre parentesis la primera vez que aparece. Ejemplo correcto:

> "El bug estaba en el VRF callback (la funcion que llama el oraculo de aleatoriedad cuando ya tiene el numero generado). Si llegaba tarde..."

NO usar listas cerradas de jerga prohibida — el principio es abierto: si el lector no es ingeniero del stack, todo termino tecnico cuenta como dominio y se explica.

## Si el director pide ajustes

1. Aplicar el ajuste (volver al Paso 9 o Paso 10 segun corresponda).
2. Re-ejecutar el filtro senior del Paso 10 si tocaste codigo.
3. Volver al Paso 12 con el desglose actualizado.
4. Solo despues de aprobacion → Paso 13 (`mem_save`).

Razon: si guardas en Engram antes de los ajustes, las memorias reflejan trabajo ya superado.

## Diferencia con `mem_save` (Paso 13)

| Aspecto | Paso 12 (desglose) | Paso 13 (`mem_save`) |
|---------|-------------------|----------------------|
| Audiencia | director (humano) | Claude futuro (otra invocacion) |
| Lenguaje | simple, sin jerga | tecnico, denso, buscable |
| Formato | 4 secciones + fuentes | title + type + topic_key + content |
| Persistencia | output efimero | persistente en Engram |
| Cuando | obligatorio MODERADO+, opcional TRIVIAL | obligatorio en todos los niveles si hay aprendizaje |
