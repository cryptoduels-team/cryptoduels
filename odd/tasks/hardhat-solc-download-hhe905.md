# HHE905: el compilador no se descarga porque un override de CVE rompe undici

## Sintoma

`hardhat compile` en `contracts/` falla siempre con:

```
Error HHE905: Couldn't download compiler version list. Please check your
internet connection and try again.
```

El mensaje apunta a la red. La red no tiene nada que ver: `curl`, `gh` y `pnpm`
alcanzan `binaries.soliditylang.org` sin problema. La consecuencia real es que
**el toolchain de contratos no puede reconstruirse desde cero en CI**: sin
descargar la lista de versiones ni el solc 0.8.28, `hardhat compile` no produce
`generated/artifacts`, y sin esos artefactos el `tsc` de contratos no puede
pasar en un checkout limpio.

## Causa raiz (medida)

La cadena de errores del propio Hardhat, con `--show-stack-traces`:

```
HHE905
  [cause]: DownloadError: Failed to download file from https://binaries.soliditylang.org
    [cause]: RequestError: Failed to make GET request
      [cause]: TypeError: undici.interceptors.responseError is not a function
```

No es red, ni DNS, ni TLS, ni proxy: es una incompatibilidad de libreria
**dentro del proceso**. El downloader vive en
`node_modules/hardhat/node_modules/@nomicfoundation/hardhat-utils/dist/src/internal/request.js`
y llama a `interceptors.responseError`, una API que **solo existe en undici 7**
(en 6 existia `throwOnError`, eliminado en 7.0.0).

Estado del arbol medido:

| Elemento | Version | Declara / resuelve |
|---|---|---|
| `hardhat` | 3.17.0 | depende de `hardhat-utils: ^4.2.0` |
| `hardhat-utils` (copia anidada de hardhat) | **4.2.0** | declara `undici: ^7.29.0` |
| `undici` (copia anidada de hardhat) | **6.28.1** | `responseError: undefined` |
| `undici` (raiz) | 7.29.1 | `responseError: function` |

Frontera de versiones, comprobada contra el registro:

```
hardhat-utils 4.1.7 / 4.1.8 / 4.1.9  ->  undici ^6
hardhat-utils 4.2.0 / 4.3.0          ->  undici ^7.29.0   <- arreglo upstream
```

El culpable es el override de `pnpm-workspace.yaml`:

```yaml
"@nomicfoundation/hardhat-utils>undici": "^6.28.0"
```

Un override **reemplaza el especificador declarado**, no lo satisface: por eso la
copia 4.2.0, que exige `^7.29.0`, termina usando 6.28.1. El override se anadio
como suelo de CVE cuando hardhat-utils era 4.1.x (`^6.27.0`), y quedo obsoleto en
silencio al subir hardhat-utils a 4.2.0.

Referencia de la frontera de API: la propia release de Undici v7 documenta que
`interceptors.responseError()` sustituye a `throwOnError`, eliminado en 7.0.0
(blog de Platformatic, 29-oct-2025).

## Arreglo

Quitar el override anidado. El suelo global `"undici": "^7.29.1"` ya cubre todas
las copias de `hardhat-utils`, satisface el `^7.29.0` que declara 4.2.0, y deja
**una sola generacion de undici** en el arbol en vez de dos.

## Criterio de cierre

1. `pnpm why undici` resuelve a una unica 7.29.1 (es el propio gate de
   aceptacion que documenta `pnpm-workspace.yaml` para los overrides).
2. `hardhat compile` descarga la lista de versiones y solc 0.8.28 y compila.
3. `tsc --noEmit` de contratos pasa con los artefactos generados, que es lo que
   hace `contracts-tests.yml`.

## Lo que aprende este caso

Un error cuyo texto dice "revisa tu conexion" puede ser un `TypeError` de una
libreria. Cuando un fallo apunta a una frontera externa, la primera pregunta no
es "que pasa con la red", sino **"que dice la causa encadenada"**:
`--show-stack-traces` costo un comando y ahorro horas de diagnostico de red.
Segundo aprendizaje: los overrides de seguridad se **revisan cuando sus
dependientes suben de version**, porque sustituyen el especificador y pueden
dejar a un paquete usando una API que ya no existe.
