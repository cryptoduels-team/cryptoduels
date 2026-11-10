# Playwright 1.65 — Breaking Changes for CryptoDuels

Source: [Playwright v1.65.0 release](https://github.com/microsoft/playwright/releases)

## Breaking changes (7 total)

### 1. `inert` attribute affects locator behavior

Locators no interactúan con elementos marcados con `inert`. Si los tests hacían click en elementos con `inert` (modal dialogs, disabled states), fallarán.

**Migración**: Quitar `inert` de elementos interactivos, o usar `.locator()` con options explícitas.

### 2. RFC 6265 cookies compliance

Cambio en el protocolo de cookies siguiendo RFC 6265. Cookies de sesión SIWE pueden verse afectadas si usan atributos no estándar.

**Migración**: Verificar que las cookies de sesión SIWE usan atributos RFC 6265 compliant (`Secure`, `HttpOnly`, `SameSite`).

### 3. Aria snapshots formato nuevo

`toHaveAriaSnapshot()` usa nuevo formato de snapshot. Los snapshots existentes pueden no coincidir.

**Migración**: Actualizar snapshots con `pnpm test:update-snapshots`.

### 4. `failures` reporter

Nuevo reporter que genera reporte detallado de fallos. No es breaking, pero es una nueva feature opcional.

### 5. `-exclusive-` lock

Nuevo lock mechanism para evitar tests concurrentes conflictivos. No breaking, pero útil en CI con sharding.

### 6. `request.setExtraHTTPHeaders()` default headers change

Las headers por defecto del request context cambian. Verificar tests que dependen de headers específicos.

### 7. `page.route()` callback no-await

`page.route()` ya no espera al callback async por defecto. Si los tests dependen de async handlers, pueden necesitar `.continue()` explícito.

## Relevantes para CryptoDuels

| Cambio | Zona afectada | Prioridad |
|---|---|---|
| `inert` | Web E2E tests (modal dialogs, wallet modals) | Alta |
| RFC 6265 cookies | WS auth tests, SIWE session cookies | Media |
| Aria snapshots | Accessibility E2E tests | Media |
| `page.route()` async | API mocking en E2E | Baja |

## References

- [Playwright v1.65.0 release notes](https://github.com/microsoft/playwright/releases)
- [Playwright docs](https://playwright.dev/)