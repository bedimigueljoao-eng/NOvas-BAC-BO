import {
  BacBoBetOption,
  BacBoOutcome,
  BacBoPredictionSnapshot,
  BacBoRoundRecord,
} from './types';

export function formatOutcomeShort(outcome: BacBoOutcome | 'NONE'): string {
  if (outcome === 'P') return 'Azul';
  if (outcome === 'B') return 'Vermelho';
  if (outcome === 'T') return 'Empate';
  return 'Aguardar';
}

export function formatBetOptionShort(bet: BacBoBetOption): string {
  if (bet === 'P') return 'AZ';
  if (bet === 'B') return 'VM';
  if (bet === 'T') return 'AM';
  if (bet === 'PT') return 'AZ+AM';
  if (bet === 'BT') return 'VM+AM';
  return '—';
}

export function formatBetOptionLabel(bet: BacBoBetOption): string {
  if (bet === 'P') return 'AZUL (Jogador)';
  if (bet === 'B') return 'VERMELHO (Banca)';
  if (bet === 'T') return 'AMARELO (Empate)';
  if (bet === 'PT') return 'DUPLA: AZUL + EMPATE';
  if (bet === 'BT') return 'DUPLA: VERMELHO + EMPATE';
  return 'AGUARDAR';
}

export function getBacBoRoundCycleStatus(
  lastLiveResultAt: number | null,
  nowMs: number
): {
  phase: 'IDLE' | 'BETTING_WINDOW' | 'ROLLING';
  secondsSinceResult: number;
  label: string;
} {
  if (!lastLiveResultAt) {
    return {
      phase: 'IDLE',
      secondsSinceResult: 0,
      label: 'Mesa em espera',
    };
  }
  const elapsed = Math.max(0, Math.floor((nowMs - lastLiveResultAt) / 1000));
  const modCycle = elapsed % 28;
  if (modCycle < 14) {
    return {
      phase: 'BETTING_WINDOW',
      secondsSinceResult: elapsed,
      label: `Apostas (${14 - modCycle}s)`,
    };
  }
  return {
    phase: 'ROLLING',
    secondsSinceResult: elapsed,
    label: `Dados a rolar (${elapsed}s)`,
  };
}

export function parseBacBoBatchSequence(raw: string): {
  items: { outcome: BacBoOutcome; total: number | null }[];
  invalidTokens: string[];
} {
  const items: { outcome: BacBoOutcome; total: number | null }[] = [];
  const invalidTokens: string[] = [];

  // Supports formats like "8 AZUL", "10 VERMELHO", "P8", "B10", "P", "B", "T", "AZ", "VM", "AM"
  const normalized = raw
    .replace(/(\d{1,2})\s+(AZUL|PLAYER|JOGADOR|VERMELHO|BANKER|BANCA|EMPATE|TIE|AMARELO)/gi, '$2:$1')
    .replace(/(AZUL|PLAYER|JOGADOR|VERMELHO|BANKER|BANCA|EMPATE|TIE|AMARELO)\s+(\d{1,2})/gi, '$1:$2');

  const tokens = normalized.split(/[\s,;|/\n\r]+/).filter(Boolean);

  for (const rawTok of tokens) {
    const tok = rawTok.trim().toUpperCase();
    if (!tok) continue;

    let outcome: BacBoOutcome | null = null;
    let total: number | null = null;

    const colonMatch = tok.match(/^([A-Z]+):(\d{1,2})$/);
    if (colonMatch) {
      const sideWord = colonMatch[1];
      const num = Number(colonMatch[2]);
      if (sideWord === 'P' || sideWord === 'AZ' || sideWord === 'AZUL' || sideWord === 'PLAYER' || sideWord === 'JOGADOR') {
        outcome = 'P';
      } else if (sideWord === 'B' || sideWord === 'VM' || sideWord === 'VERMELHO' || sideWord === 'BANKER' || sideWord === 'BANCA') {
        outcome = 'B';
      } else if (sideWord === 'T' || sideWord === 'AM' || sideWord === 'AMARELO' || sideWord === 'EMPATE' || sideWord === 'TIE') {
        outcome = 'T';
      }
      if (Number.isInteger(num) && num >= 2 && num <= 12) total = num;
    } else {
      const compactMatch = tok.match(/^(P|B|T|AZ|VM|AM)(\d{1,2})?$/);
      if (compactMatch) {
        const prefix = compactMatch[1];
        outcome =
          prefix === 'P' || prefix === 'AZ'
            ? 'P'
            : prefix === 'B' || prefix === 'VM'
            ? 'B'
            : 'T';
        if (compactMatch[2]) {
          const num = Number(compactMatch[2]);
          if (Number.isInteger(num) && num >= 2 && num <= 12) total = num;
        }
      } else if (tok === 'AZUL' || tok === 'PLAYER' || tok === 'JOGADOR') {
        outcome = 'P';
      } else if (tok === 'VERMELHO' || tok === 'BANKER' || tok === 'BANCA') {
        outcome = 'B';
      } else if (tok === 'EMPATE' || tok === 'AMARELO' || tok === 'TIE') {
        outcome = 'T';
      }
    }

    if (outcome) {
      items.push({ outcome, total });
    } else {
      invalidTokens.push(rawTok);
    }
  }

  return { items, invalidTokens };
}

export function buildPreSessionBacBoRounds(
  items: { outcome: BacBoOutcome; total?: number | null }[],
  existingRounds: BacBoRoundRecord[],
  mode: 'replace' | 'append'
): BacBoRoundRecord[] {
  const baseList = mode === 'append' ? existingRounds.slice() : [];
  let nextNum = baseList.length > 0 ? baseList[baseList.length - 1].roundNumber + 1 : 1;
  const now = Date.now();

  const added: BacBoRoundRecord[] = items.map((item, idx) => {
    const validTotal =
      typeof item.total === 'number' && Number.isInteger(item.total) && item.total >= 2 && item.total <= 12
        ? item.total
        : null;
    return {
      id: `imp_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      roundNumber: nextNum++,
      timestamp: new Date(now - (items.length - idx) * 1000).toISOString(),
      outcome: item.outcome,
      playerTotal: item.outcome === 'P' || item.outcome === 'T' ? validTotal : null,
      bankerTotal: item.outcome === 'B' || item.outcome === 'T' ? validTotal : null,
      winningTotal: validTotal,
      playerDice: null,
      bankerDice: null,
      source: 'import',
      betPlaced: false,
      readingStatus: 'confirmed',
      predictionBefore: null,
      bankrollSnapshotBefore: null,
    };
  });

  return [...baseList, ...added];
}

export function validateAndBuildBacBoRound(
  input: {
    outcome?: BacBoOutcome | null;
    playerTotal?: number | null;
    bankerTotal?: number | null;
    winningTotal?: number | null;
    playerDice?: [number, number] | null;
    bankerDice?: [number, number] | null;
    source: 'ocr' | 'manual' | 'import';
    betPlaced?: boolean;
    externalSource?: 'edge-extension' | 'manual-panel' | 'android-ocr' | 'web';
    readingStatus?: 'confirmed' | 'dubious' | 'corrected';
  },
  existingRounds: BacBoRoundRecord[],
  predictionBefore: BacBoPredictionSnapshot | null
): { valid: boolean; record?: BacBoRoundRecord; reason?: string } {
  let pt = input.playerTotal ?? null;
  let bt = input.bankerTotal ?? null;

  if (input.playerDice) {
    const [d1, d2] = input.playerDice;
    if (d1 < 1 || d1 > 6 || d2 < 1 || d2 > 6) {
      return { valid: false, reason: 'Dados do Jogador devem estar entre 1 e 6.' };
    }
    pt = d1 + d2;
  }
  if (input.bankerDice) {
    const [d1, d2] = input.bankerDice;
    if (d1 < 1 || d1 > 6 || d2 < 1 || d2 > 6) {
      return { valid: false, reason: 'Dados da Banca devem estar entre 1 e 6.' };
    }
    bt = d1 + d2;
  }

  if (pt !== null && (!Number.isInteger(pt) || pt < 2 || pt > 12)) {
    return { valid: false, reason: 'Total do Jogador deve estar entre 2 e 12.' };
  }
  if (bt !== null && (!Number.isInteger(bt) || bt < 2 || bt > 12)) {
    return { valid: false, reason: 'Total da Banca deve estar entre 2 e 12.' };
  }

  let outcome = input.outcome ?? null;
  if (!outcome && pt !== null && bt !== null) {
    outcome = pt > bt ? 'P' : bt > pt ? 'B' : 'T';
  }
  if (!outcome) {
    return { valid: false, reason: 'Informe a cor vencedora (P, B ou T).' };
  }

  let winningTotal = input.winningTotal ?? null;
  if (winningTotal === null && pt !== null && bt !== null) {
    winningTotal = outcome === 'P' ? pt : outcome === 'B' ? bt : pt;
  }
  if (winningTotal !== null && (!Number.isInteger(winningTotal) || winningTotal < 2 || winningTotal > 12)) {
    winningTotal = null;
  }

  const nextNum =
    existingRounds.length > 0 ? existingRounds[existingRounds.length - 1].roundNumber + 1 : 1;

  const record: BacBoRoundRecord = {
    id: `rnd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    roundNumber: nextNum,
    timestamp: new Date().toISOString(),
    outcome,
    playerTotal: pt,
    bankerTotal: bt,
    winningTotal,
    playerDice: input.playerDice ?? null,
    bankerDice: input.bankerDice ?? null,
    source: input.source,
    externalSource: input.externalSource ?? 'web',
    readingStatus: input.readingStatus ?? 'confirmed',
    betPlaced: Boolean(input.betPlaced),
    predictionBefore: predictionBefore ? { ...predictionBefore } : null,
    bankrollSnapshotBefore: null,
  };

  return { valid: true, record };
}

export function correctBacBoRound(
  last: BacBoRoundRecord,
  correction: {
    outcome?: BacBoOutcome | null;
    playerTotal?: number | null;
    bankerTotal?: number | null;
    winningTotal?: number | null;
    note?: string | null;
  }
): { valid: boolean; record?: BacBoRoundRecord; reason?: string } {
  const pt =
    typeof correction.playerTotal === 'number'
      ? correction.playerTotal
      : last.playerTotal;
  const bt =
    typeof correction.bankerTotal === 'number'
      ? correction.bankerTotal
      : last.bankerTotal;

  if (pt !== null && (!Number.isInteger(pt) || pt < 2 || pt > 12)) {
    return { valid: false, reason: 'Total Jogador inválido (2–12).' };
  }
  if (bt !== null && (!Number.isInteger(bt) || bt < 2 || bt > 12)) {
    return { valid: false, reason: 'Total Banca inválido (2–12).' };
  }

  const nextOutcome =
    correction.outcome ??
    (pt !== null && bt !== null ? (pt > bt ? 'P' : bt > pt ? 'B' : 'T') : last.outcome);

  const nextWinningTotal =
    typeof correction.winningTotal === 'number'
      ? correction.winningTotal
      : pt !== null && bt !== null
      ? nextOutcome === 'P'
        ? pt
        : nextOutcome === 'B'
        ? bt
        : pt
      : last.winningTotal;

  const originalReading = last.originalReading ?? {
    outcome: last.outcome,
    playerTotal: last.playerTotal,
    bankerTotal: last.bankerTotal,
    winningTotal: last.winningTotal,
  };

  return {
    valid: true,
    record: {
      ...last,
      outcome: nextOutcome,
      playerTotal: pt,
      bankerTotal: bt,
      winningTotal: nextWinningTotal,
      readingStatus: 'corrected',
      correctionNote: correction.note ?? 'Correção manual',
      originalReading,
    },
  };
}

export function processNativeBacBoDetection(
  itemsNewestFirst: { outcome: BacBoOutcome; total?: number | null }[],
  isFullPlate: boolean,
  existingRounds: BacBoRoundRecord[],
  currentSnapshot: BacBoPredictionSnapshot | null
): { newRecords: BacBoRoundRecord[]; lastDetectedSummary: string } {
  if (!itemsNewestFirst || itemsNewestFirst.length === 0) {
    return { newRecords: [], lastDetectedSummary: 'Nenhuma bola detetada' };
  }
  const chronological = itemsNewestFirst.slice().reverse();

  if (isFullPlate && existingRounds.length === 0) {
    const built = buildPreSessionBacBoRounds(chronological, [], 'replace');
    const last = built[built.length - 1];
    return {
      newRecords: built,
      lastDetectedSummary: `Grelha completa (${built.length}) · Última: ${formatOutcomeShort(last.outcome)}`,
    };
  }

  const newest = itemsNewestFirst[0];
  const lastExisting = existingRounds.length > 0 ? existingRounds[existingRounds.length - 1] : null;
  if (
    lastExisting &&
    lastExisting.outcome === newest.outcome &&
    (newest.total ?? null) === lastExisting.winningTotal &&
    Date.now() - new Date(lastExisting.timestamp).getTime() < 5000
  ) {
    return {
      newRecords: [],
      lastDetectedSummary: `${formatOutcomeShort(newest.outcome)} (já registado)`,
    };
  }

  const builtRes = validateAndBuildBacBoRound(
    {
      outcome: newest.outcome,
      winningTotal: newest.total ?? null,
      source: 'ocr',
      betPlaced: currentSnapshot ? currentSnapshot.recommendedBet !== 'NONE' : false,
      externalSource: 'android-ocr',
    },
    existingRounds,
    currentSnapshot
  );

  if (!builtRes.valid || !builtRes.record) {
    return { newRecords: [], lastDetectedSummary: 'Leitura ignorada' };
  }

  return {
    newRecords: [builtRes.record],
    lastDetectedSummary: `${formatOutcomeShort(builtRes.record.outcome)}${
      builtRes.record.winningTotal ? ` (${builtRes.record.winningTotal})` : ''
    }`,
  };
}

export function filterRounds(
  rounds: BacBoRoundRecord[],
  filters: {
    dateFrom: string;
    dateTo: string;
    outcomeFilter: BacBoOutcome | 'ALL';
    patternQuery: string;
  }
): BacBoRoundRecord[] {
  const query = filters.patternQuery.trim().toUpperCase().replace(/[^PBT-]/g, '');
  const queryTokens = query ? query.split('-').filter(Boolean) : [];

  return rounds.filter((r, idx) => {
    if (filters.outcomeFilter !== 'ALL' && r.outcome !== filters.outcomeFilter) {
      return false;
    }
    if (filters.dateFrom) {
      const d = r.timestamp.slice(0, 10);
      if (d < filters.dateFrom) return false;
    }
    if (filters.dateTo) {
      const d = r.timestamp.slice(0, 10);
      if (d > filters.dateTo) return false;
    }
    if (queryTokens.length > 0) {
      if (idx + 1 < queryTokens.length) return false;
      const slice = rounds.slice(idx - queryTokens.length + 1, idx + 1);
      const matches = slice.every((item, k) => item.outcome === queryTokens[k]);
      if (!matches) return false;
    }
    return true;
  });
}
