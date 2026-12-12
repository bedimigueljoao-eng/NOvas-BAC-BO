export type BacBoOutcome = 'P' | 'B' | 'T';
export type BacBoBetOption = 'P' | 'B' | 'T' | 'PT' | 'BT' | 'NONE';
export type DerivedRoadMark = 'ESTAVEL' | 'CAOTICO';

export const BEAD_PLATE_ROWS = 6;

export interface BacBoPredictionSnapshot {
  recommendedBet: BacBoBetOption;
  suggestion?: BacBoBetOption;
  recommendedLabel: string;
  entryDecision: 'PODES_APOSTAR' | 'NAO_APOSTAR';
  realisticProbPct: number;
  uncertaintyPct: number;
  confidencePct: number;
  statusLabel: string;
  activeStrategyIds?: string[];
  recurrentBet?: BacBoBetOption;
  recurrentLabel?: string;
  recurrentProbPct?: number;
}

export interface BacBoRecurrentSignal {
  bet: BacBoBetOption;
  label: string;
  side: 'P' | 'B' | null;
  probPct: number;
  sourceLabel: string;
  reason: string;
  activeStrategiesCount: number;
}

export interface BacBoBankrollSnapshot {
  bancaAtual: number;
  operandoGordura: boolean;
  galeStep: number;
  stakeCor: number;
  stakeEmpate: number;
  deltaApplied: number;
}

export interface BacBoRoundRecord {
  id: string;
  roundNumber: number;
  timestamp: string;
  outcome: BacBoOutcome;
  playerTotal: number | null;
  bankerTotal: number | null;
  winningTotal: number | null;
  playerDice: [number, number] | null;
  bankerDice: [number, number] | null;
  source: 'ocr' | 'manual' | 'import';
  externalSource?: 'edge-extension' | 'manual-panel' | 'android-ocr' | 'web';
  readingStatus?: 'confirmed' | 'dubious' | 'corrected';
  correctionNote?: string | null;
  originalReading?: {
    outcome: BacBoOutcome;
    playerTotal: number | null;
    bankerTotal: number | null;
    winningTotal: number | null;
  } | null;
  betPlaced?: boolean;
  predictionBefore?: BacBoPredictionSnapshot | null;
  bankrollSnapshotBefore?: BacBoBankrollSnapshot | null;
}

export interface BacBoPersistentMemory {
  version: number;
  totalLearnedRounds: number;
  sessionsCount: number;
  outcomeCounts: Record<BacBoOutcome, number>;
  numberColorTransitions: Record<string, Record<BacBoOutcome, number>>;
}

export interface BacBoBankrollConfig {
  bancaInicial: number;
  bancaAtual: number;
  stakePct: number;
  tieProtectionPct: number;
  corteMinimoPct: number;
  stopGreenPct: number;
  stopLossPct: number;
  maxGale: 0 | 1 | 2;
  galeStep: number;
  operandoGordura: boolean;
}

export interface BacBoBankrollPlan {
  status: 'OPERATING' | 'MODO_GORDURA' | 'STOP_GREEN_META' | 'STOP_LOSS';
  lucroSessao: number;
  lucroSessaoPct: number;
  metaStopGreenValor: number;
  limiteStopLossValor: number;
  galeStep: number;
  galeMultiplier: number;
  stakeCor: number;
  stakeEmpate: number;
  totalRisco: number;
  devolucaoCorEmpate: number;
}

export interface BigRoadColumn {
  colIndex: number;
  side: 'P' | 'B';
  entries: { roundNumber: number; tieCount: number }[];
}

export interface BigRoadGridCell {
  col: number;
  row: number;
  colIndex: number;
  side: 'P' | 'B';
  tieCount: number;
}

export interface DerivedRoadGridCell {
  col: number;
  row: number;
  mark: DerivedRoadMark;
}

export interface DerivedRoadsReport {
  bigRoadColumns: BigRoadColumn[];
  bigEyeBoy: DerivedRoadMark[];
  smallRoad: DerivedRoadMark[];
  cockroachPig: DerivedRoadMark[];
  lastBigEye: DerivedRoadMark | null;
  lastSmallRoad: DerivedRoadMark | null;
  lastCockroach: DerivedRoadMark | null;
  stabilityPct: number;
  choppyIndex: number;
  summary: string;
  mirrorInsight: string | null;
}

export interface BacBoEntryGateCheck {
  id: string;
  label: string;
  detail: string;
  passed: boolean;
}

export interface BacBoChessScenario {
  action: BacBoBetOption;
  actionLabel: string;
  lookaheadScore: number;
  winCoverProbPct: number;
  expectedValuePct: number;
  note: string;
}

export interface BacBoDualBetRisk {
  primaryLabel: string;
  winProbPct: number;
  primaryColorProbPct: number;
  tieCoverProbPct: number;
  netOnColorWin: number;
  netOnTieCoverMin: number;
  netOnTieCoverMax: number;
  lossProbPct: number;
  netOnLoss: number;
  expectedValuePct: number;
  riskSummary: string;
}

export interface BacBoStrategySignal {
  active: boolean;
  suggestion: BacBoOutcome | 'NONE';
  reason: string;
}

export interface BacBoStrategyEvaluation {
  id: string;
  name: string;
  description: string;
  adaptiveWeight: number;
  recent25HitRatePct: number;
  recent25Samples: number;
  suggestionsCount: number;
  hits: number;
  losses: number;
  ties: number;
  totalNetRoi: number;
  hitRatePct: number;
  currentSignal: BacBoStrategySignal;
}

export interface BacBoMasterMetrics {
  totalSignals: number;
  g0Hits: number;
  g1Hits: number;
  g2Hits: number;
  losses: number;
  ties: number;
  winRatePct: number;
  totalNetRoi: number;
}

export interface BacBoSideStreakSummary {
  label: string;
  maxHistoricalStreak: number;
  currentStreak: number;
  byLength: {
    label: string;
    occurrences: number;
    endedCount: number;
    followedBy: Record<BacBoOutcome, number>;
  }[];
}

export interface BacBoEvaluationItem {
  roundNumber: number;
  predictedBet: BacBoBetOption;
  predictedLabel: string;
  actualOutcome: BacBoOutcome;
  actualLabel: string;
  hit: boolean;
  tieCovered: boolean;
}

export interface BacBoOptionAccuracy {
  suggestions: number;
  hits: number;
  misses: number;
  hitRatePct: number;
  errorRatePct: number;
}

export interface BacBoEngineAnalysis {
  analysisDurationMs: number;
  currentSnapshot: BacBoPredictionSnapshot;
  beadPlate: {
    col: number;
    row: number;
    recordId: string;
    roundNumber: number;
    outcome: BacBoOutcome;
    winningTotal: number | null;
  }[];
  probabilities: {
    observed: { player: number; banker: number; tie: number };
    modelEstimate: { player: number; banker: number; tie: number };
  };
  strategies: {
    entryDecision: 'PODES_APOSTAR' | 'NAO_APOSTAR';
    recommendedBet: BacBoBetOption;
    recommendedLabel: string;
    statusLabel: string;
    agreeingCount: number;
    totalStrategies: number;
    corteMinimoPct: number;
    bestStrategyName: string | null;
    realisticProbPct: number;
    uncertaintyPct: number;
    confidencePct: number;
    galeAdvice: string;
    sampleSufficient: boolean;
    tieHedgeActive: boolean;
    marketRegimeLabel: string;
    stakeSplitLabel: string;
    blockedReason: string | null;
    flipHandAlert: string | null;
    numberColorSequenceInsight: string | null;
    reasons: string[];
    entryGateChecks: BacBoEntryGateCheck[];
    chessScenarios: BacBoChessScenario[];
    dualBetRisk: BacBoDualBetRisk | null;
    recurrent: BacBoRecurrentSignal;
    strategies: BacBoStrategyEvaluation[];
  };
  streaks: {
    surf: {
      status:
        | 'BLOQUEADO_6_MAIS'
        | 'PAUSA_EMPATE'
        | 'SURF_ATIVO'
        | 'INICIO_SURF'
        | 'RISCO_QUEBRA'
        | 'MONITOR';
      summary: string;
      recommendation: string;
      sampleCount: number;
      continuationProbPct: number;
      breakProbPct: number;
    };
    bySide: Record<BacBoOutcome, BacBoSideStreakSummary>;
  };
  ties: {
    totalTies: number;
    totalRounds: number;
    roundsSinceLastTie: number;
    theoreticalTieRatePct: number;
    observedTieRatePct: number;
    meanInterval: number | null;
    maxInterval: number;
    last50TiePct: number;
    last100TiePct: number;
    alerts: { code: string; title: string; description: string }[];
  };
  patterns: {
    activePatternSummary: string;
    discoveredPatterns: {
      id: string;
      name: string;
      sequence: string;
      occurrences: number;
      repeatRatePct: number;
      sampleSufficient: boolean;
      mostFrequentNext: BacBoOutcome | null;
      nextCounts: Record<BacBoOutcome, number>;
      confidenceLabel: string;
    }[];
  };
  statistics: {
    importedCount: number;
    liveCount: number;
    placedBets: { suggestions: number; hits: number; misses: number; hitRatePct: number };
    livePredictions: { suggestions: number; hits: number; misses: number; hitRatePct: number };
    historicalBacktest: { suggestions: number; hits: number; misses: number; hitRatePct: number };
    overall: { suggestions: number; hits: number; misses: number; hitRatePct: number };
    masterMetrics: BacBoMasterMetrics;
    recurrentMetrics: BacBoMasterMetrics;
    last5Evaluations: BacBoEvaluationItem[];
    last5MasterEvaluations: BacBoEvaluationItem[];
    byOption: Record<BacBoOutcome, BacBoOptionAccuracy>;
    byBetOption: {
      PT: BacBoOptionAccuracy;
      BT: BacBoOptionAccuracy;
    };
    totalsDistribution: {
      total: number;
      tieMultiplier: number;
      count: number;
      observedPct: number;
      winsP: number;
      winsB: number;
      ties: number;
    }[];
    cutSensitivity: {
      thresholdPct: number;
      entries: number;
      hits: number;
      hitRatePct: number;
      selectivityPct: number;
    }[];
  };
  learning: {
    brierScore: number | null;
    calibrationDampingFactor: number;
    topFailureCauses: { cause: string; count: number }[];
    calibrationBuckets: {
      band: string;
      samples: number;
      predictedAvgPct: number;
      actualHitRatePct: number;
      calibrationGapPct: number;
    }[];
    recentAuditLog: {
      roundNumber: number;
      predictedLabel: string;
      assignedProbPct: number;
      actualOutcome: BacBoOutcome;
      actualWinningTotal: number | null;
      hit: boolean;
      brierError: number;
    }[];
    rolling50HitRatePct: number;
    rolling50Samples: number;
    overallHitRatePct: number;
    overallSamples: number;
    outOfSampleHitRatePct: number;
    outOfSampleSamples: number;
    overfitWarning: string | null;
    dynamicModels: {
      id: string;
      pattern: string;
      predictedNext: BacBoOutcome;
      trainHitRatePct: number;
      trainSupport: number;
      validationHitRatePct: number;
      validationSupport: number;
      beatsBaseline: boolean;
    }[];
  };
  derivedRoads: DerivedRoadsReport;
}

export interface BacBoTestReport {
  executedAt: string;
  passed: number;
  total: number;
  cases: { name: string; passed: boolean; details: string }[];
}

export interface EdgeAppSyncSnapshot {
  updatedAt: string;
  appActive: boolean;
  roundsCount: number;
  lastRound: {
    roundNumber: number;
    outcome: BacBoOutcome;
    playerTotal: number | null;
    bankerTotal: number | null;
    winningTotal: number | null;
    readingStatus?: string;
    timestamp: string;
  } | null;
  lastReadingStatus: string;
  prediction: {
    entryDecision: 'PODES_APOSTAR' | 'NAO_APOSTAR';
    recommendedBet: BacBoBetOption;
    recommendedLabel: string;
    statusLabel: string;
    realisticProbPct: number;
    uncertaintyPct: number;
    confidencePct: number;
    blockedReason: string | null;
    stakeSplitLabel: string;
    analysisDurationMs: number;
    recurrentBet?: BacBoBetOption;
    recurrentLabel?: string;
    recurrentProbPct?: number;
  };
  stats: {
    totalEvaluated: number;
    placedCount: number;
    hits: number;
    misses: number;
    hitRatePct: number;
    masterHitRatePct?: number;
    recurrentHitRatePct?: number;
    last4Evaluations: {
      roundNumber: number;
      predictedLabel: string;
      actualLabel: string;
      hit: boolean;
      tieCovered: boolean;
    }[];
  };
}

export interface EdgeBridgeIngestEvent {
  clientEventId: string;
  type: 'history_batch' | 'correct_last' | 'live_round' | 'manual_round';
  timestamp?: string;
  outcome?: BacBoOutcome | null;
  playerTotal?: number | null;
  bankerTotal?: number | null;
  winningTotal?: number | null;
  correctionNote?: string | null;
  items?: { outcome: BacBoOutcome; total?: number | null }[];
  sequenceHints?: { summary?: string };
  betPlaced?: boolean;
  dubious?: boolean;
}
