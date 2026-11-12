> Source: GoogleChrome/modern-web-guidance — security/sanitize-untrusted-html, security/secure-external-subresources
> Verified: 2026-11-11 (against the guide text; browser support NOT re-verified)

<!-- HARVESTED from GoogleChrome/modern-web-guidance (2026-11). Trust level: partially verified —
     motion and INP were read from the guide text; sanitize/SRI, forms and token claims came from
     a subagent survey. Validate against the upstream guide before acting on the unverified half. -->

# HTML no confiable y subrecursos externos

Origen: GoogleChrome/modern-web-guidance (`security/sanitize-untrusted-html`,
`security/secure-external-subresources`), 2026-11. Contraste aplicado contra este repo.

## Inserta HTML no confiable sin `innerHTML`

**Soporte**: `setHTML()`/`Sanitizer` no es universal — llegó después a Safari que a
Chromium. Detecta antes de confiar: `typeof Element.prototype.setHTML === 'function'`,
y el fallback de abajo es obligatorio, no teórico.

`innerHTML` es el sumidero clásico de DOM-XSS. La plataforma ya tiene la API
nativa: `Element.setHTML()` con un `Sanitizer`, o `Document.parseHTML()`. Es
*parseo seguro por construcción*, no escapado manual.

```js
const sanitizer = new Sanitizer({
  allowElements: ['b', 'i', 'a'],
  allowAttributes: { a: ['href'] },
});
el.setHTML(untrusted, { sanitizer });
```

Reglas para este repo:

- **Nunca** `dangerouslySetInnerHTML` con datos de usuario. El único uso admitido
  hoy es JSON-LD construido con literales estáticos (`apps/web/app/layout.tsx:131`),
  ya marcado con `biome-ignore` y `nonce`. Si algún día entra HTML de un tercero
  (un perfil, un nombre con formato, un mensaje de chat), pasa por `setHTML()`.
- `setHTML()` necesita soporte: si el navegador no lo tiene, el fallback es
  DOMPurify con `RETURN_TRUSTED_TYPE: true`, y **nunca** un `innerHTML` desnudo.
- Con Trusted Types en la CSP (`require-trusted-types-for 'script'`), el
  navegador convierte cada sumidero no migrado en un error visible en lugar de un
  fallo silencioso. Es la sección "Trusted Types" de `SKILL.md`.

## Subrecursos externos: SRI obligatorio

Todo `<script>`, `<link rel=stylesheet|preload>` servido desde un origen que no
controlamos lleva:

```html
<script src="https://cdn.example/x.js"
        integrity="sha384-…"
        crossorigin="anonymous"
        referrerpolicy="no-referrer"></script>
```

- `integrity`: fija el hash exacto; un CDN comprometido no puede servir otro
  cuerpo.
- `crossorigin="anonymous"`: sin él el navegador no puede comparar el hash en
  peticiones cross-origin, y SRI falla en silencio.
- `referrerpolicy="no-referrer"`: no filtra la URL de la app al CDN.

El overlay de desarrollo `react-scan` ya cumple: versión fijada, `integrity` sha384,
`crossorigin` y `referrerpolicy` (`apps/web/app/layout.tsx`, bloque del script).
Cualquier subrecurso nuevo desde un CDN entra con los tres atributos o no entra.
Si se mantiene, se le añade el hash; si estorba, se elimina.
