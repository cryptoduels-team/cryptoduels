# Metodología — pinear counterexamples de fast-check

> **Clase: N (norma).** Vive aquí y no en cada constitución porque el mismo bloque
> estaba copiado literalmente en ocho de ellas. Cambiarlo exigía editar ocho
> ficheros y nada avisaba si uno se quedaba atrás.

Cuando una property test encuentra un counterexample (fast-check shrink output),
el bug DEBE convertirse en un test determinista antes de mergear el fix:

```ts
it('REGRESSION: <bug-id> — <one-line description>', async () => {
  // Inputs from the shrunk counterexample:
  const outcomes: DuelOutcome[] = ['rpc_error', 'resolved', 'rpc_error'];
  // Same assertion that originally failed
});
```

**Por qué**: fast-check usa seeds aleatorios. Si el shrink no se pinea, el bug
puede regresar invisible — un seed futuro puede no replicarlo. El test pineado
garantiza que el fix es estable.

**Caso vacío**: un grade-up que no encuentra bugs nuevos no introduce pins, y eso
es lo esperado en un módulo que ya pasó por iteraciones manuales. Los property
tests actúan entonces como pin futuro contra mutaciones.

## Relacionado

- Constituciones de dominio: [`docs/constitutions/`](README.md)
- Cada constitución declara sus propias propiedades numeradas; esta metodología es
  transversal y se aplica a todas.
