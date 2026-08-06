export interface AntiCheatScore {
  total: number;
  suspectCount: number;
  normalCount: number;
}

interface ScoreEntry {
  total: number;
  suspectCount: number;
  normalCount: number;
  lastDecay: number;
}

const FLAG_THRESHOLD = 10;
const RESTRICT_THRESHOLD = 20;
const DECAY_RATE = 0.95;

const store = new Map<string, ScoreEntry>();

export async function updateAntiCheatScore(
  wallet: `0x${string}`,
  delta: number,
): Promise<void> {
  const key = wallet.toLowerCase();
  const entry = store.get(key) ?? createEntry();

  entry.total += delta;
  if (delta > 0) {
    entry.suspectCount += 1;
  } else {
    entry.normalCount += 1;
  }

  store.set(key, entry);

  if (store.size > 10000) {
    let oldestKey: string | undefined;
    let oldestTime = Infinity;
    for (const [k, v] of store) {
      if (v.lastDecay < oldestTime) {
        oldestTime = v.lastDecay;
        oldestKey = k;
      }
    }
    if (oldestKey) store.delete(oldestKey);
  }
}

export async function getAntiCheatScore(
  wallet: `0x${string}`,
): Promise<AntiCheatScore> {
  const key = wallet.toLowerCase();
  const entry = store.get(key);

  if (!entry) {
    return { total: 0, suspectCount: 0, normalCount: 0 };
  }

  applyDecay(entry);

  return {
    total: entry.total,
    suspectCount: entry.suspectCount,
    normalCount: entry.normalCount,
  };
}

export async function checkAntiCheatThreshold(
  wallet: `0x${string}`,
): Promise<{ flagged: boolean; restricted: boolean; banned: boolean }> {
  const score = await getAntiCheatScore(wallet);
  const { total } = score;

  return {
    flagged: total > FLAG_THRESHOLD,
    restricted: total > RESTRICT_THRESHOLD,
    banned: false,
  };
}

/** Apply daily decay factor to a score entry. */
function applyDecay(entry: ScoreEntry): void {
  const daysSinceDecay = (Date.now() - entry.lastDecay) / 86400000;
  if (daysSinceDecay >= 1) {
    const decayed = Math.pow(DECAY_RATE, Math.floor(daysSinceDecay));
    entry.total *= decayed;
    entry.lastDecay = Date.now();
  }
}

function createEntry(): ScoreEntry {
  return { total: 0, suspectCount: 0, normalCount: 0, lastDecay: Date.now() };
}