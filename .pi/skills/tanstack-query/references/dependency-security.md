# TanStack Query — Dependency Security

Advisories que afectan a paquetes del ecosistema TanStack Query, con el veredicto para CryptoDuels. Copiado íntegro de SKILL.md; la política de la dependencia (pin, deprecaciones) vive en SKILL.md.

Load when: evaluando añadir un paquete `@tanstack/*` (vía `evaluate-dependency`) o auditando la dependencia.

---

## Seguridad de la dependencia

`CVE-2024-24558` (GHSA-997g-27x8-43rf, High 8.2) afecta solo a
`@tanstack/react-query-next-experimental >=5.0.0` (parcheado en `>=5.18.0`).
**N/A en CryptoDuels**: el repo usa `@tanstack/react-query` directo con App Router, no el paquete
experimental. Si alguien lo añade, tiene que ser `>=5.18.0`.
[fuente](https://github.com/TanStack/query/security/advisories/GHSA-997g-27x8-43rf)
