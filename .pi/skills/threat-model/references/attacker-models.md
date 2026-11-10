# Catálogos y guías de ataque/referencia — Threat Model

## OWASP Threat Modeling Project

- **URL**: `https://owasp.org/projects/threat-modeling-project` (200, Lab Project, activo)
- **Nota**: `https://owasp.org/www-project-threat-model/` devuelve **404** — nunca usar esa URL.
- Recursos oficiales del proyecto: OWASP Threat Dragon, PyTM, SAP Threat Modeling Builder,
  Cornucopia, Dragon GPT.

## CAPEC — Common Attack Pattern Enumeration and Classification

- **URL**: `https://capec.mitre.org/` (200)
- **Versión**: 3.9 (559 patterns) — última lista publicada verificable.
- **Uso en CryptoDuels**: cada amenaza STRIDE debe cruzarse con los CAPEC patterns relevantes.
  Ejemplos por boundary:
  - **browser ↔ Next.js**: CAPEC-268 (Cookie Injection), CAPEC-183 (URL Redirection).
  - **browser ↔ worker WS**: CAPEC-258 (Session Sidejacking), CAPEC-436 (Denial of Service via Resource Exhaustion).
  - **worker ↔ Ronin RPC**: CAPEC-305 (Man-in-the-Middle), CAPEC-433 (Transaction Manipulation).
  - **user ↔ contracts**: CAPEC-428 (Front-Running), CAPEC-269 (Privilege Escalation).
  - **frontend ↔ on-chain**: CAPEC-437 (Protocol Enforcement Failure).
  - **worker ↔ Redis**: CAPEC-244 (Insecure Direct Object Reference).

## EDPB — Guidelines on Anonymisation (02/2026)

- **URL**: `https://www.edpb.europa.eu/our-work-tools/general-guidance/guidelines-recommendations-best-practices_en` (301→200)
- **Referencia**: Guidelines 02/2026 sobre Anonimización — guía más cercana para pseudonimización
  de datos on-chain. No existe guía EDPB específica de blockchain.
- **Uso en CryptoDuels**: se aplica a la boundary **browser ↔ worker WS** (SIWE identity data)
  y al activo "Identidad SIWE (dirección de billetera, sesiones)" en la tabla de activos.
  Asegurar que cualquier log, analytics o backup no contenga direcciones crudas sin
  pseudonimización cuando el dato viaje fuera del EEE, o que exista base legal de RGPD
  para retenerla.