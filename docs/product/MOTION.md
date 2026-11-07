# Movimiento

> **Status: normative** · **Clase N** · Versión **1.0** · 2026-11-07 · Owner: director técnico
>
> **Qué gobierna este documento.** Cuándo una animación se justifica, qué se le exige y qué se le
> perdona. Las cifras concretas —duraciones, curvas— no se escriben aquí: viven en
> `design/HANDOFF-v2.md` §3.5 y las comprueba un test (`apps/web/src/shared/lib/motion-tokens.test.ts`),
> que es el único sitio donde se pueden hacer cumplir. Si la tabla del diseño y los tokens discrepan,
> gana el test y hay que corregir el documento, como en cualquier ficha desactualizada.
>
> **Por qué existe.** El código llegó a tener tres contratos de duración a la vez, seis curvas y
> cuarenta y nueve transiciones con números escritos a mano. Nadie estaba violando una regla, porque
> no había ninguna escrita. Este documento es esa regla.

---

## 1. Una animación se justifica o se borra

Toda animación de esta interfaz hace al menos una de estas tres cosas:

1. **Conectar un estado con su consecuencia.** El elemento se transforma en el resultado de la acción
   del jugador, para que el modelo mental no tenga que reconstruirse.
2. **Orientar.** Decir dónde estaba el usuario y dónde ha llegado.
3. **Guiar la atención** a lo que acaba de cambiar y le importa.

Si no hace ninguna de las tres, se borra. No hay cuarta categoría llamada «se siente vivo».

Corolario incómodo y deliberado: lo que el jugador hace decenas de veces al día no se anima. Una
animación que se repite cien veces deja de ser un detalle y se convierte en una espera.

## 2. El movimiento es lo que se quita; el resultado no

Con `prefers-reduced-motion` activo, un duelo **sigue revelando su resultado**. Lo que desaparece es
el viaje: giros, desplazamientos, escalados, bucles de suspense. Sustituirlos por opacidad es
suficiente; negar la información no lo es.

La preferencia se resuelve en un solo sitio,
`apps/web/src/shared/lib/reduced-motion.ts`, que:

- obedece la preferencia del sistema operativo,
- deja que la página la fuerce con `data-reduce-motion="true"`, y
- deja que la página la anule con `data-reduce-motion="false"` para quien decide que aquí sí quiere
  las animaciones.

Ningún componente resuelve la preferencia por su cuenta. Copiar esa consulta es cómo se llega a dos
comportamientos distintos en la misma pantalla.

## 3. Lo que nunca se anima

- **Layout.** Ni `width`, ni `height`, ni márgenes, ni `padding`. Se anima `transform` y `opacity`
  porque son las dos propiedades que el compositor resuelve sin recalcular. Mover layout rompe CLS,
  que es una métrica que se mide y se penaliza.
- **`will-change` como propiedad permanente de una clase.** Promociona una capa para siempre, en todos
  los elementos que lleven esa clase, animen o no. Se usa solo mientras una animación corre de verdad,
  y si no hay problema de rendimiento medido, no se usa.
- **Lo que compite con la acción del usuario.** Un scroll, un foco o un cambio de ruta que el usuario
  pidió no se retrasa para que una animación termine. Si la animación estorba, la animación sobra.

## 4. Bucles y feedback

- Un **bucle automático** (spinner, pulso de espera) va en `linear`. `ease-out` dentro de un bucle
  produce un tirón perceptible en cada ciclo: la curva describe un final, y un bucle no tiene final.
- El **feedback de interacción** (hover, press) usa `ease-out`: responde al instante y frena al
  llegar, que es como se comporta un objeto real al que se empuja.
- **Revelado con duración, micro-interacción con muelle.** Un resultado que aparece
  (un número, un marcador, el momento en que se decide el duelo) usa los tokens de
  duración. Los presets de `spring` son para lo que responde al dedo — press,
  hover, rebote de un dado — donde la sensación física importa más que el reloj.
  Mezclar los dos para el mismo momento es cómo se acaba con dos animaciones que
  quieren decir lo mismo y se sienten distintas.
- La **duración de una fase de juego no es una duración de interfaz**. Los 2 000 ms de suspense y los
  1 500 ms de giro de una moneda son jugabilidad: se declaran en el componente, con un comentario que
  dice que están fuera de este contrato, y no entran en el techo de 300 ms de la interfaz.

## 5. Cómo se comprueba

| Qué | Dónde |
|---|---|
| Duraciones, curvas y techo de 300 ms | `apps/web/src/shared/lib/motion-tokens.test.ts` |
| Paridad entre los tokens de TypeScript y las variables CSS de `app/tokens/base.css` | el mismo archivo |
| Que un preset de spring no pase de 300 ms | `apps/web/src/shared/lib/motion.test.ts` |
| Que el resultado se revele sin movimiento | el test de cada animación de juego y el de cada máquina de fases |
| Que ninguna variable CSS quede referenciada sin definir, y que no exista una segunda escala | `apps/web/src/shared/lib/css-motion-integrity.test.ts` |
| Que ningún componente escriba su propia duración y que todo bucle sea `linear` | `apps/web/src/shared/lib/motion-discipline.test.ts` |

Lo que ningún test puede comprobar —si la animación conecta algo, si el resultado basta para entender
la jugada— se revisa leyendo esto, no ejecutando un gate.

## 6. Alcance

Este contrato gobierna la interfaz de producto: todo lo que se anima con Motion
(`motion/react`) y las transiciones CSS de `app/globals.css` y `app/tokens/`.

**Queda fuera, a propósito:** la narrativa de scroll de la landing
(`apps/web/src/landing/**`), que es GSAP y no una transición de interfaz — ahí la
duración la marca el scroll, no un reloj. El test de disciplina excluye esa carpeta
con esa razón escrita, no con un `ignore` mudo.

**También queda fuera:** la duración de las fases de un juego, que es jugabilidad y
se declara en el componente (§4).
