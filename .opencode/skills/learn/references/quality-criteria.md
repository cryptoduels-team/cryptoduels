# Quality Criteria

Rubrica de validacion para skills generadas por `/learn`.

## Rubrica de Evaluacion

### 1. Frontmatter

| Criterio | Pasa | Falla |
|----------|------|-------|
| Campo `name` presente | `name: ronin-vrf` | Sin campo name |
| Formato kebab-case | `my-topic-name` | `myTopicName`, `My Topic` |
| Campo `description` presente | Descripcion clara con triggers | Sin descripcion o generica |
| Solo campos permitidos | `name`, `description` | Otros custom |
| Descripcion < 1024 chars | Concisa y util | Demasiado larga o vacia |

### 2. Estructura

| Criterio | Pasa | Falla |
|----------|------|-------|
| SKILL.md < 500 lineas (excepcion: meta-skills) | 200-400 lineas tipico | 600+ lineas sin references |
| References < 300 lineas c/u | Contenido enfocado | Archivo monolitico |
| Sin archivos innecesarios | Solo SKILL.md + references/ | README, CHANGELOG, etc. |
| Sin directorios vacios | Cada dir tiene contenido | references/ vacio |

> **Excepcion de meta-skills**: Las meta-skills (`learn`, `enforce-skills`,
> `skill-creator`, `skill-sync`, `update-skills`) estan exentas del limite de
> 500 lineas — su complejidad de pipeline requiere mas lineas. Aplicar juicio
> sobre si el contenido es esencial vs prescindible.

### 3. Test de Concision

Antes de incluir cualquier contenido, aplicar este filtro:

> "Claude ya sabe esto?"

- **Si la respuesta es SI** → NO incluir. Claude tiene conocimiento extenso de librerias populares.
- **Si la respuesta es PROBABLEMENTE** → Incluir solo si hay gotchas o versiones recientes.
- **Si la respuesta es NO** → Incluir con ejemplos.

**Ejemplos de contenido a EXCLUIR:**
- "Solidity es un lenguaje de programacion para smart contracts"
- "mapping es una estructura de datos clave-valor"
- Sintaxis basica que esta en cualquier tutorial

**Ejemplos de contenido a INCLUIR:**
- Cambios en la API de Ronin VRF entre versiones
- Gotchas especificos de UUPS + VRF integration
- Patrones de integracion no obvios entre OpenZeppelin y Ronin
- Configuracion especifica para el entorno del proyecto (Ronin chain)

### 4. Test de Relevancia

Los ejemplos de codigo deben usar el stack del proyecto cuando sea posible:

| Stack del proyecto | Ejemplo relevante | Ejemplo irrelevante |
|-------------------|-------------------|---------------------|
| Solidity 0.8.28 | UUPS proxy patterns | Truffle patterns |
| Ronin VRF | `rawFulfillRandomSeed` | Chainlink VRF v2 |
| Next.js 16 App Router | Server Components, `proxy.ts` | Pages Router |
| Wagmi v2 + viem | `useContractRead`, `writeContract` | ethers.js patterns |
| ws (Node.js) | Raw WebSocket | Socket.IO patterns |

Si el tema no se relaciona con el stack del proyecto, los ejemplos deben ser genericos pero modernos.

### 5. Test de Completitud

Una skill bien creada debe cubrir estas areas (cuando apliquen):

- [ ] **Conceptos clave**: lo que Claude necesita saber para usar el tema correctamente
- [ ] **Patrones**: como se usa en la practica, con ejemplos
- [ ] **Anti-patrones**: que NO hacer y por que
- [ ] **Decision tree**: cuando usar X vs Y (si hay alternativas)
- [ ] **Integracion**: como conecta con el stack del proyecto
- [ ] **Troubleshooting**: errores comunes y soluciones (si hay gotchas conocidos)

No todas las skills necesitan todas las secciones.

## Budget de Lineas

| Componente | Normal | Shallow |
|-----------|--------|---------|
| SKILL.md total | 200-400 | 100-150 |
| Cada reference | 100-300 | N/A |
| Frontmatter | 5-8 | 5-8 |
| Seccion mas larga | < 80 lineas | < 40 lineas |

## Checklist Final (Step 7)

```
[ ] SKILL.md < 500 lineas (excepcion: meta-skills sin limite estricto)
[ ] No hay TODOs, FIXMEs, o placeholders "[...]"
[ ] Todos los archivos referenciados en "Mapa de Contenido" existen
[ ] Ejemplos de codigo son sintacticamente correctos
[ ] Descripcion del frontmatter incluye triggers de uso claros
[ ] Si hay references/, cada archivo tiene contenido sustancial (>30 lineas)
```
