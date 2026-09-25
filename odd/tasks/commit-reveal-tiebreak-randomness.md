# El desempate de CommitRevealResolver usa aleatoriedad sesgable

## Como aparecio

El triage de los hallazgos de Slither del 2026-09-25
(`docs/security/slither-triage.md`) empezo por dos `incorrect-equality` en
`_resolve` y termino encontrando un problema real al lado de ellos. El detector
apuntaba al lugar correcto por el motivo equivocado: la igualdad entre
elecciones reveladas es un falso positivo, pero la rama que se activa **cuando
esa igualdad se cumple** si es un problema.

## El hecho

```solidity
if (c1 == c2) {
    // Tie: use block.prevrandao (EIP-4399) for post-L2 tiebreak.
    // blockhash() is unreliable post-L2 (256-block window = ~38s at 150ms/block).
    uint256 tiebreaker = uint256(keccak256(abi.encodePacked(block.prevrandao, duelId)));
    winner = tiebreaker % 2 == 0 ? p1 : p2;
}
```

`block.prevrandao` (EIP-4399) **no es una fuente de aleatoriedad segura y es
sesgable por quien produce el bloque**. EIP-4399 lo dice de forma explicita, y en
un L2 la exposicion es mayor: Ronin es una cadena OP Stack, asi que el secuenciador
controla la produccion de bloques y puede influir en el valor dentro de su latitud
de ordenacion. La decision sesgable es **un solo bit** (`% 2`) y lo que decide es
el pago del bote completo cuando ambos jugadores empatan.

Gravedad: **Media**. Hace falta un productor de bloques dispuesto a actuar y la
ganancia esta acotada por los limites de tier, pero la clase de adversario no es
hipotetica en un L2 con un unico secuenciador, y el camino es adyacente a fondos.

Lo que el comentario del codigo justifica es la eleccion de `prevrandao` **frente a
`blockhash`** (que es poco fiable post-L2 por la ventana de 256 bloques). No aborda
el sesgo, que es la propiedad que importa para un resultado pagado.

## Segundo hueco: el camino del empate no tiene tests

`contracts/test/commit-reveal-resolver.test.ts` cubre camino feliz (P1 y P2 ganan),
salt/choice incorrectos, doble commit, binding de `msg.sender` y `duelId`, timing de
reveal y los dos timeouts. **Ningun caso ejercita `c1 == c2`**. Una rama adyacente a
fondos sin cobertura es donde se esconden las regresiones, y ademas hace imposible
demostrar que un arreglo del desempate funciona.

## Opciones, con su coste

| Opcion | Como | Ventajas | Coste / riesgo |
|---|---|---|---|
| A. Regla determinista: gana quien revelo **primero** | Registrar el bloque/jugador del primer reveal y usarlo en el empate | Sin aleatoriedad, verificable on-chain, no hay nada que sesgar; barato | Cambia el producto: incentiva revelar temprano; requiere decision de producto |
| B. VRF para el desempate | Pedir semilla VRF y usarla en el empate | Aleatoriedad real, es el estandar de la industria para resultados pagados | Una peticion VRF por duelo empatado: latencia + gas; el resolutor hoy no recibe semilla |
| C. Sin ganador en empate | Devolver la entrada a ambos (o dejar el duelo para repetir) | Sin aleatoriedad y sin sesgo; el mas simple de razonar | Cambia el producto: un empate deja de resolverse en el momento |

**Recomendacion**: **A** si el producto acepta "gana quien revela primero" (es la
unica que elimina la aleatoriedad por completo y no anade coste on-chain), y **B**
si el producto exige un desempate aleatorio. **C** es la mas honesta si no hay
apetito por cambiar las reglas ahora: convertir un desempate sesgable en un empate
declarado es estrictamente mejor que un ganador influenciable.

Lo que **no** es aceptable es dejarlo como esta: un bit derivado de `prevrandao`
decidiendo el pago del bote.

## Alcance propuesto

1. Decidir la regla (producto, no ingenieria) entre A, B y C.
2. Implementar la regla elegida en `_resolve`, respetando CEI y sin cambiar el
   layout de storage.
3. Anadir los tests que hoy no existen para la rama del empate, incluida una prueba
   negativa que demuestre que un `prevrandao` manipulado no cambia el resultado.
4. Actualizar el NatSpec de `_resolve`: hoy promete "ties are broken by
   block.prevrandao", y debe decir la regla vigente.
5. Registrar la decision en el triage (`docs/security/slither-triage.md`).

## Restricciones a respetar

- **Layout de storage**: `CommitRevealResolver` es UUPS. Cualquier cambio pasa por
  `pnpm run storage:check` en `contracts-tests.yml`; no se tocan slots existentes.
- **Code freeze** (`docs/security/code-freeze.md`): durante la ventana de 7 dias
  previa a un deploy, solo hotfixes de seguridad aprobados por un owner del
  multisig. Si el arreglo entra en esa ventana, es un hotfix y necesita esa
  aprobacion.
- **Consistencia entre capas**: si cambia la regla del empate, el frontend
  (`apps/web/src/games/commit-reveal/determine-winner.ts`) y sus tests deben
  reflejar la misma verdad, porque hoy replican la formula del contrato.
- El gate de Slither (`slither.yml`) ya bloquea HIGH; este hallazgo es MEDIUM, asi
  que no bloquea por si mismo y por eso necesita entrada explicita.

## Criterio de cierre

1. La rama del empate tiene tests, y uno de ellos es una prueba negativa con
   `prevrandao` controlado que demuestra que no cambia el ganador.
2. `pnpm run storage:check` sigue pasando: el layout no cambio.
3. El NatSpec de `_resolve` describe la regla real.
4. `docs/security/slither-triage.md` recoge la decision y su razon.
