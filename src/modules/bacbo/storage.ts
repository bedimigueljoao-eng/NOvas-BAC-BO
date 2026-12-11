import {
  BacBoBankrollConfig,
  BacBoOutcome,
  BacBoPersistentMemory,
  BacBoRoundRecord,
} from './types';

const LS_ROUNDS_KEY = 'roletavision_bacbo_rounds_v2';
const LS_MEMORY_KEY = 'roletavision_bacbo_memory_v2';
const LS_BANKROLL_KEY = 'roletavision_bacbo_bankroll_v2';

const IDB_NAME = 'roletavision_bacbo_db';
const IDB_STORE = 'rounds_store';
const IDB_KEY = 'all_rounds';

export const DEFAULT_BANKROLL_CONFIG: BacBoBankrollConfig = {
  bancaInicial: 1000,
  bancaAtual: 1000,
  stakePct: 2,
  tieProtectionPct: 10,
  corteMinimoPct: 60,
  stopGreenPct: 10,
  stopLossPct: 20,
  maxGale: 1,
  galeStep: 0,
  operandoGordura: false,
};

export function createEmptyPersistentMemory(): BacBoPersistentMemory {
  return {
    version: 1,
    totalLearnedRounds: 0,
    sessionsCount: 1,
    outcomeCounts: { P: 0, B: 0, T: 0 },
    numberColorTransitions: {},
  };
}

export function loadRoundsSync(): BacBoRoundRecord[] {
  try {
    const raw = localStorage.getItem(LS_ROUNDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BacBoRoundRecord[]) : [];
  } catch {
    return [];
  }
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadRoundsFromIndexedDb(): Promise<BacBoRoundRecord[]> {
  const db = await openIdb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        resolve(Array.isArray(req.result) ? (req.result as BacBoRoundRecord[]) : []);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export function saveRounds(rounds: BacBoRoundRecord[]): void {
  const bounded = rounds.slice(-800);
  try {
    localStorage.setItem(LS_ROUNDS_KEY, JSON.stringify(bounded));
  } catch {
    // ignore storage quota errors
  }
  void openIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(bounded, IDB_KEY);
    } catch {
      // ignore idb errors
    }
  });
}

export function clearAllRounds(): void {
  try {
    localStorage.removeItem(LS_ROUNDS_KEY);
  } catch {
    // ignore
  }
  void openIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
    } catch {
      // ignore
    }
  });
}

export function loadPersistentMemorySync(): BacBoPersistentMemory {
  try {
    const raw = localStorage.getItem(LS_MEMORY_KEY);
    if (!raw) return createEmptyPersistentMemory();
    const parsed = JSON.parse(raw) as Partial<BacBoPersistentMemory>;
    return {
      version: 1,
      totalLearnedRounds: Number(parsed.totalLearnedRounds) || 0,
      sessionsCount: Math.max(1, Number(parsed.sessionsCount) || 1),
      outcomeCounts: {
        P: Number(parsed.outcomeCounts?.P) || 0,
        B: Number(parsed.outcomeCounts?.B) || 0,
        T: Number(parsed.outcomeCounts?.T) || 0,
      },
      numberColorTransitions: parsed.numberColorTransitions ?? {},
    };
  } catch {
    return createEmptyPersistentMemory();
  }
}

export function savePersistentMemory(mem: BacBoPersistentMemory): void {
  try {
    localStorage.setItem(LS_MEMORY_KEY, JSON.stringify(mem));
  } catch {
    // ignore
  }
}

export function clearPersistentMemory(): BacBoPersistentMemory {
  const empty = createEmptyPersistentMemory();
  savePersistentMemory(empty);
  return empty;
}

export function incrementPersistentSessionCount(
  mem: BacBoPersistentMemory
): BacBoPersistentMemory {
  const next: BacBoPersistentMemory = {
    ...mem,
    sessionsCount: mem.sessionsCount + 1,
  };
  savePersistentMemory(next);
  return next;
}

export function updatePersistentMemoryWithRound(
  mem: BacBoPersistentMemory,
  record: BacBoRoundRecord,
  prevRound: BacBoRoundRecord | null,
  _activeSignals?: unknown
): BacBoPersistentMemory {
  const nextCounts = { ...mem.outcomeCounts };
  nextCounts[record.outcome] = (nextCounts[record.outcome] ?? 0) + 1;

  const nextTransitions = { ...mem.numberColorTransitions };
  if (prevRound) {
    const key = `${prevRound.winningTotal ?? 'ANY'}_${prevRound.outcome}`;
    const existing = nextTransitions[key] ?? { P: 0, B: 0, T: 0 };
    nextTransitions[key] = {
      ...existing,
      [record.outcome]: (existing[record.outcome] ?? 0) + 1,
    };
  }

  const next: BacBoPersistentMemory = {
    ...mem,
    totalLearnedRounds: mem.totalLearnedRounds + 1,
    outcomeCounts: nextCounts,
    numberColorTransitions: nextTransitions,
  };
  savePersistentMemory(next);
  return next;
}

export function learnBatchIntoPersistentMemory(
  mem: BacBoPersistentMemory,
  records: BacBoRoundRecord[]
): BacBoPersistentMemory {
  let curr = mem;
  let prev: BacBoRoundRecord | null = null;
  const nextCounts = { ...curr.outcomeCounts };
  const nextTransitions = { ...curr.numberColorTransitions };

  for (const r of records) {
    nextCounts[r.outcome] = (nextCounts[r.outcome] ?? 0) + 1;
    if (prev) {
      const key = `${prev.winningTotal ?? 'ANY'}_${prev.outcome}`;
      const existing = nextTransitions[key] ?? { P: 0, B: 0, T: 0 };
      nextTransitions[key] = {
        ...existing,
        [r.outcome]: (existing[r.outcome] ?? 0) + 1,
      };
    }
    prev = r;
  }

  curr = {
    ...curr,
    totalLearnedRounds: curr.totalLearnedRounds + records.length,
    outcomeCounts: nextCounts,
    numberColorTransitions: nextTransitions,
  };
  savePersistentMemory(curr);
  return curr;
}

export function loadBankrollConfigSync(): BacBoBankrollConfig {
  try {
    const raw = localStorage.getItem(LS_BANKROLL_KEY);
    if (!raw) return { ...DEFAULT_BANKROLL_CONFIG };
    const parsed = JSON.parse(raw) as Partial<BacBoBankrollConfig>;
    return {
      ...DEFAULT_BANKROLL_CONFIG,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_BANKROLL_CONFIG };
  }
}

export function saveBankrollConfig(cfg: BacBoBankrollConfig): void {
  try {
    localStorage.setItem(LS_BANKROLL_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function createBackupPayload(rounds: BacBoRoundRecord[]) {
  return {
    app: 'RoletaVision BacBo',
    version: 2,
    exportedAt: new Date().toISOString(),
    rounds,
  };
}

export function parseBackupPayload(jsonText: string): BacBoRoundRecord[] {
  const parsed = JSON.parse(jsonText) as { rounds?: unknown } | unknown[];
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { rounds?: unknown }).rounds)
    ? ((parsed as { rounds: unknown[] }).rounds as unknown[])
    : null;
  if (!list) {
    throw new Error('Formato de backup inválido (lista de rodadas não encontrada).');
  }
  const out: BacBoRoundRecord[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i] as Partial<BacBoRoundRecord>;
    if (!item || (item.outcome !== 'P' && item.outcome !== 'B' && item.outcome !== 'T')) {
      continue;
    }
    out.push({
      id: typeof item.id === 'string' ? item.id : `rest_${Date.now()}_${i}`,
      roundNumber: typeof item.roundNumber === 'number' ? item.roundNumber : out.length + 1,
      timestamp: typeof item.timestamp === 'string' ? item.timestamp : new Date().toISOString(),
      outcome: item.outcome as BacBoOutcome,
      playerTotal: typeof item.playerTotal === 'number' ? item.playerTotal : null,
      bankerTotal: typeof item.bankerTotal === 'number' ? item.bankerTotal : null,
      winningTotal: typeof item.winningTotal === 'number' ? item.winningTotal : null,
      playerDice: Array.isArray(item.playerDice) && item.playerDice.length === 2 ? (item.playerDice as [number, number]) : null,
      bankerDice: Array.isArray(item.bankerDice) && item.bankerDice.length === 2 ? (item.bankerDice as [number, number]) : null,
      source: item.source === 'ocr' || item.source === 'manual' ? item.source : 'import',
      betPlaced: Boolean(item.betPlaced),
      predictionBefore: item.predictionBefore ?? null,
      bankrollSnapshotBefore: item.bankrollSnapshotBefore ?? null,
    });
  }
  return out;
}

export function exportRoundsToCsv(rounds: BacBoRoundRecord[]): string {
  const header = [
    'roundNumber',
    'timestamp',
    'outcome',
    'playerTotal',
    'bankerTotal',
    'winningTotal',
    'recommendedBet',
    'betPlaced',
    'source',
  ].join(',');
  const rows = rounds.map((r) =>
    [
      r.roundNumber,
      JSON.stringify(r.timestamp),
      r.outcome,
      r.playerTotal ?? '',
      r.bankerTotal ?? '',
      r.winningTotal ?? '',
      r.predictionBefore?.recommendedBet ?? 'NONE',
      r.betPlaced ? '1' : '0',
      r.source,
    ].join(',')
  );
  return [header, ...rows].join('\n');
}
