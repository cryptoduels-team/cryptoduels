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

### 6. Breaking changes y deprecations — formato de marcado
Cuando una best practice nueva contradice una existente, o una feature se deprecia:
- Marcar la existente como obsoleta con callout, NO borrarla silenciosamente
- Formato obligatorio: `> **DEPRECATED since vX**: <que cambio> — ver <nueva seccion o link>`

Ejemplo:
```markdown
> **DEPRECATED since v5.90**: `useCallback` ya no es necesario con React Compiler.
> React 19+ memoiza automaticamente. Ver seccion "React Compiler" abajo.
```

- Mantener el contenido obsoleto visible (tachado o callout) — los lectores con codigo legacy aun lo necesitan
- Nunca eliminar informacion de breaking changes historicos — son parte del record

## Orden de actualizacion

Procesar secciones en este orden para minimizar conflictos:

1. **Frontmatter** → solo si el scope cambio significativamente
2. **Versiones/requirements** → numeros, compatibilidad
3. **Known Issues** → resolver viejos, agregar nuevos
4. **Breaking Changes** → agregar nuevos (no tocar historicos)
5. **Patrones/Best Practices** → agregar descubiertos
6. **Anti-patterns** → agregar nuevos
7. **Links/references** → corregir URLs rotas

## Manejo de exceso (> 800 lineas)

Si tras el merge SKILL.md supera 800 lineas:

1. Identificar la seccion mas extensa (usualmente ejemplos o tablas de referencia)
2. Moverla a `references/<nombre-descriptivo>.md`
3. Dejar en SKILL.md un resumen + link: "Ver detalle en `references/<nombre>.md`"
4. Actualizar la tabla de References al final del SKILL.md

> Las skills son documentos de referencia, no codigo de produccion. 800 lineas es el limite apropiado (el doble que codigo). Una skill de 600 lineas bien organizada es mejor que una de 400 con 3 reference files que requieren saltar atras y adelante.

## Checklist pre-merge

- [ ] Lei el SKILL.md completo antes de editar
- [ ] Identifique que secciones son evergreen (no tocar)
- [ ] Tengo evidencia (docs oficiales/WebSearch) para cada cambio
- [ ] Los cambios son aditivos excepto donde hay razon explicita
- [ ] Cada claim significativo esta verificado contra fuente primaria (Step 5b)
- [ ] El resultado sera < 800 lineas
