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

function didBetHit(bet: BacBoBetOption, actual: BacBoOutcome): { hit: boolean; tieCovered: boolean } {
  if (bet === 'NONE') return { hit: false, tieCovered: false };
  if (bet === 'PT') return { hit: actual === 'P' || actual === 'T', tieCovered: actual === 'T' };
  if (bet === 'BT') return { hit: actual === 'B' || actual === 'T', tieCovered: actual === 'T' };
  return { hit: bet === actual, tieCovered: false };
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
    persistentMemory?: BacBoPersistentMemory | null;
  }
): BacBoEngineAnalysis {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const corteMinimoPct = options?.corteMinimoPct ?? 60;
  const tieProtectionPct = options?.tieProtectionPct ?? 10;
  const persistentMemory = options?.persistentMemory ?? null;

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
  const memP = persistentMemory?.outcomeCounts.P ?? 0;
  const memB = persistentMemory?.outcomeCounts.B ?? 0;
  const memT = persistentMemory?.outcomeCounts.T ?? 0;
  const memTot = memP + memB + memT;

  const modP = ((THEORETICAL_P / 100) * priorWeight + countP + memP * 0.15) / (priorWeight + totalRounds + memTot * 0.15) * 100;
  const modB = ((THEORETICAL_B / 100) * priorWeight + countB + memB * 0.15) / (priorWeight + totalRounds + memTot * 0.15) * 100;
  const modT = Math.max(4, 100 - modP - modB);

  const derivedRoads = analyzeDerivedRoads(rounds);

  // Online Walk-Forward Learning across strategies
  const stratAcc: Record<string, { hits: number; suggestions: number; recent: boolean[]; weight: number }> = {};
  for (const s of STRATEGIES) {
    stratAcc[s.id] = { hits: 0, suggestions: 0, recent: [], weight: 1.0 };
  }

  let backtestSug = 0;
  let backtestHits = 0;
  let liveSug = 0;
  let liveHits = 0;
  let placedSug = 0;
  let placedHits = 0;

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

    // Evaluate each strategy on prefix -> compare to rec.outcome
    let scoreP = 0;
    let scoreB = 0;
    let activeWtSum = 0;

    for (const s of STRATEGIES) {
      const sig = s.evaluate(prefix, prefixRoads, persistentMemory);
      if (sig.active && sig.suggestion !== 'NONE') {
        const st = stratAcc[s.id];
        st.suggestions += 1;
        const isHit = sig.suggestion === rec.outcome;
        if (isHit) {
          st.hits += 1;
          st.weight = Math.min(2.2, Number((st.weight + 0.08).toFixed(2)));
        } else if (rec.outcome !== 'T') {
          st.weight = Math.max(0.25, Number((st.weight - 0.09).toFixed(2)));
        }
        st.recent.push(isHit);
        if (st.recent.length > 25) st.recent.shift();

        activeWtSum += st.weight;
        if (sig.suggestion === 'P') scoreP += st.weight;
        if (sig.suggestion === 'B') scoreB += st.weight;
      }
    }

    // Walk-forward ensemble estimate for cut sensitivity & calibration
    if (i >= 12 && activeWtSum > 0) {
      const leadShare = Math.max(scoreP, scoreB) / activeWtSum;
      const estPct = 44.4 + leadShare * 22 + (prefixRoads.stabilityPct >= 58 ? 4 : 0);
      const wfBet: BacBoOutcome = scoreP >= scoreB ? 'P' : 'B';
      const wfHit = wfBet === rec.outcome || rec.outcome === 'T';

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

    // Evaluate stored predictionBefore (authoritative live/manual predictions)
    const pred = rec.predictionBefore;
    const predBet = pred?.recommendedBet ?? pred?.suggestion ?? 'NONE';
    if (predBet !== 'NONE') {
      const { hit, tieCovered } = didBetHit(predBet, rec.outcome);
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
            ? 'Empate inesperado sem proteção total'
            : prefixRoads.choppyIndex >= 0.68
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
  }

  // Current round strategy evaluations
  const currentStratEvals: BacBoStrategyEvaluation[] = STRATEGIES.map((s) => {
    const acc = stratAcc[s.id];
    const sig = s.evaluate(rounds, derivedRoads, persistentMemory);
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
  const baseLeadProb = leadSide === 'P' ? modP : leadSide === 'B' ? modB : 44.4;
  const tieBonus = tieProtectionPct > 0 ? modT * 0.88 : 0;
  const rawSignalBoost =
    leadSide && totalActiveWeight > 0
      ? Math.min(18, agreeingCount * 4.5 + (derivedRoads.stabilityPct >= 56 ? 3.5 : 0))
      : 0;

  const realisticProbPct = Number(
    Math.min(
      82,
      Math.max(44.4, (baseLeadProb + tieBonus + rawSignalBoost) * calibrationDampingFactor)
    ).toFixed(1)
  );
  const uncertaintyPct = sampleSufficient
    ? Math.max(3, Math.round(14 / Math.sqrt(Math.max(1, totalRounds / 12))))
    : 12;
  const confidencePct = Math.round(convergenceRatio * 100);

  // Entry gate checks (6 criteria)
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
    detail: `${agreeingCount}/${STRATEGIES.length} a favor`,
    passed: agreeingCount >= 2 && convergenceRatio >= 0.65,
  };
  const checkCut: BacBoEntryGateCheck = {
    id: 'cut',
    label: `Corte Mínimo (≥ ${corteMinimoPct}%)`,
    detail: `${realisticProbPct.toFixed(1)}% calc.`,
    passed: realisticProbPct >= corteMinimoPct,
  };
  const checkRoads: BacBoEntryGateCheck = {
    id: 'roads',
    label: 'Estradas Derivadas / Ritmo',
    detail: `Estab. ${derivedRoads.stabilityPct.toFixed(0)}% · Caos ${(derivedRoads.choppyIndex * 100).toFixed(0)}%`,
    passed: derivedRoads.stabilityPct >= 48 || derivedRoads.choppyIndex <= 0.72,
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
  } else if (!leadSide || agreeingCount < 2) {
    statusLabel = 'NÃO APOSTAR (AGUARDAR)';
    blockedReason = 'Sem convergência mínima de 2 estratégias independentes.';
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
      last5Evaluations: evaluatedLiveList.slice(-5),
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
