// Regenerate CryptoDuelsVault.baseline.json bypassing TTY guard (run via tsx).
import { writeFileSync } from 'node:fs';
import { loadLatestBuildInfoFor, TRACKED_CONTRACTS } from './storage-layout/build-info.js';
import { extractLayoutFromBuildInfo } from './storage-layout/lib.js';
const target = TRACKED_CONTRACTS.find((c) => c.contractName === 'CryptoDuelsVault');
if (!target)
    throw new Error('CryptoDuelsVault not in TRACKED_CONTRACTS');
const bi = loadLatestBuildInfoFor(target, { assertNotStale: true });
const layout = extractLayoutFromBuildInfo(bi, target.sourceFile, target.contractName);
const out = 'storage-layouts/CryptoDuelsVault.baseline.json';
writeFileSync(out, JSON.stringify(layout, null, 2));
console.log('Baseline updated:', out);
console.log('Storage entries:', layout.storage.length);
//# sourceMappingURL=regen-baseline.js.map