# Resumen Final Narrativo — Ship

Formato del resumen que se presenta tras Step 8 OK.

```
Rama: {branch} → {N} commits aplicados sobre {base}.

Qué se atacó: {1-3 frases prosa}.

Soluciones enterprise-grade aplicadas: {prosa con bullets si aporta claridad}.

Verificación post-merge: V1..V5 todos verdes (PR state: MERGED, SHA matchea, rama remota borrada, CI post-merge sin failures, local main sincronizado).

Estado del backlog de PRs: {prosa describiendo qué se hizo con cada hermano: triage rules aplicadas, mergeados/cerrados/escalados, cuántos quedan abiertos}.

Validación: {tests + builds + audit threshold moderate + Semgrep si aplica}.

PR creado: {URL}
Mergeado en: {commit SHA}
Plan de rollback documentado en el PR body.
```

## Qué NO incluir

- Tablas ASCII con columnas Step/Status.
- Listas planas de paths.
- Duraciones con precisión de ms.
- Contadores `+N/-N` sin contexto.
