# web-vitals 6.2.x — historial de fixes que afectan CWV en CryptoDuels

Detalle movido desde `SKILL.md` § bfcache INP reset. Todos son bugfixes **sin breaking
changes**; la version objetivo es 6.2.3.

Fuente primaria unica: [CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md)
· [README 6.2.3](https://unpkg.com/web-vitals@6.2.3/README.md)

## bfcache CLS fix (web-vitals 6.2.0, 2026-08-24)

Hasta 6.1.x, tras restaurar de bfcache se reportaba un **spurious CLS = 0** (ensuciaba el dato real).
Corregido en 6.2.0 ([#786](https://github.com/GoogleChrome/web-vitals/pull/786)). IMPORTANTE aqui: la navegacion
del service-worker de **Serwist + soft reloads ejercitan bfcache** de forma habitual, asi que medir CLS
requiere >= 6.2.0 para datos limpios. [CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md)

## LoAF leak fix (web-vitals 6.2.2, 2026-09-14)

`onLCP` y `onCLS` capaban LoAF (Long Animation Frame) pending entries para evitar memory leak.
Si mides CWV a lo largo de sesiones largas (PWA Serwist con bfcache + SPA navigation), esto previene acumulacion.
[web-vitals #796](https://github.com/GoogleChrome/web-vitals/pull/796)

## LCP attribution fix + INP cleanup (web-vitals 6.2.3, 2026-10-05)

Fix negativo `resourceLoadDuration` en LCP attribution ([#803](https://github.com/GoogleChrome/web-vitals/pull/803))
+ fix cleanup de INP que causaba memory leak ([#799](https://github.com/GoogleChrome/web-vitals/pull/799)).
Ambos son bugfixes sin breaking changes. [CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md)

## Historial 6.1.x (contexto)

- **6.2.1** (2026-08-26): fix negative `inputDelay` en INP attribution (PR
  [#789](https://github.com/GoogleChrome/web-vitals/pull/789)).
- **6.2.0** (2026-08-24): ademas del fix de CLS, guard `supportedEntryTypes` (PR
  [#787](https://github.com/GoogleChrome/web-vitals/pull/787)).
- **6.1.1** (2026-08-15): conteo de interacciones de navegacion scoped per `InteractionManager`
  (PR [#783](https://github.com/GoogleChrome/web-vitals/pull/783)).
- **6.1.0** (2026-08-05): Resource Timing buffer para LCP attribution (PR
  [#776](https://github.com/GoogleChrome/web-vitals/pull/776)).