/**
 * INT-A: F2-P1.3 — post-deploy invariants
 *
 * Cierra el ítem F2-P1.3 del TDD-ROADMAP. Test de integración que tras
 * desplegar el stack en chain local Hardhat verifica las cuatro dimensiones
 * que matan a un deploy en producción:
 *
 *   1. Ownership: DEFAULT_ADMIN_ROLE / OPERATOR_ROLE asignados al destinatario
 *      correcto. Outsiders sin permisos. Fee receivers no zero.
 *   2. Address canonization: `packages/shared/src/constants/addresses.ts`
 *      es shape-válido (chainId, hex format, non-zero donde corresponde) y
 *      coincide con los `deployments/<network>/*.json` (drift detection real
 *      contra artifacts de hardhat-deploy).
 *   3. Storage layout: cada contrato bajo gate tiene baseline file. La
 *      validación profunda vive en `storage-layout.sentinel.test.ts` — aquí
 *      sólo aseguramos presencia para no shippear sin baseline.
 *   4. Smoke crítico: deposit → withdraw end-to-end + invariante on-chain
 *      `sum(balances) + sum(escrows) == USDC.balanceOf(vault)`.
 *
 * Si este test falla, el deploy NO debe ir a Saigon/mainnet. Es la red de
 * seguridad post-deploy automatizada que CryptoDuels necesita antes de mover
 * USDC real.
 */
export {};
//# sourceMappingURL=deploy-invariants.test.d.ts.map