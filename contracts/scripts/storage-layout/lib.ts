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

// ─── validateLayoutShape ────────────────────────────────────────────────

/**
 * Valida que `parsed` es un `StorageLayout` con shape mínimo (storage es
 * array, cada entry tiene label/slot/offset/type del tipo correcto).
 *
 * Sin esto, un baseline corrupto (merge conflict mal resuelto, edición a
 * mano, encoding inválido) se propaga a `compareLayouts` y produce errores
 * opacos como `Cannot read property 'test' of undefined`. Con esto, el
 * mensaje de error apunta al archivo y al entry concreto.
 *
 * `types` puede ser null en baselines de contratos stateless legacy → se
 * normaliza a `{}` para satisfacer el tipo `Record<string, unknown>`.
 */
export function validateLayoutShape(parsed: unknown, contextPath: string): StorageLayout {
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error(`Layout at ${contextPath} is not an object`);
  }
  const obj = parsed as { storage?: unknown; types?: unknown };
  if (!Array.isArray(obj.storage)) {
    throw new Error(`Layout at ${contextPath}: 'storage' is not an array`);
  }
  for (const entry of obj.storage as unknown[]) {
    if (
      typeof entry !== 'object' ||
      entry === null ||
      typeof (entry as { label?: unknown }).label !== 'string' ||
      typeof (entry as { slot?: unknown }).slot !== 'string' ||
      typeof (entry as { offset?: unknown }).offset !== 'number' ||
      typeof (entry as { type?: unknown }).type !== 'string'
    ) {
      throw new Error(
        `Layout at ${contextPath}: malformed storage entry: ${JSON.stringify(entry)}`,
      );
    }
  }
  const types =
    obj.types === null || obj.types === undefined
      ? {}
      : (obj.types as Record<string, unknown>);
  return { storage: obj.storage as StorageLayout['storage'], types };
}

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

const GAP_LABEL = '__gap';
/** Regex permitida para slots numéricos en formato decimal solc. */
const SLOT_DECIMAL_RE = /^\d+$/;

/**
 * Compara dos storage layouts y devuelve la lista de diffs + flag safe.
 *
 * Reglas de severidad (UUPS __gap pattern):
 *   - REMOVED: siempre UNSAFE (rompe alineamiento de slots)
 *   - TYPE_CHANGED en mismo slot: siempre UNSAFE (reinterpreta bytes existentes)
 *   - SLOT_MOVED: UNSAFE excepto si es __gap (puede shrinkear). También se
 *     evalúa OFFSET — un cambio de offset en el mismo slot rompe struct packing
 *   - ADDED: SAFE solo si está APPENDED al final (después del último campo
 *     baseline pre-gap) y compensa con __gap shrinkage equivalente
 *   - GAP_RESIZED: SAFE si shrinkage compensa exactamente N nuevos campos
 *     APPENDED safe; UNSAFE si crece, si gap-base type cambia, si shrinkage
 *     no balancea con ADDED safe count (incluido el caso "0 shrinkage + 1+ ADDED")
 *
 * Lanza error si el tipo del `__gap` no encaja con `t_array(BASE)N_storage`.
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

  const baselineGap = baselineByLabel.get(GAP_LABEL);
  const currentGap = currentByLabel.get(GAP_LABEL);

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

  // 2. Para campos comunes: TYPE_CHANGED + SLOT_MOVED + offset (struct packing).
  // Acumulamos los diff del gap aparte para decidir su severity en paso 4
  // con toda la información disponible (sin mutación post-hoc).
  let gapTypeChanged: { from: string; to: string } | null = null;

  for (const baseEntry of baseline.storage) {
    const curEntry = currentByLabel.get(baseEntry.label);
    if (!curEntry) continue;

    if (baseEntry.type !== curEntry.type) {
      if (baseEntry.label === GAP_LABEL) {
        gapTypeChanged = { from: baseEntry.type, to: curEntry.type };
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

    if (baseEntry.slot !== curEntry.slot && baseEntry.label !== GAP_LABEL) {
      diffs.push({
        kind: 'SLOT_MOVED',
        field: baseEntry.label,
        severity: 'UNSAFE',
        from: baseEntry.slot,
        to: curEntry.slot,
      });
    }

    // Offset change en el mismo slot rompe struct packing (Solidity reinterpreta
    // los bytes existentes a una posición distinta dentro del slot).
    if (
      baseEntry.slot === curEntry.slot &&
      baseEntry.offset !== curEntry.offset &&
      baseEntry.label !== GAP_LABEL
    ) {
      diffs.push({
        kind: 'SLOT_MOVED',
        field: baseEntry.label,
        severity: 'UNSAFE',
        from: `slot ${baseEntry.slot} offset ${baseEntry.offset}`,
        to: `slot ${curEntry.slot} offset ${curEntry.offset}`,
      });
    }
  }

  // 3. Detectar ADDED (en current pero no en baseline).
  // Edge case: baseline vacío (contrato stateless previo). En ese caso TODOS
  // los slots están libres en el proxy, así que cualquier ADDED es SAFE.
  // Sentinel `-1` hace que `slotNum > -1` sea siempre true para slots >= 0.
  const baselineLastPreGapSlot = baselineGap
    ? parseDecimalSlot(baselineGap.slot, GAP_LABEL) - 1
    : baseline.storage.length > 0
      ? parseDecimalSlot(
          baseline.storage[baseline.storage.length - 1]!.slot,
          baseline.storage[baseline.storage.length - 1]!.label,
        )
      : -1;

  for (const curEntry of current.storage) {
    if (baselineByLabel.has(curEntry.label)) continue;
    const slotNum = parseDecimalSlot(curEntry.slot, curEntry.label);

    if (slotNum > baselineLastPreGapSlot) {
      diffs.push({
        kind: 'ADDED',
        field: curEntry.label,
        severity: 'SAFE',
        reason: `Field appended at slot ${curEntry.slot} (after baseline's last pre-gap slot)`,
      });
    } else {
      diffs.push({
        kind: 'ADDED',
        field: curEntry.label,
        severity: 'UNSAFE',
        reason: `Field inserted at slot ${curEntry.slot} (within baseline range — shifts existing fields)`,
      });
    }
  }

  // 4. Verificar coherencia __gap. Tres invariantes:
  //   (a) Tipo BASE del array idéntico (t_uint256 vs t_bytes32 → UNSAFE)
  //   (b) Tipo crece (gap shrinkage negativo) → UNSAFE
  //   (c) Shrinkage compensa exactamente ADDED safe count → SAFE; cualquier
  //       otra combinación (incluido 0 shrinkage con ADDED safe > 0) → UNSAFE
  if (baselineGap && currentGap) {
    const baselineGapSize = parseGapSize(baselineGap.type);
    const currentGapSize = parseGapSize(currentGap.type);
    const baselineGapBase = parseGapBase(baselineGap.type);
    const currentGapBase = parseGapBase(currentGap.type);
    const gapShrinkage = baselineGapSize - currentGapSize;
    const safeAddedCount = diffs.filter(
      (d) => d.kind === 'ADDED' && d.severity === 'SAFE',
    ).length;

    const gapBaseChanged = baselineGapBase !== currentGapBase;
    const gapGrew = gapShrinkage < 0;
    const gapBalanced = gapShrinkage === safeAddedCount;

    if (gapTypeChanged || gapShrinkage !== 0 || safeAddedCount > 0) {
      const severity: 'SAFE' | 'UNSAFE' =
        !gapBaseChanged && !gapGrew && gapBalanced ? 'SAFE' : 'UNSAFE';

      diffs.push({
        kind: 'GAP_RESIZED',
        from: baselineGap.type,
        to: currentGap.type,
        severity,
      });
    }
  }

  const safe = !diffs.some((d) => d.severity === 'UNSAFE');
  return { safe, diffs };
}

/**
 * Parsea un slot decimal. Lanza error explícito si no encaja con `^\d+$`.
 * Slots fuera de este formato (mappings calculados, BigInt strings) no se
 * comparan numéricamente — caen al loop por label, no por slot.
 *
 * Para entries del struct top-level (que es lo que `compareLayouts` lee al
 * computar el último pre-gap), el formato decimal es una invariante de solc.
 */
function parseDecimalSlot(slot: string, label: string): number {
  if (!SLOT_DECIMAL_RE.test(slot)) {
    throw new Error(
      `Storage entry '${label}' has non-decimal slot '${slot}' — expected '\\d+'. Cannot compare layouts safely.`,
    );
  }
  return Number.parseInt(slot, 10);
}

/**
 * Parsea el tamaño N de un tipo `t_array(BASE)N_storage`.
 * Lanza error si el formato no matchea — el silent failure previo (devolver 0)
 * podía hacer que un baseline corrupto pasara como SAFE.
 */
function parseGapSize(type: string): number {
  const match = /^t_array\(.+\)(\d+)_storage$/.exec(type);
  if (!match) {
    throw new Error(
      `Unable to parse gap size from type '${type}' — expected pattern 't_array(BASE)<N>_storage'`,
    );
  }
  return Number.parseInt(match[1]!, 10);
}

/**
 * Parsea la base BASE de un tipo `t_array(BASE)N_storage`. Si la base cambia
 * entre baseline y current (ej. `t_uint256` → `t_bytes32`), el gate debe
 * marcar UNSAFE — aunque ambos sean 32 bytes, podría no serlo en otro caso.
 */
function parseGapBase(type: string): string {
  const match = /^t_array\((.+)\)\d+_storage$/.exec(type);
  if (!match) {
    throw new Error(
      `Unable to parse gap base from type '${type}' — expected pattern 't_array(<BASE>)N_storage'`,
    );
  }
  return match[1]!;
}
