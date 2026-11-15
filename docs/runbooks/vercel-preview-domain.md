# Dominio propio para los previews de Vercel

> **Clase: R (recetario)**

Por qué existe este recetario: el worker autentica con **dominio exacto**. Un
comodín `*.vercel.app` convertiría cualquier proyecto gratuito de Vercel en un
dominio de autenticación válido, que es justo el agujero que se cerró
(`fix/security-ws-hardening`). Pero QA necesita iniciar sesión desde un preview,
así que el preview recibe un **dominio propio que controlamos**:
`preview.cryptoduels.gg`.

El worker ya lo acepta por defecto, en las dos listas:

- `SIWE_DOMAINS` → `preview.cryptoduels.gg` (identidad)
- `ALLOWED_ORIGINS` → `https://preview.cryptoduels.gg` (origen del WebSocket)

Lo único que falta es que ese nombre apunte a un despliegue de preview.

## 1. DNS

Los registros que pide Vercel, tal como los devuelve `vercel domains inspect`
(verificado el 2026-11-15; no de memoria):

```
cryptoduels.gg.          A      76.76.21.21
preview.cryptoduels.gg.  A      76.76.21.21
```

La alternativa es delegar el dominio a los nameservers de Vercel
(`ns1.vercel-dns.com`, `ns2.vercel-dns.com`), y entonces los registros se crean
desde Vercel. Vercel termina el TLS; no hay certificado que instalar a mano.

El dominio está registrado en un **registrador externo**: hasta que esos dos
registros existan allí, `vercel domains verify` responde `action_required` con
`invalid_configuration`, y `cryptoduels.gg` no resuelve.

## 2. Atar el dominio al entorno Preview

Según la documentación oficial ([Assigning a domain to a Git
branch](https://vercel.com/docs/domains/working-with-domains/assign-domain-to-a-git-branch),
actualizada el 2026-02-27):

1. Dashboard → el proyecto → **Settings** → **Domains**.
2. Añadir `preview.cryptoduels.gg` si todavía no está.
3. En ese dominio, **Edit** → sección **Connect to an environment** → **Preview**.
4. En **Git Branch**, el nombre de la rama cuyos despliegues quieres servir ahí.

Por API es el mismo cambio, con el endpoint `PATCH` de *Update a project domain*.

**Qué rama elegir.** Una rama estable (por ejemplo `preview`) da un entorno de QA
con URL fija, que es lo útil para probar a mano. Los PR sueltos siguen teniendo su
URL efímera; si alguno necesita iniciar sesión de verdad, se añade su hostname a
`SIWE_DOMAINS` en ese despliegue — nunca se abre el comodín.

## 3. Variables de entorno del preview

El preview habla con el **worker de producción** (o con el de QA) por
`NEXT_PUBLIC_WS_URL`. No hay que tocar `SIWE_DOMAINS` del worker si el dominio es
el de por defecto; solo si se usa otro distinto:

| Variable | Dónde | Valor |
|---|---|---|
| `SIWE_DOMAINS` | worker | incluye el hostname exacto del preview |
| `ALLOWED_ORIGINS` | worker | incluye `https://<hostname>` |
| `NEXT_PUBLIC_WS_URL` | preview (Vercel) | el worker al que debe conectar |

## 4. Cómo se comprueba

```bash
# 1. El origen del preview está permitido (upgrade aceptado, no 403)
curl -i -o /dev/null -w '%{http_code}\n' \
  -H 'Upgrade: websocket' -H 'Connection: Upgrade' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
  -H 'Origin: https://preview.cryptoduels.gg' \
  https://worker-production-93ca.up.railway.app/ws

# 2. El login funciona de verdad en el navegador
#    Abrir https://preview.cryptoduels.gg/lobby, conectar billetera y firmar.
#    La billetera debe mostrar `preview.cryptoduels.gg` en el mensaje, y la
#    consola del worker debe registrar auth:success con esa dirección.
```

Caso contrario obligatorio: un preview de Vercel **sin** dominio propio
(`*.vercel.app`) debe seguir **sin** poder autenticar. `isAllowedDomain` tiene que
devolver `false` para cualquier subdominio de `vercel.app`
(`apps/worker/src/config/siwe-domains.test.ts`).

## 5. Reversión

Quitar la asignación de rama en Vercel (el dominio vuelve a no servir previews) y,
si se quiere retirar del todo, borrar `preview.cryptoduels.gg` de
`DEFAULT_SIWE_DOMAINS` y `DEFAULT_ALLOWED_ORIGINS` en
`apps/worker/src/config/env-schema.ts`. Ningún dato queda atado: es configuración.

## Por qué no un comodín

`*.vercel.app` es un espacio de nombres que cualquiera puede ocupar gratis. Un
comodín ahí no dice «confío en mi equipo», dice «confío en el próximo que registre
un proyecto». Un dominio propio dice exactamente lo primero, y es lo que ERC-4361
espera: el `domain` que la billetera enseña al usuario tiene que ser uno conocido.
