# Railway Metal — Referencia

> Railway Metal: infraestructura propia de Railway (hardware + red propios). GA desde jul 2025. Fuente: [docs.railway.com/railway-metal](https://docs.railway.com/railway-metal)

## Qué es

Railway dejó de depender exclusivamente de GCP/AWS ("burst cloud") y construyó su propio hardware colocado en datacenters propios. Esto desbloquea funciones que no eran posibles alquilando infraestructura ajena.

## Regiones Metal

| Plan | Acceso a regiones Metal |
|------|------------------------|
| Trial / Hobby | **Sí** — US, Europa, SE Asia |
| Pro / Enterprise | Sí — todas las regiones Metal |
| Legacy (no Metal) | Solo Pro y superior |

> Antes de Metal, las regiones eran Pro-only. Con Metal GA, **Hobby puede elegir región** dentro del catálogo Metal.

## Mejoras de precio/performance

| Métrica | Metal vs pre-Metal |
|---------|--------------------|
| Network egress | Hasta 50% menos ($0.05/GB vs $0.10/GB) |
| Disk usage | Hasta 40% menos |
| CPU | Mayor core count + mejor performance por core |
| Disk I/O | NVMe SSDs en todos los hosts Metal |

## Funciones desbloqueadas por Metal

| Función | Estado (may 2026) | Nota |
|---------|--------------------|------|
| **Anycast Edge Network** | GA | Tráfico público enrutado por red anycast Railway. Menos latencia, mejor routing. Visible en Service Settings → Public Network |
| **Static Outbound IPs** | GA (Pro) | IPv4 estática por región. Activar en Settings → Networking → Enable Static IPs. **Solo outbound** — no recibe tráfico inbound |
| **Static Inbound IPs** | Anunciado | En el roadmap Metal; no documentado como GA aún |
| **HA Volumes** | Anunciado | En el roadmap Metal; actualmente volumes siguen bloqueando zero-downtime deploys (single-mount) |
| **High-Availability Postgres** | GA | Postgres multi-AZ con un click (no aplica a volumes genéricos) |

> **Importante para CryptoDuels**: Los volumes siguen requiriendo downtime en redeploy (single-mount). La referencia a "HA Volumes" en el marketing de Metal es una capacidad futura, no disponible hoy. Usar Redis externo para estado crítico del worker.

## GCP Outage — 19-may-2026

Aunque Railway Metal está en producción, el **control plane de Railway** (dashboard API, routing tables del edge) seguía corriendo en GCP. Cuando GCP suspendió la cuenta Railway:

- Workers en Metal y AWS seguían ejecutándose
- Los edge proxies fallaron al expirar el cache de rutas (dependen del control plane GCP)
- **~8 horas** de plataforma inaccesible para todos los usuarios

Post-mortem oficial: [blog.railway.com/p/incident-report-may-19-2026-gcp-account-outage](https://blog.railway.com/p/incident-report-may-19-2026-gcp-account-outage)

**Actualización post-incidente (may 2026)**: Railway completó el cutover a un **network router distribuido**. Tráfico ahora puede redirigirse vía enlaces de backup entre Metal/AWS/GCP si un cloud falla. El control plane completo (dashboard API, auth) aún está en proceso de migración fuera de GCP — no eliminado del todo.

**Lección para CryptoDuels**: el worker sigue debiendo ser idempotente y reconstruir estado desde on-chain al arrancar. La resiliencia mejoró (data-plane), pero no está garantizada (control-plane parcial). No depender de Railway uptime para la correctness del juego.

## Migración a Metal

Si un servicio fue creado antes de la migración (jul 2025), puede estar en infraestructura legacy:

1. Dashboard → Service → Settings → Scale → Regions
2. Seleccionar región con tag "Metal (New)"
3. Si hay problemas: botón Rollback en el banner, o revertir a región sin tag Metal

## Anti-patrones relacionados

| Evitar | Alternativa |
|--------|-------------|
| Asumir zero-downtime con volumes en Metal | Volumes siguen siendo single-mount; usar Redis/DB externo para estado |
| Usar static outbound IP para recibir tráfico | Solo es outbound; para inbound, usar dominio público o TCP proxy |
| Desplegar en legacy region si necesitas múltiples regiones en Hobby | Migrar a región Metal — disponible para Hobby |
