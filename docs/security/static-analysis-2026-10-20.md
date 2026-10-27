# Static analysis record — 2026-10-20

> **Clase: X (registro)**
>
> **Qué es esto.** Un registro con fecha de la última ejecución manual del
> analizador estático, porque los gates de seguridad de CI son `schedule`-only:
> entre cron y cron no hay señal, y un merge puede pasar sin que nadie mire los
> contratos. El registro anterior es `slither-triage.md` (run del 2026-09-25);
> este lo sucede para el estado actual de `main`.

## Alcance ejecutado

```bash
slither contracts/contracts/ --exclude-dependencies \
  --filter-paths "node_modules|test|lib|@openzeppelin|hardhat|vendor"
```

`slither 0.11.6`, exit 0. Sin `--filter-paths` el informe devuelve 31 hallazgos;
con el filtro correcto devuelve **2**, porque 27 vienen de mocks de test y 2 de
código muerto de vendor que no está en el camino de ejecución.

## Resultado en los contratos que mueven dinero

**Cero hallazgos** en `CryptoDuelsVault.sol`, `CryptoDuelsVaultAdmin.sol`,
`CryptoDuelsVaultIntents.sol`, `CryptoDuelsVaultSkill.sol` y `GameResolver.sol`.

| Hallazgo | Clasificación | Severidad | Dónde |
|---|---|---|---|
| Mocks de test (TestnetVRFCoordinator, MockVRFCoordinator, ReentrancyAttacker, …) | No desplegados | Informativo | `contracts/test/**` |
| `VRFConsumer._requestRandomness` sin uso | Pre-existente aceptado | Informativo | `contracts/vendor/**` |

**Delta frente al run del 2026-09-25: ninguno nuevo.** Los hallazgos de
`CommitRevealResolver` desaparecieron con su borrado (ADR-0025).

## Aderyn: gate bloqueado por un defecto de la herramienta, no del código

`.github/workflows/aderyn.yml` documenta que `@cyfrin/aderyn` **0.6.8 crashea
con `Fatal compiler bug!`** al ingerir los AST de este proyecto, y que no se
publica binario para Windows. Comprobado hoy: **0.6.8 sigue siendo la última
versión publicada** (`pnpm view @cyfrin/aderyn version`, fecha 2026-07-15).

Consecuencia honesta: no es "falta instalar la herramienta" — instalarla
chocaría con el mismo crash. El gate no aporta señal hasta que Cyfrin publique
un fix.

- **Condición de salida**: cuando exista una versión de `@cyfrin/aderyn`
  posterior a la 0.6.8, volver a ejecutar `npx @cyfrin/aderyn --highs-only -x
  test,mocks,node_modules,foundry` sobre `contracts/` y registrar el resultado
  aquí. Si el crash persiste, abrir issue upstream con el AST mínimo que lo
  reproduce.
- **Riesgo aceptado mientras tanto**: una segunda opinión estática menos. Slither
  cubre reentrancy, access control, formas de llamada y storage; no cubre el
  análisis de flujo de control inter-contrato que Aderyn aporta.

## Qué NO dice este registro

No dice que los contratos sean seguros: dice qué encontraron estas herramientas
hoy. No sustituye una auditoría externa ni los tests de invariantes
(`contracts/test/invariants/`), que son la otra mitad de la evidencia.
