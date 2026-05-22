# Trusted Sources — Bypass de Deployment Protection con OIDC

> Añadido: 2026-05-22. Fuente: [vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/trusted-sources](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/trusted-sources)

Lanzado el 13-may-2026. Reemplaza el uso de `Protection Bypass for Automation` (secret de larga duración) con tokens OIDC de corta duración. No expone el deployment a internet público.

## Cuándo usarlo (CryptoDuels)

- CI/CD en GitHub Actions necesita acceder a un preview deployment protegido.
- Un Vercel Function necesita llamar a otra Function del mismo proyecto sin secret compartido.
- Cross-project: worker de Railway → preview de `apps/web` para health checks.

## Cómo funciona

Cada request lleva el OIDC token en el header `x-vercel-trusted-oidc-idp-token`. Vercel valida:
1. Firma válida para el emisor configurado.
2. Claims requeridos coinciden.
3. Entorno del deployment coincide con la regla.

Si falla cualquier check → cae a las otras reglas de Deployment Protection del proyecto.

## Configuración en Dashboard

**Para GitHub Actions:**
1. Dashboard → Project → Settings → Deployment Protection
2. Trusted Sources → External Services → **Add** → seleccionar **GitHub Actions**
3. El formulario guiado rellena los claims automáticamente.

**Para proyecto Vercel cruzado (mismo equipo):**
- Auto-acceso: por defecto, un proyecto puede llamar sus propios deployments.
- Cross-project: añadir en Trusted Sources el proyecto origen.

**Para proveedor OIDC personalizado (GitLab self-hosted, Railway, etc.):**
- Usar la opción "Custom" con la issuer URL de la instancia.
- GitLab.com: usar la plantilla de GitLab CI (issuer `https://gitlab.com`).

## Relación con Protection Bypass for Automation

Trusted Sources es la vía **recomendada**. El legacy `VERCEL_AUTOMATION_BYPASS_SECRET` sigue funcionando pero no se recomienda para nuevas integraciones.

## Referencia

- [Docs: Trusted Sources](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/trusted-sources)
- [Changelog: Trusted Sources for Deployment Protection (13-may-2026)](https://vercel.com/changelog/trusted-sources-for-deployment-protection)
- [Docs: Deployment Protection](https://vercel.com/docs/deployment-protection)
