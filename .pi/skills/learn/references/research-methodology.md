# Research Methodology

Tecnicas de investigacion organizadas por fuente para maximizar calidad de resultados.

## Context7: Documentacion Oficial

### Buenos queries

- Especificos con accion: `"How to configure VRF consumer in Solidity"`
- Focalizados en patron: `"UUPS upgradeable proxy pattern OpenZeppelin"`
- Con version: `"Wagmi v2 useContractWrite configuration"`

### Malos queries

- Demasiado amplios: `"everything about Solidity"`
- Demasiado vagos: `"how to use it"`
- Sin contexto: `"middleware"` (middleware de que?)

### Si `resolve-library-id` no encuentra

1. Probar nombres alternativos:
   - Nombre del paquete npm: `@openzeppelin/contracts` → `openzeppelin`
   - Nombre del proyecto: `hardhat` → `hardhat`
   - Organizacion: `sky-mavis/tanto-widget`
2. Probar el framework padre si es un sub-modulo
3. Si nada funciona → marcar como "sin Context7" y pasar a webfetch

### Extraccion de insights

De cada respuesta de Context7, extraer:
- **Patrones de uso**: como se usa tipicamente
- **Configuracion**: opciones clave y defaults
- **Gotchas**: advertencias o comportamientos inesperados
- **Migracion**: cambios entre versiones recientes
- **Integracion**: como se conecta con otras librerias

## webfetch: Conocimiento Complementario

OpenCode no tiene un motor de busqueda web. Usar `webfetch` contra URLs conocidas
para complementar Context7. Construir URLs a partir del tema y framework del proyecto.

### Construccion de URLs efectivas

Priorizar el ano actual (2026) al filtrar fuentes — buscar contenido reciente:

```
webfetch: https://<framework>.com/docs/<tema>           # docs oficiales
webfetch: https://github.com/<lib>/blob/main/docs/<tema>.md  # README/docs de repos
webfetch: https://<framework>.com/blog/<tema>-guide       # blog del core team
webfetch: https://stackoverflow.com/questions/<id>/<tema>  # SO con +50 votos
```

### Combinar con stack del proyecto

CryptoDuels usa Solidity 0.8.28 + Ronin + Next.js 16:
```
webfetch: https://docs.soliditylang.org/en/latest/<tema>
webfetch: https://docs.roninchain.com/docs/<tema>
webfetch: https://nextjs.org/docs/<tema>
webfetch: https://wagmi.sh/react/<tema>
```

### Evaluacion de resultados

**Alta confianza** (usar directamente):
- Documentacion oficial del framework/libreria
- Blog posts del core team
- GitHub issues/discussions oficiales con respuesta de maintainers

**Media confianza** (verificar contra docs):
- Blogs tecnicos de empresas reconocidas (OpenZeppelin, Sky Mavis)
- Respuestas de Stack Overflow con muchos votos (+50)
- Tutoriales de autores reconocidos en el ecosistema

**Baja confianza** (solo como pista):
- Articulos genericos sin autor claro
- Tutoriales desactualizados (pre-2025)
- Respuestas con pocos votos o sin verificar

## Estrategias Fallback

### Cuando resultados son delgados

1. **Ampliar el scope**: si "ronin vrf patterns" da poco, probar "chainlink vrf advanced usage"
2. **Buscar por problema**: en vez del tema, buscar el problema que resuelve
3. **Explorar GitHub**: buscar ejemplos en repos populares que usen la tecnologia
4. **Documentacion adyacente**: si la libreria X no tiene docs, buscar la libreria Y que la inspiro

### Cuando hay informacion contradictoria

1. Priorizar la fuente mas reciente (2025-2026)
2. Priorizar documentacion oficial sobre blogs
3. Si ambas fuentes son oficiales, priorizar la mas especifica al caso de uso
4. Cuando la contradiccion es genuina (ej: bug conocido), documentar ambas perspectivas

## Presupuesto de Investigacion

| Modo | Context7 queries | webfetch queries | Tiempo esperado |
|------|-----------------|-------------------|-----------------|
| Normal | 2-3 | 2-4 | 3-5 min |
| `--shallow` | 1 | 2 | 1-2 min |
| Sin Context7 | 0 | 4-6 | 3-5 min |

Maximo total de fetches por investigacion: 9 (3 Context7 + 6 webfetch).
Si con 9 fetches no hay suficiente material → el tema probablemente necesita subdivision.
