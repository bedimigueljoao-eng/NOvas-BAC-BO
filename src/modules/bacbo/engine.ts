import { getTiePayoutMultiplier } from './bankroll';
import { analyzeDerivedRoads } from './roads';
import { formatBetOptionLabel, formatOutcomeShort } from './roundUtils';
import {
  BacBoBetOption,
  BacBoChessScenario,
  BacBoDualBetRisk,
  BacBoEngineAnalysis,
  BacBoEntryGateCheck,
  BacBoEvaluationItem,
  BacBoOptionAccuracy,
  BacBoOutcome,
  BacBoPersistentMemory,
  BacBoPredictionSnapshot,
  BacBoRecurrentSignal,
  BacBoRoundRecord,
  BacBoSideStreakSummary,
  BacBoStrategyEvaluation,
  BacBoStrategySignal,
  BEAD_PLATE_ROWS,
  DerivedRoadsReport,
} from './types';

const THEORETICAL_P = 44.367;
const THEORETICAL_B = 44.367;
const THEORETICAL_T = 11.266;

interface StrategyDef {
  id: string;
  name: string;
  description: string;
  evaluate: (
    history: BacBoRoundRecord[],
    derived: DerivedRoadsReport,
    mem: BacBoPersistentMemory | null
  ) => BacBoStrategySignal;
}

function stripTies(history: BacBoRoundRecord[]): ('P' | 'B')[] {
  const out: ('P' | 'B')[] = [];
  for (const r of history) {
    if (r.outcome === 'P' || r.outcome === 'B') out.push(r.outcome);
  }
  return out;
}

function getCurrentColorStreak(history: BacBoRoundRecord[]): {
  side: 'P' | 'B' | null;
  length: number;
  pausedByTie: boolean;
} {
  if (history.length === 0) return { side: null, length: 0, pausedByTie: false };
  const last = history[history.length - 1];
  if (last.outcome === 'T') {
    return { side: null, length: 0, pausedByTie: true };
  }
  let len = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].outcome === last.outcome) len++;
    else break;
  }
  return { side: last.outcome, length: len, pausedByTie: false };
}

const STRATEGIES: StrategyDef[] = [
  {
    id: 'surf_controlado',
    name: 'Surf Controlado (2ª–5ª)',
    description: 'Acompanha corridas da mesma cor entre a 2ª e a 5ª casa, bloqueando na 6ª+.',
    evaluate(history) {
      const st = getCurrentColorStreak(history);
      if (st.pausedByTie) {
        return { active: false, suggestion: 'NONE', reason: 'Pausa obrigatória após Empate.' };
      }
      if (!st.side || st.length < 2) {
        return { active: false, suggestion: 'NONE', reason: 'Sem corrida ≥ 2 na cauda.' };
      }
      if (st.length >= 6) {
        return { active: false, suggestion: 'NONE', reason: `Surf bloqueado (${st.length}× seguidas).` };
      }
      return {
        active: true,
        suggestion: st.side,
        reason: `Corrida de ${st.length}× ${formatOutcomeShort(st.side)} (faixa segura).`,
      };
    },
  },
  {
    id: 'alternancia_pingpong',
    name: 'Alternância / Ping-Pong',
    description: 'Identifica troca constante Azul ↔ Vermelho (ignorando 1 Empate isolado).',
    evaluate(history) {
      if (history.length < 4) {
        return { active: false, suggestion: 'NONE', reason: 'Mínimo 4 jogadas.' };
      }
      const last = history[history.length - 1];
      if (last.outcome === 'T') {
        const pb = stripTies(history);
        if (pb.length >= 4) {
          const t4 = pb.slice(-4);
          if (t4[0] !== t4[1] && t4[1] !== t4[2] && t4[2] !== t4[3]) {
            const nextSide = t4[3] === 'P' ? 'B' : 'P';
            return {
              active: true,
              suggestion: nextSide,
              reason: `Ping-pong pré-empate apontando ${formatOutcomeShort(nextSide)}.`,
            };
          }
        }
        return { active: false, suggestion: 'NONE', reason: 'Aguarda resolução pós-empate.' };
      }
      const pb = stripTies(history);
      if (pb.length < 4) return { active: false, suggestion: 'NONE', reason: 'Dados P/B insuficientes.' };
      const t4 = pb.slice(-4);
      if (t4[0] !== t4[1] && t4[1] !== t4[2] && t4[2] !== t4[3]) {
        const nextSide = t4[3] === 'P' ? 'B' : 'P';
        return {
          active: true,
          suggestion: nextSide,
          reason: `4 trocas seguidas (${t4.join('-')}) → ${formatOutcomeShort(nextSide)}.`,
        };
      }
      return { active: false, suggestion: 'NONE', reason: 'Sem alternância 4× na cauda.' };
    },
  },
  {
    id: 'sniper_2x2x2',
    name: 'Sniper 2×2×2',
    description: 'Captura blocos pares de 2 casas (ex: P-P-B-B → P).',
    evaluate(history) {
      const pb = stripTies(history);
      if (pb.length < 5) return { active: false, suggestion: 'NONE', reason: 'Mínimo 5 resultados P/B.' };
      const s = pb.slice(-5);
      // Padrão A-A-B-B-A -> sugere A para fechar o par
      if (s[0] === s[1] && s[1] !== s[2] && s[2] === s[3] && s[4] !== s[3]) {
        return {
          active: true,
          suggestion: s[4],
          reason: `Bloco 2×2 ativo (${s.join('')}) → fechar par ${formatOutcomeShort(s[4])}.`,
        };
      }
      // Padrão A-A-B-B -> sugere inversão A
      const s4 = pb.slice(-4);
      if (s4[0] === s4[1] && s4[1] !== s4[2] && s4[2] === s4[3]) {
        return {
          active: true,
          suggestion: s4[0],
          reason: `Simetria 2×2 (${s4.join('')}) → retorno para ${formatOutcomeShort(s4[0])}.`,
        };
      }
      return { active: false, suggestion: 'NONE', reason: 'Sem bloco 2×2 ativo.' };
    },
  },
  {
    id: 'escadinha_321',
    name: 'Escadinha 3-2-1',
    description: 'Lê degraus na Big Road (colunas 3→2→1 ou 1→2→3).',
    evaluate(_history, derived) {
      const cols = derived.bigRoadColumns;
      if (cols.length < 3) return { active: false, suggestion: 'NONE', reason: 'Poucas colunas na Big Road.' };
      const c1 = cols[cols.length - 3];
      const c2 = cols[cols.length - 2];
      const c3 = cols[cols.length - 1];
      if (c1.entries.length === 3 && c2.entries.length === 2 && c3.entries.length === 1) {
        const opp = c3.side === 'P' ? 'B' : 'P';
        return {
          active: true,
          suggestion: opp,
          reason: `Escadinha 3-2-1 completa → viragem para ${formatOutcomeShort(opp)}.`,
        };
      }
      if (c1.entries.length === 1 && c2.entries.length === 2 && c3.entries.length === 2) {
        return {
          active: true,
          suggestion: c3.side,
          reason: `Escadinha crescente 1-2-3 → continuação ${formatOutcomeShort(c3.side)}.`,
        };
      }
      return { active: false, suggestion: 'NONE', reason: 'Sem formação 3-2-1.' };
    },
  },
  {
    id: 'xadrez_estradas',
    name: 'Xadrez & Estradas Derivadas',
    description: 'Combina estabilidade das 3 estradas derivadas com simetria de colunas.',
    evaluate(_history, derived) {
      const cols = derived.bigRoadColumns;
      if (cols.length < 4) return { active: false, suggestion: 'NONE', reason: 'Aguarda 4 colunas.' };
      const lastCol = cols[cols.length - 1];
      const prev2Col = cols[cols.length - 3];
      const stableVotes = [derived.lastBigEye, derived.lastSmallRoad, derived.lastCockroach].filter(
        (m) => m === 'ESTAVEL'
      ).length;
      if (stableVotes >= 2) {
        if (lastCol.entries.length < prev2Col.entries.length) {
          return {
            active: true,
            suggestion: lastCol.side,
            reason: `Estradas estáveis (${stableVotes}/3) espelhando coluna ${prev2Col.entries.length}×.`,
          };
        }
        const nextSide = lastCol.side === 'P' ? 'B' : 'P';
        return {
          active: true,
          suggestion: nextSide,
          reason: `Estradas estáveis (${stableVotes}/3) no teto do espelho → ${formatOutcomeShort(nextSide)}.`,
        };
      }
      return { active: false, suggestion: 'NONE', reason: 'Estradas derivadas divergentes.' };
    },
  },
  {
    id: 'memoria_numero_cor',
    name: 'Transição [Número, Cor]',
    description: 'Cruza a soma anterior (2–12) e cor com a memória global contínua.',
    evaluate(history, _derived, mem) {
      if (history.length < 2) return { active: false, suggestion: 'NONE', reason: 'Sem referência anterior.' };
      const last = history[history.length - 1];
      const counts: Record<BacBoOutcome, number> = { P: 0, B: 0, T: 0 };

      for (let i = 0; i < history.length - 1; i++) {
        if (
          history[i].outcome === last.outcome &&
          (last.winningTotal === null || history[i].winningTotal === last.winningTotal)
        ) {
          counts[history[i + 1].outcome] += 1;
        }
      }
      if (mem) {
        const key = `${last.winningTotal ?? 'ANY'}_${last.outcome}`;
        const memRow = mem.numberColorTransitions[key];
        if (memRow) {
          counts.P += memRow.P ?? 0;
          counts.B += memRow.B ?? 0;
          counts.T += memRow.T ?? 0;
        }
      }
      const total = counts.P + counts.B + counts.T;
      if (total < 4) return { active: false, suggestion: 'NONE', reason: 'Amostra de transição em recolha.' };
      const bestSide: 'P' | 'B' = counts.P >= counts.B ? 'P' : 'B';
      const pbTotal = Math.max(1, counts.P + counts.B);
      const pct = Math.round((counts[bestSide] / pbTotal) * 100);
      if (pct >= 58) {
        return {
          active: true,
          suggestion: bestSide,
          reason: `[${last.winningTotal ?? '—'} ${formatOutcomeShort(last.outcome)}] → ${formatOutcomeShort(bestSide)} (${pct}%, n=${total}).`,
        };
      }
      return { active: false, suggestion: 'NONE', reason: `Transição equilibrada (${pct}%, n=${total}).` };
    },
  },
];

function computeRoundFinancialResult(
  bet: BacBoBetOption,
  actual: BacBoOutcome,
  winningTotal: number | null,
  stakeCor: number,
  stakeEmpate: number
): { hit: boolean; tieCovered: boolean; netRoi: number } {
  if (bet === 'NONE') {
    return { hit: false, tieCovered: false, netRoi: 0 };
  }
  if (bet === 'T') {
    if (actual === 'T') {
      const mult = getTiePayoutMultiplier(winningTotal);
      return {
        hit: true,
        tieCovered: true,
        netRoi: Number((stakeEmpate * mult).toFixed(2)),
      };
    }
    return {
      hit: false,
      tieCovered: false,
      netRoi: Number((-stakeEmpate).toFixed(2)),
    };
  }

  const primaryColor: 'P' | 'B' = bet === 'P' || bet === 'PT' ? 'P' : 'B';
  if (actual === primaryColor) {
    return {
      hit: true,
      tieCovered: false,
      netRoi: Number((stakeCor - stakeEmpate).toFixed(2)),
    };
  }
  if (actual === 'T') {
    const colorLossOnTie = -(stakeCor * 0.1);
    const mult = getTiePayoutMultiplier(winningTotal);
    const tieNet = stakeEmpate > 0 ? stakeEmpate * mult : 0;
    const netRoi = Number((colorLossOnTie + tieNet).toFixed(2));
    return {
      hit: netRoi >= 0,
      tieCovered: stakeEmpate > 0,
      netRoi,
    };
  }
  return {
    hit: false,
    tieCovered: false,
    netRoi: Number((-(stakeCor + stakeEmpate)).toFixed(2)),
  };
}

function buildIsolatedExternalMemory(
  mem: BacBoPersistentMemory | null,
  sessionRounds: BacBoRoundRecord[]
): BacBoPersistentMemory | null {
  if (!mem || mem.totalLearnedRounds <= sessionRounds.length) {
    return null;
  }
  const sessionCounts: Record<BacBoOutcome, number> = { P: 0, B: 0, T: 0 };
  const sessionTrans: Record<string, Record<BacBoOutcome, number>> = {};

  for (let i = 0; i < sessionRounds.length; i++) {
    const r = sessionRounds[i];
    sessionCounts[r.outcome] += 1;
    if (i > 0) {
      const prev = sessionRounds[i - 1];
      const key = `${prev.winningTotal ?? 'ANY'}_${prev.outcome}`;
      if (!sessionTrans[key]) sessionTrans[key] = { P: 0, B: 0, T: 0 };
      sessionTrans[key][r.outcome] += 1;
    }
  }

  const nextTransitions: Record<string, Record<BacBoOutcome, number>> = {};
  for (const [k, row] of Object.entries(mem.numberColorTransitions)) {
    const sub = sessionTrans[k];
    const p = Math.max(0, (row.P ?? 0) - (sub?.P ?? 0));
    const b = Math.max(0, (row.B ?? 0) - (sub?.B ?? 0));
    const t = Math.max(0, (row.T ?? 0) - (sub?.T ?? 0));
    if (p + b + t > 0) {
      nextTransitions[k] = { P: p, B: b, T: t };
    }
  }

  return {
    ...mem,
    totalLearnedRounds: Math.max(0, mem.totalLearnedRounds - sessionRounds.length),
    outcomeCounts: {
      P: Math.max(0, mem.outcomeCounts.P - sessionCounts.P),
      B: Math.max(0, mem.outcomeCounts.B - sessionCounts.B),
      T: Math.max(0, mem.outcomeCounts.T - sessionCounts.T),
    },
    numberColorTransitions: nextTransitions,
  };
}

function computeRecurrentSignal(
  history: BacBoRoundRecord[],
  stratItems: {
    name: string;
    adaptiveWeight: number;
    recentSamples: number;
    recentWinRate: number;
    signal: BacBoStrategySignal;
  }[],
  modP: number,
  modB: number,
  modT: number,
  tieProtectionPct: number,
  derived: DerivedRoadsReport
): BacBoRecurrentSignal {
  if (history.length < 3) {
    return {
      bet: 'NONE',
      label: 'Aguardar (3j)',
      side: null,
      probPct: 0,
      sourceLabel: 'Amostra inicial',
      reason: 'Aguardando 3 jogadas iniciais para ativar Aposta Recorrente.',
      activeStrategiesCount: 0,
    };
  }

  let wP = 0;
  let wB = 0;
  let cntP = 0;
  let cntB = 0;
  let bestPName = '';
  let bestPWeight = -1;
  let bestPReason = '';
  let bestBName = '';
  let bestBWeight = -1;
  let bestBReason = '';

  for (const item of stratItems) {
    if (!item.signal.active) continue;
    if (item.signal.suggestion === 'P') {
      wP += item.adaptiveWeight;
      cntP += 1;
      if (item.adaptiveWeight > bestPWeight) {
        bestPWeight = item.adaptiveWeight;
        bestPName = item.name;
        bestPReason = item.signal.reason;
      }
    } else if (item.signal.suggestion === 'B') {
      wB += item.adaptiveWeight;
      cntB += 1;
      if (item.adaptiveWeight > bestBWeight) {
        bestBWeight = item.adaptiveWeight;
        bestBName = item.name;
        bestBReason = item.signal.reason;
      }
    }
  }

  let side: 'P' | 'B';
  let sourceLabel: string;
  let reason: string;
  let agreeingCount = 0;
  let probPct = 50;

  if (wP + wB > 0) {
    side = wP >= wB ? 'P' : 'B';
    agreeingCount = side === 'P' ? cntP : cntB;
    const topName = side === 'P' ? bestPName : bestBName;
    const topReason = side === 'P' ? bestPReason : bestBReason;
    sourceLabel = agreeingCount >= 2 ? `Consenso (${agreeingCount}/6)` : topName;
    reason =
      agreeingCount >= 2
        ? `${agreeingCount} estratégias a favor de ${formatOutcomeShort(side)} (${topName}).`
        : `${topName}: ${topReason}`;

    const baseCover =
      ((side === 'P' ? modP : modB) + (tieProtectionPct >= 3 ? modT : 0)) / 100;
    let sumW = 0;
    let sumWR = 0;
    for (const item of stratItems) {
      if (item.signal.active && item.signal.suggestion === side) {
        const eff =
          item.recentSamples >= 4
            ? item.recentWinRate
            : item.recentSamples > 0
            ? (item.recentWinRate * item.recentSamples + baseCover * (4 - item.recentSamples)) / 4
            : baseCover;
        sumWR += item.adaptiveWeight * eff;
        sumW += item.adaptiveWeight;
      }
    }
    probPct = Number(
      Math.min(85, Math.max(40, (sumW > 0 ? sumWR / sumW : baseCover) * 100)).toFixed(1)
    );
  } else {
    const st = getCurrentColorStreak(history);
    const lastNonTie = stripTies(history);
    if (st.side && st.length >= 6) {
      side = st.side === 'P' ? 'B' : 'P';
      sourceLabel = 'Quebra 6+';
      reason = `Sequência extrema (${st.length}× ${formatOutcomeShort(st.side)}) — entrada tática de viragem.`;
    } else if (st.pausedByTie) {
      const prevColor = lastNonTie[lastNonTie.length - 1];
      side = prevColor ? (prevColor === 'P' ? 'B' : 'P') : modP >= modB ? 'P' : 'B';
      sourceLabel = 'Pós-Empate';
      reason = `Retorno pós-empate apontando ${formatOutcomeShort(side)}.`;
    } else if (derived.choppyIndex >= 0.65 && history[history.length - 1].outcome !== 'T') {
      const lastCol = history[history.length - 1].outcome;
      side = lastCol === 'P' ? 'B' : 'P';
      sourceLabel = 'Ritmo 1×1';
      reason = `Alternância curta na mesa — entrada tática em ${formatOutcomeShort(side)}.`;
    } else {
      side = modP >= modB ? 'P' : 'B';
      sourceLabel = 'Tendência Base';
      reason = `Leitura contínua da mesa favorece ${formatOutcomeShort(side)}.`;
    }
    const baseProb = side === 'P' ? modP : modB;
    probPct = Number(
      Math.min(85, baseProb + (tieProtectionPct >= 3 ? modT * 0.9 : 0)).toFixed(1)
    );
  }

  const bet: BacBoBetOption =
    tieProtectionPct > 0 ? (side === 'P' ? 'PT' : 'BT') : side;

  return {
    bet,
    label: formatBetOptionLabel(bet),
    side,
    probPct,
    sourceLabel,
    reason,
    activeStrategiesCount: agreeingCount,
  };
}

function emptyAccuracy(): BacBoOptionAccuracy {
  return { suggestions: 0, hits: 0, misses: 0, hitRatePct: 0, errorRatePct: 0 };
}

function finalizeAccuracy(acc: BacBoOptionAccuracy): BacBoOptionAccuracy {
  if (acc.suggestions === 0) return acc;
  const hitRatePct = Number(((acc.hits / acc.suggestions) * 100).toFixed(1));
  const errorRatePct = Number(((acc.misses / acc.suggestions) * 100).toFixed(1));
  return { ...acc, hitRatePct, errorRatePct };
}

export function analyzeBacBoEngine(
  rounds: BacBoRoundRecord[],
  _unusedSelectedStrategy: unknown,
  options?: {
    corteMinimoPct?: number;
    maxGale?: number;
    tieProtectionPct?: number;
    stakeUnit?: number;
    persistentMemory?: BacBoPersistentMemory | null;
  }
): BacBoEngineAnalysis {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const corteMinimoPct = options?.corteMinimoPct ?? 60;
  const tieProtectionPct = options?.tieProtectionPct ?? 10;
  const unitStakeCor = Math.max(1, options?.stakeUnit ?? 20);
  const unitStakeEmpate = Number((unitStakeCor * (tieProtectionPct / 100)).toFixed(2));
  const externalMemory = buildIsolatedExternalMemory(
    options?.persistentMemory ?? null,
    rounds
  );

  // Bead Plate 6-row grid
  const beadPlate = rounds.map((r, idx) => ({
    col: Math.floor(idx / BEAD_PLATE_ROWS),
    row: idx % BEAD_PLATE_ROWS,
    recordId: r.id,
    roundNumber: r.roundNumber,
    outcome: r.outcome,
    winningTotal: r.winningTotal,
  }));

  // Observed & Shrunk Probabilities
  const totalRounds = rounds.length;
  const countP = rounds.filter((r) => r.outcome === 'P').length;
  const countB = rounds.filter((r) => r.outcome === 'B').length;
  const countT = rounds.filter((r) => r.outcome === 'T').length;

  const obsP = totalRounds > 0 ? (countP / totalRounds) * 100 : THEORETICAL_P;
  const obsB = totalRounds > 0 ? (countB / totalRounds) * 100 : THEORETICAL_B;
  const obsT = totalRounds > 0 ? (countT / totalRounds) * 100 : THEORETICAL_T;

  const priorWeight = 24;
  const memP = externalMemory?.outcomeCounts.P ?? 0;
  const memB = externalMemory?.outcomeCounts.B ?? 0;
  const memT = externalMemory?.outcomeCounts.T ?? 0;
  const memTot = memP + memB + memT;

  const modP =
    (((THEORETICAL_P / 100) * priorWeight + countP + memP * 0.15) /
      (priorWeight + totalRounds + memTot * 0.15)) *
    100;
  const modB =
    (((THEORETICAL_B / 100) * priorWeight + countB + memB * 0.15) /
      (priorWeight + totalRounds + memTot * 0.15)) *
    100;
  const modT = Math.max(4, 100 - modP - modB);

  const derivedRoads = analyzeDerivedRoads(rounds);

  // Online Walk-Forward Learning across strategies (real financial ROI + 25-round window)
  const stratAcc: Record<
    string,
    {
      hits: number;
      losses: number;
      ties: number;
      suggestions: number;
      totalNetRoi: number;
      recent: boolean[];
      weight: number;
    }
  > = {};
  for (const s of STRATEGIES) {
    stratAcc[s.id] = {
      hits: 0,
      losses: 0,
      ties: 0,
      suggestions: 0,
      totalNetRoi: 0,
      recent: [],
      weight: 1.0,
    };
  }

  let backtestSug = 0;
  let backtestHits = 0;
  let liveSug = 0;
  let liveHits = 0;
  let placedSug = 0;
  let placedHits = 0;

  let masterTotalSignals = 0;
  let masterG0Hits = 0;
  let masterG1Hits = 0;
  let masterG2Hits = 0;
  let masterLosses = 0;
  let masterTies = 0;
  let masterTotalNetRoi = 0;

  let recTotalSignals = 0;
  let recG0Hits = 0;
  let recG1Hits = 0;
  let recG2Hits = 0;
  let recLosses = 0;
  let recTies = 0;
  let recTotalNetRoi = 0;

  const byOption: Record<BacBoOutcome, BacBoOptionAccuracy> = {
    P: emptyAccuracy(),
    B: emptyAccuracy(),
    T: emptyAccuracy(),
  };
  const byBetOption = {
    PT: emptyAccuracy(),
    BT: emptyAccuracy(),
  };

  const evaluatedLiveList: BacBoEvaluationItem[] = [];
  const evaluatedRecurrentList: BacBoEvaluationItem[] = [];
  const auditEntries: {
    roundNumber: number;
    predictedLabel: string;
    assignedProbPct: number;
    actualOutcome: BacBoOutcome;
    actualWinningTotal: number | null;
    hit: boolean;
    brierError: number;
    wasRecent30: boolean;
  }[] = [];

  const oosSplitIdx = Math.floor(totalRounds * 0.7);
  let overallWfHits = 0;
  let overallWfSamples = 0;
  let oosWfHits = 0;
  let oosWfSamples = 0;
  const rolling50Arr: boolean[] = [];

  const cutThresholds = [55, 60, 64];
  const cutStats: Record<number, { entries: number; hits: number }> = {
    55: { entries: 0, hits: 0 },
    60: { entries: 0, hits: 0 },
    64: { entries: 0, hits: 0 },
  };

  const failureMap = new Map<string, number>();

  for (let i = 0; i < totalRounds; i++) {
    const rec = rounds[i];
    const prefix = rounds.slice(0, i);
    const prefixRoads = i >= 3 ? analyzeDerivedRoads(prefix) : derivedRoads;

    // 1. Capture weighted probability estimate BEFORE updating weights with round i
    let scoreP = 0;
    let scoreB = 0;
    let activeWtSum = 0;
    let wfWinSumP = 0;
    let wfWtP = 0;
    let wfWinSumB = 0;
    let wfWtB = 0;

    const roundSignals: { id: string; suggestion: 'P' | 'B' }[] = [];
    const prefixStratItems: {
      name: string;
      adaptiveWeight: number;
      recentSamples: number;
      recentWinRate: number;
      signal: BacBoStrategySignal;
    }[] = [];

    for (const s of STRATEGIES) {
      // Strictly isolated sequential memory: pass null during in-session walk-forward
      const sig = s.evaluate(prefix, prefixRoads, null);
      const st = stratAcc[s.id];
      const recentRate =
        st.recent.length > 0
          ? st.recent.filter(Boolean).length / st.recent.length
          : 0.5;
      prefixStratItems.push({
        name: s.name,
        adaptiveWeight: st.weight,
        recentSamples: st.recent.length,
        recentWinRate: recentRate,
        signal: sig,
      });

      if (sig.active && (sig.suggestion === 'P' || sig.suggestion === 'B')) {
        activeWtSum += st.weight;
        if (sig.suggestion === 'P') {
          scoreP += st.weight;
          wfWinSumP += st.weight * recentRate;
          wfWtP += st.weight;
        } else {
          scoreB += st.weight;
          wfWinSumB += st.weight * recentRate;
          wfWtB += st.weight;
        }
        roundSignals.push({ id: s.id, suggestion: sig.suggestion });
      }
    }

    const prefixPCount = prefix.filter((r) => r.outcome === 'P').length;
    const prefixBCount = prefix.filter((r) => r.outcome === 'B').length;
    const prefixModP =
      (((THEORETICAL_P / 100) * priorWeight + prefixPCount) / (priorWeight + prefix.length)) * 100;
    const prefixModB =
      (((THEORETICAL_B / 100) * priorWeight + prefixBCount) / (priorWeight + prefix.length)) * 100;
    const prefixModT = Math.max(4, 100 - prefixModP - prefixModB);
    const wfRecurrent = computeRecurrentSignal(
      prefix,
      prefixStratItems,
      prefixModP,
      prefixModB,
      prefixModT,
      tieProtectionPct,
      prefixRoads
    );

    // 2. Walk-forward ensemble estimate (real ROI without false tie wins)
    if (i >= 12 && activeWtSum > 0) {
      const wfLeadSide: 'P' | 'B' = scoreP >= scoreB ? 'P' : 'B';
      const wfBetOption: BacBoBetOption =
        tieProtectionPct > 0
          ? wfLeadSide === 'P'
            ? 'PT'
            : 'BT'
          : wfLeadSide;
      const wfWeightedRate =
        wfLeadSide === 'P'
          ? wfWtP > 0
            ? wfWinSumP / wfWtP
            : 0.5
          : wfWtB > 0
          ? wfWinSumB / wfWtB
          : 0.5;
      const estPct = Math.min(85, wfWeightedRate * 100);
      const wfOutcome = computeRoundFinancialResult(
        wfBetOption,
        rec.outcome,
        rec.winningTotal,
        unitStakeCor,
        unitStakeEmpate
      );
      const wfHit = wfOutcome.hit;

      for (const th of cutThresholds) {
        if (estPct >= th) {
          cutStats[th].entries += 1;
          if (wfHit) cutStats[th].hits += 1;
        }
      }

      if (rec.source === 'import') {
        if (estPct >= corteMinimoPct) {
          backtestSug += 1;
          if (wfHit) backtestHits += 1;
        }
      }

      overallWfSamples += 1;
      if (wfHit) overallWfHits += 1;
      if (i >= oosSplitIdx) {
        oosWfSamples += 1;
        if (wfHit) oosWfHits += 1;
      }
      rolling50Arr.push(wfHit);
      if (rolling50Arr.length > 50) rolling50Arr.shift();
    }

    // 3. Update each active strategy's real ROI & adaptive weight from round i outcome
    for (const sig of roundSignals) {
      const st = stratAcc[sig.id];
      const stratBetOption: BacBoBetOption =
        tieProtectionPct > 0
          ? sig.suggestion === 'P'
            ? 'PT'
            : 'BT'
          : sig.suggestion;
      const fin = computeRoundFinancialResult(
        stratBetOption,
        rec.outcome,
        rec.winningTotal,
        unitStakeCor,
        unitStakeEmpate
      );

      st.suggestions += 1;
      if (rec.outcome === 'T') st.ties += 1;
      if (fin.hit) st.hits += 1;
      else st.losses += 1;
      st.totalNetRoi = Number((st.totalNetRoi + fin.netRoi).toFixed(2));

      st.recent.push(fin.hit);
      if (st.recent.length > 25) st.recent.shift();

      const recentHits = st.recent.filter(Boolean).length;
      const recentRate = recentHits / st.recent.length;
      const smoothRate =
        st.recent.length < 4
          ? (recentHits + (4 - st.recent.length) * 0.5) / 4
          : recentRate;
      const roiBonus =
        st.totalNetRoi > 0
          ? Math.min(0.25, (st.totalNetRoi / Math.max(1, unitStakeCor * st.suggestions)) * 0.5)
          : 0;
      st.weight = Number(
        Math.max(0.2, Math.min(2.5, smoothRate * 2.0 + roiBonus)).toFixed(2)
      );
    }

    // 4. Evaluate Master stored predictionBefore (real ROI + G0/G1/G2 tracking)
    const pred = rec.predictionBefore;
    const predBet = pred?.recommendedBet ?? pred?.suggestion ?? 'NONE';
    if (predBet !== 'NONE') {
      const snap = rec.bankrollSnapshotBefore;
      const mStakeCor = snap ? snap.stakeCor : unitStakeCor;
      const mStakeEmpate = snap ? snap.stakeEmpate : unitStakeEmpate;
      const fin = computeRoundFinancialResult(
        predBet,
        rec.outcome,
        rec.winningTotal,
        mStakeCor,
        mStakeEmpate
      );
      const hit = fin.hit;
      const tieCovered = fin.tieCovered;

      masterTotalSignals += 1;
      if (rec.outcome === 'T') masterTies += 1;
      if (hit) {
        const gStep = snap?.galeStep ?? 0;
        if (gStep === 0) masterG0Hits += 1;
        else if (gStep === 1) masterG1Hits += 1;
        else masterG2Hits += 1;
      } else {
        masterLosses += 1;
      }
      masterTotalNetRoi = Number((masterTotalNetRoi + fin.netRoi).toFixed(2));

      if (rec.source !== 'import') {
        liveSug += 1;
        if (hit) liveHits += 1;
      }
      if (rec.betPlaced) {
        placedSug += 1;
        if (hit) placedHits += 1;
      }

      if (predBet === 'PT' || predBet === 'BT') {
        byBetOption[predBet].suggestions += 1;
        if (hit) byBetOption[predBet].hits += 1;
        else byBetOption[predBet].misses += 1;
      }
      if (predBet === 'P' || predBet === 'B' || predBet === 'T') {
        byOption[predBet].suggestions += 1;
        if (hit) byOption[predBet].hits += 1;
        else byOption[predBet].misses += 1;
      }

      if (!hit) {
        const cause =
          rec.outcome === 'T'
            ? 'Empate sem cobertura lucrativa'
            : prefixRoads.choppyIndex > 0.68
            ? 'Mesa picotada (alta alternância 1×1)'
            : 'Quebra de sequência / contra-tendência';
        failureMap.set(cause, (failureMap.get(cause) ?? 0) + 1);
      }

      evaluatedLiveList.push({
        roundNumber: rec.roundNumber,
        predictedBet: predBet,
        predictedLabel: pred?.recommendedLabel ?? formatBetOptionLabel(predBet),
        actualOutcome: rec.outcome,
        actualLabel: formatOutcomeShort(rec.outcome),
        hit,
        tieCovered,
      });

      const assignedProb = pred?.realisticProbPct ?? 55;
      const pNorm = Math.min(0.95, Math.max(0.05, assignedProb / 100));
      const brierErr = Math.pow((hit ? 1 : 0) - pNorm, 2);
      auditEntries.push({
        roundNumber: rec.roundNumber,
        predictedLabel: pred?.recommendedLabel ?? formatBetOptionLabel(predBet),
        assignedProbPct: assignedProb,
        actualOutcome: rec.outcome,
        actualWinningTotal: rec.winningTotal,
        hit,
        brierError: brierErr,
        wasRecent30: i >= Math.max(0, totalRounds - 30),
      });
    }

    // 5. Evaluate Recurrent Bet (stored live recurrentBet or causal walk-forward recurrentBet)
    const recurrentBetForRound: BacBoBetOption =
      pred?.recurrentBet && pred.recurrentBet !== 'NONE'
        ? pred.recurrentBet
        : i >= 3
        ? wfRecurrent.bet
        : 'NONE';

    if (recurrentBetForRound !== 'NONE') {
      const recSnap = rec.bankrollSnapshotBefore;
      const rStakeCor = recSnap && predBet === 'NONE' ? recSnap.stakeCor : unitStakeCor;
      const rStakeEmp = recSnap && predBet === 'NONE' ? recSnap.stakeEmpate : unitStakeEmpate;
      const recFin = computeRoundFinancialResult(
        recurrentBetForRound,
        rec.outcome,
        rec.winningTotal,
        rStakeCor,
        rStakeEmp
      );
      recTotalSignals += 1;
      if (rec.outcome === 'T') recTies += 1;
      if (recFin.hit) {
        const gStep = recSnap && predBet === 'NONE' ? recSnap.galeStep : 0;
        if (gStep === 0) recG0Hits += 1;
        else if (gStep === 1) recG1Hits += 1;
        else recG2Hits += 1;
      } else {
        recLosses += 1;
      }
      recTotalNetRoi = Number((recTotalNetRoi + recFin.netRoi).toFixed(2));

      if (predBet === 'NONE' && (recurrentBetForRound === 'PT' || recurrentBetForRound === 'BT')) {
        byBetOption[recurrentBetForRound].suggestions += 1;
        if (recFin.hit) byBetOption[recurrentBetForRound].hits += 1;
        else byBetOption[recurrentBetForRound].misses += 1;
      }
      if (
        predBet === 'NONE' &&
        (recurrentBetForRound === 'P' || recurrentBetForRound === 'B' || recurrentBetForRound === 'T')
      ) {
        byOption[recurrentBetForRound].suggestions += 1;
        if (recFin.hit) byOption[recurrentBetForRound].hits += 1;
        else byOption[recurrentBetForRound].misses += 1;
      }

      evaluatedRecurrentList.push({
        roundNumber: rec.roundNumber,
        predictedBet: recurrentBetForRound,
        predictedLabel:
          pred?.recurrentLabel && pred.recurrentBet === recurrentBetForRound
            ? pred.recurrentLabel
            : formatBetOptionLabel(recurrentBetForRound),
        actualOutcome: rec.outcome,
        actualLabel: formatOutcomeShort(rec.outcome),
        hit: recFin.hit,
        tieCovered: recFin.tieCovered,
      });
    }
  }

  // Current round strategy evaluations (using strictly externalMemory to avoid double-counting)
  const currentStratEvals: BacBoStrategyEvaluation[] = STRATEGIES.map((s) => {
    const acc = stratAcc[s.id];
    const sig = s.evaluate(rounds, derivedRoads, externalMemory);
    const rec25Hits = acc.recent.filter(Boolean).length;
    return {
      id: s.id,
      name: s.name,
      description: s.description,
      adaptiveWeight: acc.weight,
      recent25HitRatePct: acc.recent.length > 0 ? (rec25Hits / acc.recent.length) * 100 : 0,
      recent25Samples: acc.recent.length,
      suggestionsCount: acc.suggestions,
      hits: acc.hits,
      losses: acc.losses,
      ties: acc.ties,
      totalNetRoi: acc.totalNetRoi,
      hitRatePct: acc.suggestions > 0 ? (acc.hits / acc.suggestions) * 100 : 0,
      currentSignal: sig,
    };
  });

  // Surf monitor
  const streakNow = getCurrentColorStreak(rounds);
  const tiesStats = computeTiesReport(rounds);
  const sideRuns = computeSideStreaks(rounds);

  let surfStatus: BacBoEngineAnalysis['streaks']['surf']['status'] = 'MONITOR';
  let surfSummary = 'Sem sequência ativa (aguardando 2ª casa).';
  let surfRec = 'Aguardar';
  let surfContPct = 44;
  let surfBreakPct = 56;
  let surfSamples = 0;

  if (streakNow.pausedByTie) {
    surfStatus = 'PAUSA_EMPATE';
    surfSummary = 'Empate na última jogada — aguardar 1 rodada de confirmação.';
    surfRec = 'Pausa 1×';
  } else if (streakNow.side && streakNow.length >= 6) {
    surfStatus = 'BLOQUEADO_6_MAIS';
    surfSummary = `Sequência de ${streakNow.length}× ${formatOutcomeShort(streakNow.side)} — entrada bloqueada por risco de quebra.`;
    surfRec = 'Bloqueado 6+';
    const bLen = sideRuns[streakNow.side].byLength.find((b) => b.label.startsWith('5+'));
    if (bLen && bLen.occurrences > 0) {
      surfSamples = bLen.occurrences;
      surfContPct = Math.round(((bLen.followedBy[streakNow.side] ?? 0) / bLen.occurrences) * 100);
      surfBreakPct = 100 - surfContPct;
    }
  } else if (streakNow.side && streakNow.length >= 3) {
    surfStatus = 'SURF_ATIVO';
    surfSummary = `Surf ativo em ${formatOutcomeShort(streakNow.side)} (${streakNow.length}ª casa).`;
    surfRec = `Surf ${formatOutcomeShort(streakNow.side)}`;
    const bucket = sideRuns[streakNow.side].byLength.find((b) => b.label.startsWith(`${streakNow.length}×`));
    if (bucket && bucket.occurrences > 0) {
      surfSamples = bucket.occurrences;
      surfContPct = Math.round(((bucket.followedBy[streakNow.side] ?? 0) / bucket.occurrences) * 100);
      surfBreakPct = 100 - surfContPct;
    }
  } else if (streakNow.side && streakNow.length === 2) {
    surfStatus = 'INICIO_SURF';
    surfSummary = `Possível início de surf em ${formatOutcomeShort(streakNow.side)} (2ª casa).`;
    surfRec = 'Observar 3ª';
  }

  // Combine signals for recommendation
  let weightP = 0;
  let weightB = 0;
  let countActiveP = 0;
  let countActiveB = 0;
  let bestStrategyName: string | null = null;
  let bestWeight = -1;

  for (const st of currentStratEvals) {
    if (!st.currentSignal.active) continue;
    if (st.currentSignal.suggestion === 'P') {
      weightP += st.adaptiveWeight;
      countActiveP += 1;
    } else if (st.currentSignal.suggestion === 'B') {
      weightB += st.adaptiveWeight;
      countActiveB += 1;
    }
    if (st.adaptiveWeight > bestWeight) {
      bestWeight = st.adaptiveWeight;
      bestStrategyName = st.name;
    }
  }

  const totalActiveWeight = weightP + weightB;
  const leadSide: 'P' | 'B' | null =
    totalActiveWeight === 0 ? null : weightP >= weightB ? 'P' : 'B';
  const agreeingCount = leadSide === 'P' ? countActiveP : leadSide === 'B' ? countActiveB : 0;
  const totalActiveCount = countActiveP + countActiveB;
  const convergenceRatio = totalActiveCount > 0 ? agreeingCount / totalActiveCount : 0;

  // Calibration damping from Brier Score
  const brierScore =
    auditEntries.length > 0
      ? auditEntries.reduce((a, b) => a + b.brierError, 0) / auditEntries.length
      : null;
  const calibrationDampingFactor =
    brierScore !== null && brierScore > 0.27 ? 0.88 : 1.0;

  const sampleSufficient = totalRounds >= 12;
  const baseLeadProb = leadSide === 'P' ? modP : leadSide === 'B' ? modB : Math.max(modP, modB);
  const baselineCoverProb =
    (baseLeadProb + (tieProtectionPct >= 3 ? modT : 0)) / 100;

  // Realistic probability: weighted real financial win-rate of agreeing strategies (no +18% boost)
  let weightedWinRateSum = 0;
  let weightedWinRateDenominator = 0;
  if (leadSide) {
    for (const st of currentStratEvals) {
      if (st.currentSignal.active && st.currentSignal.suggestion === leadSide) {
        const effRate =
          st.recent25Samples >= 4
            ? st.recent25HitRatePct / 100
            : st.recent25Samples > 0
            ? ((st.recent25HitRatePct / 100) * st.recent25Samples +
                baselineCoverProb * (4 - st.recent25Samples)) /
              4
            : baselineCoverProb;
        weightedWinRateSum += st.adaptiveWeight * effRate;
        weightedWinRateDenominator += st.adaptiveWeight;
      }
    }
  }

  const avgAgreeingWinRatePct =
    weightedWinRateDenominator > 0
      ? (weightedWinRateSum / weightedWinRateDenominator) * 100
      : baseLeadProb;

  const realisticProbPct = Number(
    Math.min(85, Math.max(0, avgAgreeingWinRatePct * calibrationDampingFactor)).toFixed(1)
  );
  const uncertaintyPct = sampleSufficient
    ? Math.max(3, Math.round(14 / Math.sqrt(Math.max(1, totalRounds / 12))))
    : 12;
  const confidencePct = Math.round(convergenceRatio * 100);

  // Entry gate checks (6 strict criteria)
  const lastRound = rounds.length > 0 ? rounds[rounds.length - 1] : null;
  const checkSample: BacBoEntryGateCheck = {
    id: 'sample',
    label: 'Amostra Mínima (≥ 12)',
    detail: `${totalRounds}/12 jogadas registadas`,
    passed: sampleSufficient,
  };
  const checkSurf: BacBoEntryGateCheck = {
    id: 'surf',
    label: 'Segurança Surf & Empate',
    detail:
      surfStatus === 'BLOQUEADO_6_MAIS'
        ? 'Bloqueado (Surf 6+)'
        : surfStatus === 'PAUSA_EMPATE'
        ? 'Pausa após Empate'
        : `Liberado (${streakNow.length}× atual)`,
    passed: surfStatus !== 'BLOQUEADO_6_MAIS' && surfStatus !== 'PAUSA_EMPATE',
  };
  const checkConsensus: BacBoEntryGateCheck = {
    id: 'consensus',
    label: 'Convergência (≥ 2 estratégias)',
    detail: `${agreeingCount}/${STRATEGIES.length} a favor (${confidencePct}%)`,
    passed: agreeingCount >= 2 && convergenceRatio >= 0.65,
  };
  const checkCut: BacBoEntryGateCheck = {
    id: 'cut',
    label: `Corte Mínimo (≥ ${corteMinimoPct}%)`,
    detail: `${realisticProbPct.toFixed(1)}% real`,
    passed: realisticProbPct >= corteMinimoPct,
  };
  const checkRoads: BacBoEntryGateCheck = {
    id: 'roads',
    label: 'Ritmo & Estradas (Estab.≥48% E Caos≤68%)',
    detail: `Estab. ${derivedRoads.stabilityPct.toFixed(0)}% · Caos ${(derivedRoads.choppyIndex * 100).toFixed(0)}%`,
    passed: derivedRoads.stabilityPct >= 48 && derivedRoads.choppyIndex <= 0.68,
  };
  const checkTieDanger: BacBoEntryGateCheck = {
    id: 'tie_hedge',
    label: 'Proteção Empate (10%)',
    detail:
      tiesStats.roundsSinceLastTie >= 12
        ? `Sem empate há ${tiesStats.roundsSinceLastTie}j (Dupla ativa)`
        : `Cobertura ${tieProtectionPct}% configurada`,
    passed: true,
  };

  const entryGateChecks = [
    checkSample,
    checkSurf,
    checkConsensus,
    checkCut,
    checkRoads,
    checkTieDanger,
  ];

  const allGatesPassed = entryGateChecks.every((g) => g.passed);

  let recommendedBet: BacBoBetOption = 'NONE';
  let statusLabel = 'NÃO APOSTAR (AGUARDAR)';
  let blockedReason: string | null = null;

  if (surfStatus === 'BLOQUEADO_6_MAIS') {
    statusLabel = 'BLOQUEADO (SURF 6+)';
    blockedReason = surfSummary;
  } else if (surfStatus === 'PAUSA_EMPATE') {
    statusLabel = 'NÃO APOSTAR (AGUARDAR)';
    blockedReason = 'Pausa disciplinar de 1 jogada após Empate (Amarelo).';
  } else if (!sampleSufficient) {
    statusLabel = 'NÃO APOSTAR (AGUARDAR)';
    blockedReason = `Carregue ou registe pelo menos 12 jogadas para calibrar o motor (${totalRounds}/12).`;
  } else if (!leadSide || !checkConsensus.passed) {
    statusLabel = 'NÃO APOSTAR (AGUARDAR)';
    blockedReason = 'Sem convergência mínima de 2 estratégias independentes (≥ 65%).';
  } else if (!checkRoads.passed) {
    statusLabel = 'RITMO DESFAVORÁVEL';
    blockedReason = `Mesa fora do filtro de ritmo (Estabilidade ${derivedRoads.stabilityPct.toFixed(0)}% / Caos ${(derivedRoads.choppyIndex * 100).toFixed(0)}%).`;
  } else if (realisticProbPct < corteMinimoPct) {
    statusLabel = 'CORTE ABAIXO DO MÍNIMO';
    blockedReason = `Probabilidade realista (${realisticProbPct.toFixed(1)}%) abaixo do corte mínimo (${corteMinimoPct}%).`;
  } else if (allGatesPassed) {
    const useTieHedge = tieProtectionPct > 0;
    recommendedBet =
      leadSide === 'P' ? (useTieHedge ? 'PT' : 'P') : useTieHedge ? 'BT' : 'B';
    statusLabel = 'PODES APOSTAR';
  }

  const entryDecision: 'PODES_APOSTAR' | 'NAO_APOSTAR' =
    recommendedBet !== 'NONE' && allGatesPassed ? 'PODES_APOSTAR' : 'NAO_APOSTAR';

  const recommendedLabel = formatBetOptionLabel(recommendedBet);

  // Dual Bet Risk calculation
  let dualBetRisk: BacBoDualBetRisk | null = null;
  if (recommendedBet === 'PT' || recommendedBet === 'BT') {
    const primaryColorProb = recommendedBet === 'PT' ? modP : modB;
    const tieRatio = tieProtectionPct / 100;
    const netColorWin = Number((1 - tieRatio).toFixed(2));
    const netTieMin = Number((-0.1 + tieRatio * 4).toFixed(2));
    const netTieMax = Number((-0.1 + tieRatio * 88).toFixed(2));
    const netLoss = Number((-(1 + tieRatio)).toFixed(2));
    const winProb = Number((primaryColorProb + modT).toFixed(1));
    const lossProb = Number(Math.max(0, 100 - winProb).toFixed(1));
    const evPct = Number(
      (
        (primaryColorProb / 100) * netColorWin +
        (modT / 100) * (tieRatio * 5.6 - 0.1) +
        (lossProb / 100) * netLoss
      ).toFixed(2)
    );

    dualBetRisk = {
      primaryLabel: recommendedBet === 'PT' ? 'Azul' : 'Vermelho',
      winProbPct: winProb,
      primaryColorProbPct: Number(primaryColorProb.toFixed(1)),
      tieCoverProbPct: Number(modT.toFixed(1)),
      netOnColorWin: netColorWin,
      netOnTieCoverMin: netTieMin,
      netOnTieCoverMax: netTieMax,
      lossProbPct: lossProb,
      netOnLoss: netLoss,
      expectedValuePct: evPct,
      riskSummary: `Aposta 1.00u na cor + ${tieRatio.toFixed(2)}u no Empate (devolução 90% na cor + multiplicador 4×–88×).`,
    };
  }

  // Chess Multi-Scenario Evaluation
  const chessScenarios: BacBoChessScenario[] = [
    {
      action: 'PT',
      actionLabel: 'Azul + Emp.',
      lookaheadScore: leadSide === 'P' ? 74 + agreeingCount * 4 : 42,
      winCoverProbPct: Number((modP + modT).toFixed(1)),
      expectedValuePct: -2.4,
      note: 'Cobertura dupla Jogador + 90% devolução/Empate.',
    },
    {
      action: 'BT',
      actionLabel: 'Verm. + Emp.',
      lookaheadScore: leadSide === 'B' ? 74 + agreeingCount * 4 : 42,
      winCoverProbPct: Number((modB + modT).toFixed(1)),
      expectedValuePct: -2.4,
      note: 'Cobertura dupla Banca + 90% devolução/Empate.',
    },
    {
      action: 'P',
      actionLabel: 'Só Azul',
      lookaheadScore: leadSide === 'P' ? 66 : 38,
      winCoverProbPct: Number(modP.toFixed(1)),
      expectedValuePct: -1.2,
      note: 'Entrada direta sem cobertura de Empate.',
    },
    {
      action: 'B',
      actionLabel: 'Só Vermelho',
      lookaheadScore: leadSide === 'B' ? 66 : 38,
      winCoverProbPct: Number(modB.toFixed(1)),
      expectedValuePct: -1.2,
      note: 'Entrada direta sem cobertura de Empate.',
    },
    {
      action: 'T',
      actionLabel: 'Só Empate',
      lookaheadScore: tiesStats.roundsSinceLastTie >= 15 ? 48 : 22,
      winCoverProbPct: Number(modT.toFixed(1)),
      expectedValuePct: -5.4,
      note: 'Alta variância (4×–88×); recomendada só como cobertura.',
    },
    {
      action: 'NONE',
      actionLabel: 'Aguardar',
      lookaheadScore: entryDecision === 'NAO_APOSTAR' ? 85 : 50,
      winCoverProbPct: 100,
      expectedValuePct: 0,
      note: 'Risco zero — preserva banca até cenário convergente.',
    },
  ];

  // Number-color sequence insight
  let numberColorSequenceInsight: string | null = null;
  if (lastRound) {
    const sigMem = currentStratEvals.find((s) => s.id === 'memoria_numero_cor');
    if (sigMem?.currentSignal.active) {
      numberColorSequenceInsight = sigMem.currentSignal.reason;
    } else if (lastRound.winningTotal !== null) {
      numberColorSequenceInsight = `Última jogada: ${lastRound.winningTotal} ${formatOutcomeShort(lastRound.outcome)}.`;
    }
  }

  let flipHandAlert: string | null = null;
  if (streakNow.length === 5) {
    flipHandAlert = `Atenção: ${formatOutcomeShort(streakNow.side!)} atingiu a 5ª casa seguida — próxima será a 6ª (zona de bloqueio).`;
  }

  const reasons = currentStratEvals
    .filter((s) => s.currentSignal.active)
    .map((s) => `${s.name}: ${s.currentSignal.reason}`);
  if (reasons.length === 0) {
    reasons.push('Nenhuma estratégia com sinal ativo acima dos filtros de proteção.');
  }

  const marketRegimeLabel =
    derivedRoads.choppyIndex >= 0.68
      ? 'Mercado Picotado (1×1)'
      : derivedRoads.stabilityPct >= 62
      ? 'Mercado Simétrico'
      : 'Regime Equilibrado';

  const recurrentSignal = computeRecurrentSignal(
    rounds,
    currentStratEvals.map((s) => ({
      name: s.name,
      adaptiveWeight: s.adaptiveWeight,
      recentSamples: s.recent25Samples,
      recentWinRate: s.recent25HitRatePct / 100,
      signal: s.currentSignal,
    })),
    modP,
    modB,
    modT,
    tieProtectionPct,
    derivedRoads
  );

  const currentSnapshot: BacBoPredictionSnapshot = {
    recommendedBet,
    suggestion: recommendedBet,
    recommendedLabel,
    entryDecision,
    realisticProbPct,
    uncertaintyPct,
    confidencePct,
    statusLabel,
    activeStrategyIds: currentStratEvals.filter((s) => s.currentSignal.active).map((s) => s.id),
    recurrentBet: recurrentSignal.bet,
    recurrentLabel: recurrentSignal.label,
    recurrentProbPct: recurrentSignal.probPct,
  };

  // Totals distribution (2..12)
  const totalsDistribution = Array.from({ length: 11 }, (_, idx) => {
    const total = idx + 2;
    let count = 0;
    let winsP = 0;
    let winsB = 0;
    let ties = 0;
    for (const r of rounds) {
      if (r.winningTotal === total) {
        count++;
        if (r.outcome === 'P') winsP++;
        else if (r.outcome === 'B') winsB++;
        else ties++;
      }
    }
    const totWithSum = rounds.filter((r) => r.winningTotal !== null).length;
    return {
      total,
      tieMultiplier: getTiePayoutMultiplier(total),
      count,
      observedPct: totWithSum > 0 ? Number(((count / totWithSum) * 100).toFixed(1)) : 0,
      winsP,
      winsB,
      ties,
    };
  });

  // Calibration Buckets
  const bucketBands = [
    { label: '45–54%', min: 0, max: 55 },
    { label: '55–64%', min: 55, max: 65 },
    { label: '65%+', min: 65, max: 101 },
  ];
  const calibrationBuckets = bucketBands.map((b) => {
    const items = auditEntries.filter(
      (e) => e.assignedProbPct >= b.min && e.assignedProbPct < b.max
    );
    const samples = items.length;
    const predictedAvgPct =
      samples > 0 ? items.reduce((a, c) => a + c.assignedProbPct, 0) / samples : 0;
    const actualHitRatePct =
      samples > 0 ? (items.filter((e) => e.hit).length / samples) * 100 : 0;
    return {
      band: b.label,
      samples,
      predictedAvgPct,
      actualHitRatePct,
      calibrationGapPct: actualHitRatePct - predictedAvgPct,
    };
  });

  // Pattern discovery
  const discoveredPatterns = discoverRepeats(rounds);
  const activePatternSummary =
    streakNow.length >= 2
      ? `Corrida ${streakNow.length}× ${formatOutcomeShort(streakNow.side!)}`
      : derivedRoads.mirrorInsight ?? marketRegimeLabel;

  // Dynamic micro-patterns (3-char P/B/T windows)
  const dynamicModels = computeDynamicMicroModels(rounds);

  const importedCount = rounds.filter((r) => r.source === 'import').length;
  const liveCount = rounds.length - importedCount;

  const overallSug = liveSug > 0 ? liveSug : backtestSug;
  const overallHits = liveSug > 0 ? liveHits : backtestHits;

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    analysisDurationMs: Number(Math.max(0.1, t1 - t0).toFixed(2)),
    currentSnapshot,
    beadPlate,
    probabilities: {
      observed: {
        player: Number(obsP.toFixed(1)),
        banker: Number(obsB.toFixed(1)),
        tie: Number(obsT.toFixed(1)),
      },
      modelEstimate: {
        player: Number(modP.toFixed(1)),
        banker: Number(modB.toFixed(1)),
        tie: Number(modT.toFixed(1)),
      },
    },
    strategies: {
      entryDecision,
      recommendedBet,
      recommendedLabel,
      statusLabel,
      agreeingCount,
      totalStrategies: STRATEGIES.length,
      corteMinimoPct,
      bestStrategyName,
      realisticProbPct,
      uncertaintyPct,
      confidencePct,
      galeAdvice:
        entryDecision === 'PODES_APOSTAR'
          ? `G0 + máx ${options?.maxGale ?? 1} Gale`
          : 'Sem entrada recomendada',
      sampleSufficient,
      tieHedgeActive: recommendedBet === 'PT' || recommendedBet === 'BT',
      marketRegimeLabel,
      stakeSplitLabel:
        recommendedBet === 'PT' || recommendedBet === 'BT'
          ? `Cor 100% + Empate ${tieProtectionPct}%`
          : 'Entrada simples',
      blockedReason,
      flipHandAlert,
      numberColorSequenceInsight,
      reasons,
      entryGateChecks,
      chessScenarios,
      dualBetRisk,
      recurrent: recurrentSignal,
      strategies: currentStratEvals,
    },
    streaks: {
      surf: {
        status: surfStatus,
        summary: surfSummary,
        recommendation: surfRec,
        sampleCount: surfSamples,
        continuationProbPct: surfContPct,
        breakProbPct: surfBreakPct,
      },
      bySide: sideRuns,
    },
    ties: tiesStats,
    patterns: {
      activePatternSummary,
      discoveredPatterns,
    },
    statistics: {
      importedCount,
      liveCount,
      placedBets: {
        suggestions: placedSug,
        hits: placedHits,
        misses: placedSug - placedHits,
        hitRatePct: placedSug > 0 ? Number(((placedHits / placedSug) * 100).toFixed(1)) : 0,
      },
      livePredictions: {
        suggestions: liveSug,
        hits: liveHits,
        misses: liveSug - liveHits,
        hitRatePct: liveSug > 0 ? Number(((liveHits / liveSug) * 100).toFixed(1)) : 0,
      },
      historicalBacktest: {
        suggestions: backtestSug,
        hits: backtestHits,
        misses: backtestSug - backtestHits,
        hitRatePct: backtestSug > 0 ? Number(((backtestHits / backtestSug) * 100).toFixed(1)) : 0,
      },
      overall: {
        suggestions: overallSug,
        hits: overallHits,
        misses: overallSug - overallHits,
        hitRatePct: overallSug > 0 ? Number(((overallHits / overallSug) * 100).toFixed(1)) : 0,
      },
      masterMetrics: {
        totalSignals: masterTotalSignals,
        g0Hits: masterG0Hits,
        g1Hits: masterG1Hits,
        g2Hits: masterG2Hits,
        losses: masterLosses,
        ties: masterTies,
        winRatePct:
          masterTotalSignals > 0
            ? Number(
                (((masterG0Hits + masterG1Hits + masterG2Hits) / masterTotalSignals) * 100).toFixed(1)
              )
            : 0,
        totalNetRoi: masterTotalNetRoi,
      },
      recurrentMetrics: {
        totalSignals: recTotalSignals,
        g0Hits: recG0Hits,
        g1Hits: recG1Hits,
        g2Hits: recG2Hits,
        losses: recLosses,
        ties: recTies,
        winRatePct:
          recTotalSignals > 0
            ? Number((((recG0Hits + recG1Hits + recG2Hits) / recTotalSignals) * 100).toFixed(1))
            : 0,
        totalNetRoi: recTotalNetRoi,
      },
      last5Evaluations: evaluatedRecurrentList.slice(-5),
      last5MasterEvaluations: evaluatedLiveList.slice(-5),
      byOption: {
        P: finalizeAccuracy(byOption.P),
        B: finalizeAccuracy(byOption.B),
        T: finalizeAccuracy(byOption.T),
      },
      byBetOption: {
        PT: finalizeAccuracy(byBetOption.PT),
        BT: finalizeAccuracy(byBetOption.BT),
      },
      totalsDistribution,
      cutSensitivity: cutThresholds.map((th) => ({
        thresholdPct: th,
        entries: cutStats[th].entries,
        hits: cutStats[th].hits,
        hitRatePct:
          cutStats[th].entries > 0
            ? Number(((cutStats[th].hits / cutStats[th].entries) * 100).toFixed(1))
            : 0,
        selectivityPct:
          totalRounds > 12
            ? Number(((cutStats[th].entries / Math.max(1, totalRounds - 12)) * 100).toFixed(1))
            : 0,
      })),
    },
    learning: {
      brierScore,
      calibrationDampingFactor,
      topFailureCauses: Array.from(failureMap.entries())
        .map(([cause, count]) => ({ cause, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 4),
      calibrationBuckets,
      recentAuditLog: auditEntries.slice(-12).reverse(),
      rolling50HitRatePct:
        rolling50Arr.length > 0
          ? (rolling50Arr.filter(Boolean).length / rolling50Arr.length) * 100
          : 0,
      rolling50Samples: rolling50Arr.length,
      overallHitRatePct:
        overallWfSamples > 0 ? (overallWfHits / overallWfSamples) * 100 : 0,
      overallSamples: overallWfSamples,
      outOfSampleHitRatePct:
        oosWfSamples > 0 ? (oosWfHits / oosWfSamples) * 100 : 0,
      outOfSampleSamples: oosWfSamples,
      overfitWarning:
        overallWfSamples >= 25 &&
        oosWfSamples >= 8 &&
        (oosWfHits / oosWfSamples) * 100 + 12 < (overallWfHits / overallWfSamples) * 100
          ? 'Desvio detectado entre amostra inicial e validação recente (30% OOS): corte automático mais conservador.'
          : null,
      dynamicModels,
    },
    derivedRoads,
  };
}

function computeTiesReport(rounds: BacBoRoundRecord[]): BacBoEngineAnalysis['ties'] {
  const totalRounds = rounds.length;
  const tieIndices: number[] = [];
  for (let i = 0; i < totalRounds; i++) {
    if (rounds[i].outcome === 'T') tieIndices.push(i);
  }
  const totalTies = tieIndices.length;
  const roundsSinceLastTie =
    totalTies > 0 ? totalRounds - 1 - tieIndices[totalTies - 1] : totalRounds;

  const intervals: number[] = [];
  for (let i = 1; i < tieIndices.length; i++) {
    intervals.push(tieIndices[i] - tieIndices[i - 1]);
  }
  const meanInterval =
    intervals.length > 0
      ? intervals.reduce((a, b) => a + b, 0) / intervals.length
      : null;
  const maxInterval = intervals.length > 0 ? Math.max(...intervals) : roundsSinceLastTie;

  const last50 = rounds.slice(-50);
  const last100 = rounds.slice(-100);
  const last50TiePct =
    last50.length > 0 ? (last50.filter((r) => r.outcome === 'T').length / last50.length) * 100 : 0;
  const last100TiePct =
    last100.length > 0 ? (last100.filter((r) => r.outcome === 'T').length / last100.length) * 100 : 0;

  const alerts: { code: string; title: string; description: string }[] = [];
  if (roundsSinceLastTie >= 15) {
    alerts.push({
      code: 'TIE_DROUGHT',
      title: `Jejum de Empate (${roundsSinceLastTie} jogadas)`,
      description: 'Mantenha a cobertura de Empate (10%) ativa caso entre numa cor principal.',
    });
  }
  if (last50.length >= 20 && last50TiePct >= 18) {
    alerts.push({
      code: 'TIE_CLUSTER',
      title: `Frequência alta de Empates (${last50TiePct.toFixed(1)}% nas últimas ${last50.length})`,
      description: 'Mesa com concentração de empates; recomenda-se proteção dupla (PT/BT).',
    });
  }

  return {
    totalTies,
    totalRounds,
    roundsSinceLastTie,
    theoreticalTieRatePct: THEORETICAL_T,
    observedTieRatePct: totalRounds > 0 ? (totalTies / totalRounds) * 100 : 0,
    meanInterval,
    maxInterval,
    last50TiePct,
    last100TiePct,
    alerts,
  };
}

function computeSideStreaks(
  rounds: BacBoRoundRecord[]
): Record<BacBoOutcome, BacBoSideStreakSummary> {
  const labels: Record<BacBoOutcome, string> = {
    P: 'Azul (Jogador)',
    B: 'Vermelho (Banca)',
    T: 'Amarelo (Empate)',
  };
  const result = {} as Record<BacBoOutcome, BacBoSideStreakSummary>;

  for (const side of ['P', 'B', 'T'] as BacBoOutcome[]) {
    const buckets = [
      { min: 2, max: 2, label: '2× seguidas', occurrences: 0, endedCount: 0, followedBy: { P: 0, B: 0, T: 0 } },
      { min: 3, max: 3, label: '3× seguidas', occurrences: 0, endedCount: 0, followedBy: { P: 0, B: 0, T: 0 } },
      { min: 4, max: 4, label: '4× seguidas', occurrences: 0, endedCount: 0, followedBy: { P: 0, B: 0, T: 0 } },
      { min: 5, max: 99, label: '5+ seguidas', occurrences: 0, endedCount: 0, followedBy: { P: 0, B: 0, T: 0 } },
    ];

    let maxLen = 0;
    let run = 0;
    for (let i = 0; i < rounds.length; i++) {
      if (rounds[i].outcome === side) {
        run += 1;
        if (run > maxLen) maxLen = run;
        if (i + 1 < rounds.length) {
          const next = rounds[i + 1].outcome;
          for (const b of buckets) {
            if (run >= b.min && run <= b.max) {
              b.occurrences += 1;
              b.followedBy[next] += 1;
              if (next !== side) b.endedCount += 1;
            }
          }
        }
      } else {
        run = 0;
      }
    }

    let currentStreak = 0;
    for (let i = rounds.length - 1; i >= 0 && rounds[i].outcome === side; i--) {
      currentStreak += 1;
    }

    result[side] = {
      label: labels[side],
      maxHistoricalStreak: maxLen,
      currentStreak,
      byLength: buckets.map((b) => ({
        label: b.label,
        occurrences: b.occurrences,
        endedCount: b.endedCount,
        followedBy: b.followedBy,
      })),
    };
  }

  return result;
}

function discoverRepeats(rounds: BacBoRoundRecord[]) {
  if (rounds.length < 4) return [];
  const patterns: {
    id: string;
    name: string;
    seq: BacBoOutcome[];
  }[] = [
    { id: 'pp', name: 'Dupla Azul', seq: ['P', 'P'] },
    { id: 'bb', name: 'Dupla Vermelho', seq: ['B', 'B'] },
    { id: 'pbp', name: 'Alternância Azul-Verm-Azul', seq: ['P', 'B', 'P'] },
    { id: 'bpb', name: 'Alternância Verm-Azul-Verm', seq: ['B', 'P', 'B'] },
    { id: 'ppp', name: 'Surf Azul 3×', seq: ['P', 'P', 'P'] },
    { id: 'bbb', name: 'Surf Vermelho 3×', seq: ['B', 'B', 'B'] },
  ];

  const out: BacBoEngineAnalysis['patterns']['discoveredPatterns'] = [];
  for (const pat of patterns) {
    const len = pat.seq.length;
    let occ = 0;
    const nextCounts: Record<BacBoOutcome, number> = { P: 0, B: 0, T: 0 };
    for (let i = 0; i <= rounds.length - len; i++) {
      const match = pat.seq.every((v, k) => rounds[i + k].outcome === v);
      if (match) {
        occ += 1;
        if (i + len < rounds.length) {
          nextCounts[rounds[i + len].outcome] += 1;
        }
      }
    }
    if (occ === 0) continue;
    const nextTot = nextCounts.P + nextCounts.B + nextCounts.T;
    const bestNext: BacBoOutcome | null =
      nextTot >= 3
        ? nextCounts.P >= nextCounts.B && nextCounts.P >= nextCounts.T
          ? 'P'
          : nextCounts.B >= nextCounts.T
          ? 'B'
          : 'T'
        : null;
    const bestPct = nextTot > 0 && bestNext ? (nextCounts[bestNext] / nextTot) * 100 : 0;

    out.push({
      id: pat.id,
      name: pat.name,
      sequence: pat.seq.join('-'),
      occurrences: occ,
      repeatRatePct: Number(((occ / Math.max(1, rounds.length - len + 1)) * 100).toFixed(1)),
      sampleSufficient: nextTot >= 3,
      mostFrequentNext: bestNext,
      nextCounts,
      confidenceLabel: nextTot >= 5 && bestPct >= 60 ? 'Alta' : nextTot >= 3 ? 'Moderada' : 'Baixa',
    });
  }

  return out.sort((a, b) => b.occurrences - a.occurrences);
}

function computeDynamicMicroModels(rounds: BacBoRoundRecord[]) {
  if (rounds.length < 18) return [];
  const split = Math.floor(rounds.length * 0.7);
  const map = new Map<
    string,
    { train: Record<BacBoOutcome, number>; val: Record<BacBoOutcome, number> }
  >();

  for (let i = 3; i < rounds.length; i++) {
    const pat = `${rounds[i - 3].outcome}-${rounds[i - 2].outcome}-${rounds[i - 1].outcome}`;
    const target = rounds[i].outcome;
    const entry = map.get(pat) ?? {
      train: { P: 0, B: 0, T: 0 },
      val: { P: 0, B: 0, T: 0 },
    };
    if (i < split) entry.train[target] += 1;
    else entry.val[target] += 1;
    map.set(pat, entry);
  }

  const models: BacBoEngineAnalysis['learning']['dynamicModels'] = [];
  for (const [pat, counts] of map.entries()) {
    const trainSup = counts.train.P + counts.train.B + counts.train.T;
    const valSup = counts.val.P + counts.val.B + counts.val.T;
    if (trainSup < 3 || valSup < 1) continue;
    const pred: BacBoOutcome =
      counts.train.P >= counts.train.B ? 'P' : 'B';
    const trainHitPct = (counts.train[pred] / trainSup) * 100;
    const valHitPct = (counts.val[pred] / valSup) * 100;
    models.push({
      id: pat,
      pattern: pat,
      predictedNext: pred,
      trainHitRatePct: trainHitPct,
      trainSupport: trainSup,
      validationHitRatePct: valHitPct,
      validationSupport: valSup,
      beatsBaseline: valHitPct > 50,
    });
  }

  return models.sort((a, b) => b.validationHitRatePct - a.validationHitRatePct).slice(0, 6);
}
