# El gate de Slither nunca se ejecuto: clave con indentacion invalida

## Sintoma

Todos los runs de `.github/workflows/slither.yml` fallan inmediatamente, en
cada push, sin jobs, sin pasos y sin log. GitHub lo dice sin ambiguedad cuando
se abre el run:

> This run likely failed because of a workflow file issue.

Historial: **100 % de fallos** desde el 24-sep (los runs de
`fix/slither-wsl-hardening`, y despues todos los de `main`, `chore/ci-hygiene` y
`fix/hardhat-utils-undici-pin`). Es decir: el gate que introduce la propia rama
**nunca llego a analizar un solo contrato**.

## Causa raiz

`if-no-files-found` estaba indentado como hermano de `with:` en vez de como
hijo, asi que GitHub lo leia como clave de step:

```yaml
      - name: Upload Slither results JSON
        uses: actions/upload-artifact@... # v7.0.1
        with:
          name: slither-results
          path: contracts/slither-results.json
        if-no-files-found: error        # 8 espacios: invalido aqui
```

Con `actionlint`, la herramienta que implementa el esquema de GitHub:

```
slither.yml:106:9: unexpected key "if-no-files-found" for step to execute action.
expected one of "continue-on-error", "env", "id", "if", "name", "timeout-minutes",
"uses", "with" [syntax-check]
```

Consecuencia del fallo de esquema: GitHub **rechaza el archivo entero**, no solo
el paso. El run se crea y falla en el instante, sin pedir runner. Por eso el
sintoma visible es "un rojo sin nada dentro", que es la peor forma de fallo
posible: parece ruido y no se investiga.

Nota: la paradoja del caso es que un advisory anterior quito el
`continue-on-error` para que `if-no-files-found: error` dejase de ser inerte.
La intencion era correcta, pero la clave nunca estuvo en el sitio donde GitHub
la lee, asi que era inerte por un motivo distinto y el workflow completo no
corria.

## Arreglo

Mover la clave dentro de `with:`. Una linea, un nivel de indentacion.

## Auditoria de la clase, no del caso

`actionlint` sobre los 16 workflows del repo da **un unico error**: el de
`slither.yml`. El resto de la superficie de CI es valida. Es una foto util,
pero es una **foto manual**: el mismo fallo puede volver en cualquier PR que
toque un workflow, y volvera a verse como un rojo vacio.

Por eso el follow-up propuesto es un gate permanente de `actionlint` en CI,
siguiendo el patron que este repo ya usa para otras herramientas: descargar el
binario con **version y digest fijados** (no depender de que este instalado en
la maquina, que es estado, no garantia) y ejecutarlo sobre
`.github/workflows/**`.

## Criterio de cierre

1. `actionlint .github/workflows/*.yml` sale limpio.
2. Un push real produce un run de `Slither (0.11.6)` con **jobs y pasos**, no un
   fallo instantaneo; y con el JSON del analisis descargable como artefacto.
3. El primer run verde (o rojo por hallazgo HIGH real) demuestra que el gate
   analiza de verdad: hasta hoy no lo hacia.

## Lo que aprende este caso

Un workflow invalido no falla como un workflow: falla como **ausencia de
workflow**. No hay job, no hay log, no hay anotacion con el error en el paso, y
en la lista de checks de un PR ni aparece (el filtro `paths` lo excluye cuando
no se tocan contratos). Un gate de seguridad que nunca corre es peor que un gate
que falla, porque no deja rastro. La defensa es validar el archivo: los
workflows son codigo y se lintean como el codigo.
