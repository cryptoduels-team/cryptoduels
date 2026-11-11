---
Currency: 2026-11-11 (registro creado; sin entradas todavía)
---

# Registro: defectos que se escaparon del review

> **Clase: X (registro)**

Un reviewer que no sabe qué se le escapó no mejora: cada review empieza de la misma
ignorancia. Este registro guarda los defectos que llegaron a producción —o a un entorno
compartido— habiendo pasado el review, y convierte cada uno en la comprobación que lo
habría atrapado.

**La fuente es el hecho, no la memoria.** Se escribe al cerrar el postmortem de un
incidente o al detectar el escape post-merge. Si no se registra en ese momento, no se
registra.

## Cómo se escribe una entrada

Cuatro campos, sin prosa:

| Campo | Qué responde | Ejemplo de lo que NO vale |
|---|---|---|
| **Síntoma** | Qué se vio, con fecha, PR y entorno | «falló el withdraw» |
| **Causa raíz** | El defecto real, no dónde se manifestó | «el test estaba mal» |
| **Punto ciego** | Qué lente o agente lo tenía en scope y no lo vio; `ninguno` si no estaba en scope | «se nos pasó» |
| **Regla** | La comprobación concreta que lo habría atrapado | «tener más cuidado» |

Formato de entrada:

```md
### YYYY-MM-DD — {título corto}

- **Síntoma**: {qué se observó, PR/incidente, entorno}
- **Causa raíz**: {defecto real}
- **Punto ciego**: {lente o agente con scope} | ninguno
- **Regla**: {test, gate o pregunta que lo atrapa} → {estado: propuesta | implementada (ruta)}
```

## Registro

_Sin entradas a 2026-11-11._

## Cómo se usa

- **`enterprise-review` Paso 3.4** lee este registro antes de proponer anti-patrones: la
  fuente es lo que se escapó, no la intuición de la ronda. Cada anti-patrón nuevo cita la
  entrada de la que sale.
- **Un escape repetido dos veces deja de ser anti-patrón y pasa a gate mecánico** (test,
  hook o pregunta obligatoria del senior gate). La prosa no se recuerda; un gate sí.
- **Retención**: es evidencia. No se edita una entrada cerrada; se añade otra y se
  enlazan. Si la regla cambia, la entrada vieja queda como historia.
