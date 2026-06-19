# Merge Strategy — Como Hacer Merge Sin Romper Estructura

## Principios fundamentales

### 1. Preservar estructura
- Mantener los mismos headings (##, ###) en el mismo orden
- No renombrar secciones existentes
- No mover contenido entre secciones sin razon

### 2. No borrar sin razon
- Cada eliminacion debe tener justificacion explicita en el reporte
- Razones validas: issue resuelto, feature deprecada oficialmente, informacion incorrecta
- Razon invalida: "simplificar" o "limpiar" sin evidencia de que algo sobra

### 3. Aditivo por defecto
- Agregar informacion nueva al final de la seccion relevante
- Si una best practice nueva contradice una existente, marcar la existente como
  obsoleta con contexto, no borrarla silenciosamente

### 4. Evergreen intocable
Secciones que NUNCA se modifican (solo se expanden):
- Conceptos core / fundamentos
- Principios de diseno (SOLID, DDD, etc.)
- Breaking changes historicos ya documentados
- Patrones de arquitectura establecidos

### 5. Version bump
- Actualizar numeros de version en todo el documento
- Si el formato de un ejemplo cambio por la nueva version, actualizar el ejemplo
- Mantener backward-compat notes si la skill las tenia

## Orden de actualizacion

Procesar secciones en este orden para minimizar conflictos:

1. **Frontmatter** → solo si el scope cambio significativamente
2. **Versiones/requirements** → numeros, compatibilidad
3. **Known Issues** → resolver viejos, agregar nuevos
4. **Breaking Changes** → agregar nuevos (no tocar historicos)
5. **Patrones/Best Practices** → agregar descubiertos
6. **Anti-patterns** → agregar nuevos
7. **Links/references** → corregir URLs rotas

## Manejo de exceso (> 500 lineas)

Si tras el merge SKILL.md supera 500 lineas:

1. Identificar la seccion mas extensa (usualmente ejemplos o tablas de referencia)
2. Moverla a `references/<nombre-descriptivo>.md`
3. Dejar en SKILL.md un resumen + link: "Ver detalle en `references/<nombre>.md`"
4. Actualizar la tabla de References al final del SKILL.md

## Checklist pre-merge

- [ ] Lei el SKILL.md completo antes de editar
- [ ] Identifique que secciones son evergreen (no tocar)
- [ ] Tengo evidencia (Context7/WebSearch) para cada cambio
- [ ] Los cambios son aditivos excepto donde hay razon explicita
- [ ] El resultado sera < 500 lineas
