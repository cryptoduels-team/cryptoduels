/**
 * Pure functions para extracción y comparación de storage layouts.
 *
 * Filosofía: estas funciones son **puras** (sin I/O, sin filesystem) para
 * que sean trivialmente testables. Toda I/O (read build-info, write baseline)
 * vive en `cli.ts`.
 *
 * Por qué propio en vez de `hardhat-storage-layout-changes`:
 *   - Plugin externo: 13 commits totales, 0 releases, sin update Hardhat 3.
 *   - Nuestro custom: 80 líneas, controlado, alineado con el __gap pattern
 *     UUPS de OpenZeppelin que CryptoDuels usa.
 *
 * Cubre `INV-StorageLayoutStability` (implícito): el orden + slots + tipos
 * del struct storage NUNCA cambian entre upgrades, salvo:
 *   - Append nuevos campos AL FINAL (antes del __gap)
 *   - Reducir __gap en N para acomodar N nuevos campos
 */

// ─── Types ──────────────────────────────────────────────────────────────

/**
 * Una entrada del storage layout, tal como solc la emite en el build-info.
 * `slot` es string porque puede contener números >2^53 (mappings con keys grandes).
 */
export type StorageEntry = {
  label: string;
  slot: string;
  offset: number;
  type: string;
};

/**
 * Storage layout completo de un contrato.
 * Snapshot lo opaco para `types` — solo comparamos `type` por string en `storage[]`.
 */
export type StorageLayout = {
  storage: StorageEntry[];
  types: Record<string, unknown>;
};

/**
 * Un cambio individual entre baseline y current.
 * `severity = 'UNSAFE'` rompe upgrades; `'SAFE'` es appendable / gap-resize válido.
 */
export type Diff =
  | { kind: 'ADDED'; field: string; severity: 'SAFE' | 'UNSAFE'; reason: string }
  | { kind: 'REMOVED'; field: string; severity: 'UNSAFE'; reason: string }
  | {
      kind: 'TYPE_CHANGED';
      field: string;
      severity: 'UNSAFE';
      from: string;
      to: string;
    }
  | {
      kind: 'SLOT_MOVED';
      field: string;
      severity: 'UNSAFE';
      from: string;
      to: string;
    }
  | { kind: 'GAP_RESIZED'; from: string; to: string; severity: 'SAFE' | 'UNSAFE' };

export type CompareResult = {
  safe: boolean;
  diffs: Diff[];
};

// ─── extractLayoutFromBuildInfo ─────────────────────────────────────────

/**
 * Extrae el storage layout de un contrato concreto del build-info JSON.
 *
 * El build-info de Hardhat tiene la forma:
 * {
 *   output: {
 *     contracts: {
 *       'contracts/CryptoDuelsVault.sol': {
 *         CryptoDuelsVault: { storageLayout: { storage: [...], types: {...} }, ... }
 *       }
 *     }
 *   }
 * }
 *
 * Lanza error claro si:
 *   - El sourceFile no está en el build-info (contrato no compilado)
 *   - El contractName no está en el sourceFile
 *   - storageLayout falta (outputSelection mal configurado)
 */
export function extractLayoutFromBuildInfo(
  buildInfo: unknown,
  sourceFile: string,
  contractName: string,
): StorageLayout {
  const contracts = (buildInfo as { output?: { contracts?: Record<string, unknown> } })
    ?.output?.contracts;

  if (!contracts || typeof contracts !== 'object') {
    throw new Error('Invalid build-info: output.contracts missing or malformed');
  }

  const fileContracts = contracts[sourceFile] as
    | Record<string, { storageLayout?: StorageLayout }>
    | undefined;

  if (!fileContracts) {
    throw new Error(
      `Source file '${sourceFile}' not found in build-info — was the contract compiled?`,
    );
  }

  const contract = fileContracts[contractName];
  if (!contract) {
    throw new Error(
      `Contract '${contractName}' not found in build-info under '${sourceFile}'`,
    );
  }

  if (!contract.storageLayout) {
    throw new Error(
      `storageLayout missing for ${contractName} — check hardhat.config.ts outputSelection includes 'storageLayout'`,
    );
  }

  return contract.storageLayout;
}

// ─── compareLayouts ─────────────────────────────────────────────────────

/**
 * Compara dos storage layouts y devuelve la lista de diffs + flag safe.
 *
 * Reglas de severidad (UUPS __gap pattern):
 *   - REMOVED: siempre UNSAFE (rompe alineamiento de slots)
 *   - TYPE_CHANGED en mismo slot: siempre UNSAFE (reinterpreta bytes existentes)
 *   - SLOT_MOVED: UNSAFE excepto si es __gap (puede shrinkear)
 *   - ADDED: SAFE solo si está APPENDED al final (después del último campo
 *     baseline pre-gap) y compensa con __gap shrinkage equivalente
 *   - GAP_RESIZED: SAFE si shrinkage compensa exactamente N nuevos campos
 *     APPENDED safe; UNSAFE si crece o se reduce sin nuevos campos
 */
export function compareLayouts(
  baseline: StorageLayout,
  current: StorageLayout,
): CompareResult {
  const diffs: Diff[] = [];

  const baselineByLabel = new Map<string, StorageEntry>(
    baseline.storage.map((e) => [e.label, e]),
  );
  const currentByLabel = new Map<string, StorageEntry>(
    current.storage.map((e) => [e.label, e]),
  );

  const baselineGap = baselineByLabel.get('__gap');
  const currentGap = currentByLabel.get('__gap');

  // 1. Detectar campos REMOVED (en baseline pero no en current).
  for (const baseEntry of baseline.storage) {
    if (!currentByLabel.has(baseEntry.label)) {
      diffs.push({
        kind: 'REMOVED',
        field: baseEntry.label,
        severity: 'UNSAFE',
        reason: `Field '${baseEntry.label}' was removed — breaks slot alignment for upgrades`,
      });
    }
  }

  // 2. Detectar TYPE_CHANGED y SLOT_MOVED para campos comunes.
  for (const baseEntry of baseline.storage) {
    const curEntry = currentByLabel.get(baseEntry.label);
    if (!curEntry) continue;

    if (baseEntry.type !== curEntry.type) {
      // __gap puede cambiar de tamaño (t_array(...)N_storage → t_array(...)M_storage)
      // SOLO si es resize hacia abajo y compensa nuevos campos APPENDED.
      if (baseEntry.label === '__gap') {
        diffs.push({
          kind: 'GAP_RESIZED',
          from: baseEntry.type,
          to: curEntry.type,
          // Severity se decide en paso 4 cuando comparamos contra ADDED appended.
          severity: 'SAFE',
        });
      } else {
        diffs.push({
          kind: 'TYPE_CHANGED',
          field: baseEntry.label,
          severity: 'UNSAFE',
          from: baseEntry.type,
          to: curEntry.type,
        });
      }
    }

    if (baseEntry.slot !== curEntry.slot && baseEntry.label !== '__gap') {
      diffs.push({
        kind: 'SLOT_MOVED',
        field: baseEntry.label,
        severity: 'UNSAFE',
        from: baseEntry.slot,
        to: curEntry.slot,
      });
    }
  }

  // 3. Detectar ADDED (en current pero no en baseline).
  // Necesitamos saber el último slot pre-gap del baseline para discernir
  // appended (SAFE) vs inserted (UNSAFE).
  //
  // Edge case: baseline vacío (contrato stateless previo). En ese caso TODOS
  // los slots están libres en el proxy, así que cualquier ADDED es SAFE.
  // Sentinel `-1` hace que `slotNum > -1` sea siempre true para slots >= 0.
  const baselineLastPreGapSlot = baselineGap
    ? Number.parseInt(baselineGap.slot, 10) - 1
    : baseline.storage.length > 0
      ? Number.parseInt(baseline.storage[baseline.storage.length - 1]!.slot, 10)
      : -1;

  for (const curEntry of current.storage) {
    if (baselineByLabel.has(curEntry.label)) continue;
    const slotNum = Number.parseInt(curEntry.slot, 10);

    if (slotNum > baselineLastPreGapSlot) {
      // APPENDED (después del último campo pre-gap del baseline).
      diffs.push({
        kind: 'ADDED',
        field: curEntry.label,
        severity: 'SAFE',
        reason: `Field appended at slot ${curEntry.slot} (after baseline's last pre-gap slot)`,
      });
    } else {
      // INSERTED dentro del rango baseline — rompe slots.
      diffs.push({
        kind: 'ADDED',
        field: curEntry.label,
        severity: 'UNSAFE',
        reason: `Field inserted at slot ${curEntry.slot} (within baseline range — shifts existing fields)`,
      });
    }
  }

  // 4. Verificar coherencia __gap shrinkage vs ADDED safe.
  // Si gap se redujo en K, deben existir exactamente K ADDED safe.
  if (baselineGap && currentGap) {
    const baselineGapSize = parseGapSize(baselineGap.type);
    const currentGapSize = parseGapSize(currentGap.type);
    const gapShrinkage = baselineGapSize - currentGapSize;
    const safeAddedCount = diffs.filter(
      (d) => d.kind === 'ADDED' && d.severity === 'SAFE',
    ).length;

    if (gapShrinkage !== safeAddedCount) {
      // Marcar el GAP_RESIZED como UNSAFE si está descompensado.
      const gapDiff = diffs.find((d) => d.kind === 'GAP_RESIZED');
      if (gapDiff) {
        gapDiff.severity = 'UNSAFE';
      } else if (gapShrinkage !== 0) {
        // Gap cambió pero no detectamos GAP_RESIZED diff (caso raro — gap igual pero
        // count desbalanceado). Empuja un diff genérico.
        diffs.push({
          kind: 'GAP_RESIZED',
          from: baselineGap.type,
          to: currentGap.type,
          severity: 'UNSAFE',
        });
      }
    }
  }

  const safe = !diffs.some((d) => d.severity === 'UNSAFE');
  return { safe, diffs };
}

/**
 * Parsea el tamaño N de un tipo `t_array(t_uint256)N_storage`.
 * Devuelve 0 si el formato no matchea (defensivo).
 */
function parseGapSize(type: string): number {
  const match = /\)(\d+)_storage$/.exec(type);
  return match ? Number.parseInt(match[1] ?? '0', 10) : 0;
}
