import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  Crosshair,
  Globe,
  RotateCcw,
  Undo2,
  Upload,
  XCircle,
} from 'lucide-react';
import { BacBoDashboard, BacBoMainTab } from './components/BacBoDashboard';
import { AndroidBuilderTab } from './components/AndroidBuilderTab';
import {
  advanceBankrollAfterRound,
  analyzeBacBoEngine,
  BacBoBankrollConfig,
  BacBoBetOption,
  BacBoOutcome,
  BacBoPersistentMemory,
  BacBoRoundRecord,
  buildPreSessionBacBoRounds,
  clearAllRounds,
  clearPersistentMemory,
  correctBacBoRound,
  EdgeAppSyncSnapshot,
  EdgeBridgeIngestEvent,
  formatBetOptionLabel,
  formatBetOptionShort,
  formatOutcomeShort,
  incrementPersistentSessionCount,
  learnBatchIntoPersistentMemory,
  loadBankrollConfigSync,
  loadPersistentMemorySync,
  loadRoundsFromIndexedDb,
  loadRoundsSync,
  parseBacBoBatchSequence,
  processNativeBacBoDetection,
  saveBankrollConfig,
  saveRounds,
  scanBacBoScreenshotImage,
  updatePersistentMemoryWithRound,
  validateAndBuildBacBoRound,
} from './modules/bacbo';
import { BrowserScanner, isNativeAndroidApp } from './plugins/browserScanner';

const STORAGE_KEY_BASE_COUNT = 'roletavision_bacbo_base_count_v1';
const STORAGE_KEY_BROWSER_URL = 'roletavision_bacbo_browser_url_v1';
const SPLIT_PRESETS = [0.56, 0.45, 0.66] as const;

// Sequência exemplo realista baseada na mesa Kwanzabet Bac Bo Ao Vivo (32 jogadas)
const SAMPLE_BACBO_ITEMS: { outcome: BacBoOutcome; total: number | null }[] = [
  { outcome: 'P', total: 8 },
  { outcome: 'P', total: 9 },
  { outcome: 'B', total: 10 },
  { outcome: 'P', total: 7 },
  { outcome: 'B', total: 8 },
  { outcome: 'P', total: 9 },
  { outcome: 'T', total: 7 },
  { outcome: 'B', total: 10 },
  { outcome: 'B', total: 11 },
  { outcome: 'B', total: 9 },
  { outcome: 'P', total: 8 },
  { outcome: 'P', total: 10 },
  { outcome: 'B', total: 9 },
  { outcome: 'P', total: 7 },
  { outcome: 'P', total: 11 },
  { outcome: 'T', total: 6 },
  { outcome: 'P', total: 9 },
  { outcome: 'P', total: 10 },
  { outcome: 'B', total: 8 },
  { outcome: 'P', total: 10 },
  { outcome: 'B', total: 9 },
  { outcome: 'B', total: 11 },
  { outcome: 'B', total: 10 },
  { outcome: 'B', total: 8 },
  { outcome: 'T', total: 8 },
  { outcome: 'B', total: 9 },
  { outcome: 'P', total: 10 },
  { outcome: 'P', total: 8 },
  { outcome: 'P', total: 11 },
  { outcome: 'P', total: 9 },
  { outcome: 'P', total: 10 },
  { outcome: 'P', total: 7 },
];

function betBadgeClass(bet: BacBoBetOption): string {
  if (bet === 'P') return 'border-blue-400/60 bg-blue-600 text-white';
  if (bet === 'B') return 'border-red-400/60 bg-[#B91C1C] text-white';
  if (bet === 'T') return 'border-amber-400/60 bg-amber-600 text-white';
  if (bet === 'PT') {
    return 'border-amber-400/60 bg-gradient-to-r from-blue-600 to-amber-600 text-white';
  }
  if (bet === 'BT') {
    return 'border-amber-400/60 bg-gradient-to-r from-[#B91C1C] to-amber-600 text-white';
  }
  return 'border-slate-700 bg-slate-800 text-slate-300';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<BacBoMainTab>('live');
  const isAndroidApk = isNativeAndroidApp();
  const [nativeBrowserOpen, setNativeBrowserOpen] = useState(false);
  const [splitPresetIdx, setSplitPresetIdx] = useState(0);
  const [showPreloadPanel, setShowPreloadPanel] = useState(false);

  const [browserUrlInput, setBrowserUrlInput] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_BROWSER_URL) || 'https://www.kwanzabet.ao';
    } catch {
      return 'https://www.kwanzabet.ao';
    }
  });
  const [browserNotice, setBrowserNotice] = useState<string | null>(null);
  const [bacboScanMode, setBacboScanMode] = useState<'auto' | 'blocks' | 'bead_plate'>('auto');

  const [rounds, setRounds] = useState<BacBoRoundRecord[]>(() => loadRoundsSync());
  const [persistentMemory, setPersistentMemory] = useState<BacBoPersistentMemory>(() =>
    loadPersistentMemorySync()
  );
  const [bankrollConfig, setBankrollConfig] = useState<BacBoBankrollConfig>(() =>
    loadBankrollConfigSync()
  );
  const [splitWinningNum, setSplitWinningNum] = useState<number | null>(null);
  const [splitCountBet, setSplitCountBet] = useState<boolean>(true);
  const [baseCount, setBaseCount] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEY_BASE_COUNT) || '0');
      return Number.isFinite(saved) && saved >= 0 ? saved : 0;
    } catch {
      return 0;
    }
  });

  const [lastLiveResultAt, setLastLiveResultAt] = useState<number | null>(null);
  const [cycleNowMs, setCycleNowMs] = useState<number>(() => Date.now());
  const [scanDebug, setScanDebug] = useState({
    lastReadTime: '--:--:--',
    lastOutcomeLabel: 'Aguardando leitura',
    lastReadMs: null as number | null,
    consecutiveFailures: 0,
  });

  // Upload/Lote rápido dentro do modo Split-Screen (Android)
  const [splitUploadOpen, setSplitUploadOpen] = useState(false);
  const [splitBatchText, setSplitBatchText] = useState('');
  const [splitUploadStatus, setSplitUploadStatus] = useState<string | null>(null);
  const splitFileInputRef = useRef<HTMLInputElement | null>(null);

  // Integração com Extensão Microsoft Edge (Kwanzabet)
  const [showEdgePanel, setShowEdgePanel] = useState(false);
  const [edgeBridgeToken, setEdgeBridgeToken] = useState<string | null>(null);
  const [edgeExtensionInstalled, setEdgeExtensionInstalled] = useState(false);
  const [edgeExtensionActive, setEdgeExtensionActive] = useState(false);
  const [edgeAutoIntake, setEdgeAutoIntake] = useState(true);
  const [edgeLastEventSummary, setEdgeLastEventSummary] = useState<string | null>(null);
  const [edgePairMessage, setEdgePairMessage] = useState<string | null>(null);

  // Refs sempre atualizados para listeners nativos do Android e Extensão Edge
  const roundsRef = useRef(rounds);
  roundsRef.current = rounds;
  const persistentMemoryRef = useRef(persistentMemory);
  persistentMemoryRef.current = persistentMemory;
  const bankrollRef = useRef(bankrollConfig);
  bankrollRef.current = bankrollConfig;
  const edgeAutoIntakeRef = useRef(edgeAutoIntake);
  edgeAutoIntakeRef.current = edgeAutoIntake;

  // Hidrata do IndexedDB caso tenha mais rodadas guardadas offline
  useEffect(() => {
    let active = true;
    void loadRoundsFromIndexedDb().then((idbRounds) => {
      if (!active || !idbRounds || idbRounds.length === 0) return;
      setRounds((curr) => (idbRounds.length > curr.length ? idbRounds : curr));
    });
    return () => {
      active = false;
    };
  }, []);

  // Persiste rodadas e baseCount localmente
  useEffect(() => {
    saveRounds(rounds);
  }, [rounds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_BASE_COUNT, String(baseCount));
    } catch {
      // ignore storage errors
    }
  }, [baseCount]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_BROWSER_URL, browserUrlInput);
    } catch {
      // ignore storage errors
    }
  }, [browserUrlInput]);

  useEffect(() => {
    saveBankrollConfig(bankrollConfig);
  }, [bankrollConfig]);

  // Relógio de 1s para contagem do ciclo da mesa quando há resultado ao vivo
  useEffect(() => {
    if (!lastLiveResultAt) return;
    const id = window.setInterval(() => {
      setCycleNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [lastLiveResultAt]);

  const analysis = useMemo(
    () =>
      analyzeBacBoEngine(rounds, null, {
        corteMinimoPct: bankrollConfig.corteMinimoPct,
        maxGale: bankrollConfig.maxGale,
        tieProtectionPct: bankrollConfig.tieProtectionPct,
        stakeUnit: (bankrollConfig.bancaInicial * bankrollConfig.stakePct) / 100,
        persistentMemory,
      }),
    [
      rounds,
      bankrollConfig.corteMinimoPct,
      bankrollConfig.maxGale,
      bankrollConfig.tieProtectionPct,
      bankrollConfig.bancaInicial,
      bankrollConfig.stakePct,
      persistentMemory,
    ]
  );
  const analysisRef = useRef(analysis);
  analysisRef.current = analysis;

  // Garante que o APK nativo opere 100% focado em Bac Bo Ao Vivo
  useEffect(() => {
    if (!isAndroidApk) return;
    void BrowserScanner.setGameMode({ mode: 'bacbo' });

    let mounted = true;
    const setupListeners = async () => {
      const bacboSub = await BrowserScanner.addListener('bacboDetected', (event) => {
        if (!mounted || !Array.isArray(event.itemsNewestFirst)) return;
        const result = processNativeBacBoDetection(
          event.itemsNewestFirst,
          Boolean(event.isFullPlate),
          roundsRef.current,
          analysisRef.current.currentSnapshot
        );
        const now = Date.now();
        setScanDebug((prev) => ({
          lastReadTime: new Date(now).toLocaleTimeString('pt-PT'),
          lastOutcomeLabel: result.lastDetectedSummary,
          lastReadMs: now,
          consecutiveFailures:
            result.newRecords.length > 0 ? 0 : prev.consecutiveFailures,
        }));
        if (result.newRecords.length > 0) {
          const prevList = roundsRef.current;
          const nowCfg = bankrollRef.current;
          let runningCfg = nowCfg;
          const updatedRecords = result.newRecords.map((rec) => {
            if (rec.betPlaced) {
              const predBet =
                rec.predictionBefore?.recommendedBet ??
                analysisRef.current.strategies.recommendedBet;
              const betOpt =
                predBet !== 'NONE'
                  ? predBet
                  : rec.predictionBefore?.recurrentBet ??
                    analysisRef.current.strategies.recurrent.bet;
              const { nextConfig, snapshotBefore } = advanceBankrollAfterRound(
                runningCfg,
                betOpt,
                rec.outcome,
                rec.winningTotal,
                true
              );
              runningCfg = nextConfig;
              return { ...rec, bankrollSnapshotBefore: snapshotBefore };
            }
            return rec;
          });

          setRounds((prev) => [...prev, ...updatedRecords]);
          setLastLiveResultAt(now);
          setCycleNowMs(now);

          let mem = persistentMemoryRef.current;
          let prevR = prevList.length > 0 ? prevList[prevList.length - 1] : null;
          const activeSigs = analysisRef.current.strategies.strategies.map(
            (s) => s.currentSignal
          );
          for (const rec of updatedRecords) {
            mem = updatePersistentMemoryWithRound(mem, rec, prevR, activeSigs);
            prevR = rec;
          }
          setPersistentMemory(mem);

          if (runningCfg !== nowCfg) {
            setBankrollConfig(runningCfg);
          }
        }
      });

      const visSub = await BrowserScanner.addListener('browserVisibilityChanged', (event) => {
        if (mounted) {
          setNativeBrowserOpen(Boolean(event.visible));
        }
      });

      const telSub = await BrowserScanner.addListener('scanTelemetry', (event) => {
        if (!mounted) return;
        setScanDebug((prev) => ({
          ...prev,
          lastReadMs: typeof event.elapsedMs === 'number' ? event.elapsedMs : prev.lastReadMs,
          consecutiveFailures:
            typeof event.consecutiveFailures === 'number'
              ? event.consecutiveFailures
              : prev.consecutiveFailures,
        }));
      });

      return () => {
        void bacboSub.remove();
        void visSub.remove();
        void telSub.remove();
      };
    };

    const cleanupPromise = setupListeners();
    return () => {
      mounted = false;
      void cleanupPromise.then((fn) => fn && fn());
    };
  }, [isAndroidApk]);

  const sessionCount = Math.max(0, rounds.length - Math.min(baseCount, rounds.length));

  const handleAddRound = (input: {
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
  }): { valid: boolean; reason?: string } => {
    const currentRounds = roundsRef.current;
    const currentAnalysis = analysisRef.current;
    const currentBankroll = bankrollRef.current;

    const res = validateAndBuildBacBoRound(
      input,
      currentRounds,
      input.source === 'import' ? null : currentAnalysis.currentSnapshot
    );
    if (!res.valid || !res.record) {
      return { valid: false, reason: res.reason ?? 'Resultado inválido.' };
    }
    const prevRound = currentRounds.length > 0 ? currentRounds[currentRounds.length - 1] : null;
    let finalRecord = res.record;

    if (input.source !== 'import') {
      const now = Date.now();
      setLastLiveResultAt(now);
      setCycleNowMs(now);

      const activeBetForRound =
        currentAnalysis.strategies.recommendedBet !== 'NONE'
          ? currentAnalysis.strategies.recommendedBet
          : currentAnalysis.strategies.recurrent.bet;

      const { nextConfig, snapshotBefore } = advanceBankrollAfterRound(
        currentBankroll,
        activeBetForRound,
        res.record.outcome,
        res.record.winningTotal,
        Boolean(res.record.betPlaced)
      );
      if (res.record.betPlaced) {
        finalRecord = {
          ...res.record,
          bankrollSnapshotBefore: snapshotBefore,
        };
        bankrollRef.current = nextConfig;
        setBankrollConfig(nextConfig);
      }
    }

    const nextRounds = [...currentRounds, finalRecord];
    roundsRef.current = nextRounds;
    setRounds(nextRounds);

    const activeSignals = currentAnalysis.strategies.strategies.map((s) => s.currentSignal);
    setPersistentMemory((prevMem) => {
      const updated = updatePersistentMemoryWithRound(
        prevMem,
        finalRecord,
        prevRound,
        input.source === 'import' ? undefined : activeSignals
      );
      persistentMemoryRef.current = updated;
      return updated;
    });
    return { valid: true };
  };

  const handleCorrectLastRound = (correction: {
    outcome?: BacBoOutcome | null;
    playerTotal?: number | null;
    bankerTotal?: number | null;
    winningTotal?: number | null;
    note?: string | null;
  }): { valid: boolean; reason?: string } => {
    const currentRounds = roundsRef.current;
    if (currentRounds.length === 0) {
      return { valid: false, reason: 'Nenhuma jogada para corrigir.' };
    }
    const last = currentRounds[currentRounds.length - 1];
    const corrRes = correctBacBoRound(last, correction);
    if (!corrRes.valid || !corrRes.record) {
      return { valid: false, reason: corrRes.reason ?? 'Correção inválida.' };
    }
    let updatedRecord = corrRes.record;

    // Recalcula banca e passo Gale a partir do snapshot original se houve aposta nessa jogada
    if (last.bankrollSnapshotBefore && updatedRecord.betPlaced) {
      const snap = last.bankrollSnapshotBefore;
      const baseCfg: BacBoBankrollConfig = {
        ...bankrollRef.current,
        bancaAtual: snap.bancaAtual,
        operandoGordura: snap.operandoGordura,
        galeStep: snap.galeStep,
      };
      const predBet =
        updatedRecord.predictionBefore?.recommendedBet ??
        analysisRef.current.strategies.recommendedBet;
      const betOpt =
        predBet !== 'NONE'
          ? predBet
          : updatedRecord.predictionBefore?.recurrentBet ??
            analysisRef.current.strategies.recurrent.bet;
      const { nextConfig, snapshotBefore } = advanceBankrollAfterRound(
        baseCfg,
        betOpt,
        updatedRecord.outcome,
        updatedRecord.winningTotal,
        true
      );
      updatedRecord = { ...updatedRecord, bankrollSnapshotBefore: snapshotBefore };
      bankrollRef.current = nextConfig;
      setBankrollConfig(nextConfig);
    }

    const nextRounds = [...currentRounds.slice(0, -1), updatedRecord];
    roundsRef.current = nextRounds;
    setRounds(nextRounds);
    return { valid: true };
  };

  const handleUndoLast = () => {
    const lastRound = rounds.length > 0 ? rounds[rounds.length - 1] : null;
    if (!lastRound) return;
    if (lastRound.bankrollSnapshotBefore) {
      const snap = lastRound.bankrollSnapshotBefore;
      setBankrollConfig((prevCfg) => ({
        ...prevCfg,
        bancaAtual: snap.bancaAtual,
        operandoGordura: snap.operandoGordura,
        galeStep: snap.galeStep,
      }));
    }
    setRounds((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.slice(0, -1);
      setBaseCount((b) => Math.min(b, next.length));
      return next;
    });
  };

  const handleImportRounds = (
    restored: BacBoRoundRecord[],
    options?: { replace?: boolean }
  ) => {
    const isReplace = options?.replace !== false;
    if (isReplace) {
      setBaseCount(restored.length);
      setPersistentMemory((prevMem) => learnBatchIntoPersistentMemory(prevMem, restored));
    } else {
      const addedList = restored.slice(rounds.length);
      const added = Math.max(0, restored.length - rounds.length);
      setBaseCount((prev) => Math.min(restored.length, prev + added));
      if (addedList.length > 0) {
        setPersistentMemory((prevMem) => learnBatchIntoPersistentMemory(prevMem, addedList));
      }
    }
    setRounds(restored);
  };

  const handleResetSessionOnly = () => {
    clearAllRounds();
    setRounds([]);
    setBaseCount(0);
    setLastLiveResultAt(null);
    setBankrollConfig((prevCfg) => ({
      ...prevCfg,
      bancaInicial: prevCfg.bancaAtual,
      operandoGordura: false,
      galeStep: 0,
    }));
    setPersistentMemory((prevMem) => incrementPersistentSessionCount(prevMem));
  };

  const handleResetAll = () => {
    clearAllRounds();
    setRounds([]);
    setBaseCount(0);
    setLastLiveResultAt(null);
    setBankrollConfig((prevCfg) => ({
      ...prevCfg,
      galeStep: 0,
    }));
  };

  const handleClearPersistentMemory = () => {
    setPersistentMemory(clearPersistentMemory());
  };

  const handleLoadSample = () => {
    const built = buildPreSessionBacBoRounds(SAMPLE_BACBO_ITEMS, [], 'replace');
    setRounds(built);
    setBaseCount(built.length);
    setPersistentMemory((prevMem) => learnBatchIntoPersistentMemory(prevMem, built));
    setShowPreloadPanel(false);
  };

  // ============================================================================
  // PONTE EM TEMPO REAL COM A EXTENSÃO MICROSOFT EDGE (KWANZABET)
  // ============================================================================
  const edgeHandlersRef = useRef({
    addRound: handleAddRound,
    importRounds: handleImportRounds,
    correctLast: handleCorrectLastRound,
  });
  edgeHandlersRef.current = {
    addRound: handleAddRound,
    importRounds: handleImportRounds,
    correctLast: handleCorrectLastRound,
  };

  useEffect(() => {
    const onPresent = () => setEdgeExtensionInstalled(true);
    const onPaired = (ev: Event) => {
      const detail = (ev as CustomEvent<{ ok?: boolean }>).detail;
      if (detail?.ok) {
        setEdgeExtensionInstalled(true);
        setEdgePairMessage('Extensão Microsoft Edge pareada com sucesso nesta aba.');
      }
    };
    window.addEventListener('roletavision:extension-present', onPresent);
    window.addEventListener('roletavision:extension-paired', onPaired);
    window.dispatchEvent(new CustomEvent('roletavision:ping-extension'));
    return () => {
      window.removeEventListener('roletavision:extension-present', onPresent);
      window.removeEventListener('roletavision:extension-paired', onPaired);
    };
  }, []);

  useEffect(() => {
    if (isAndroidApk) return;
    let active = true;
    fetch('/api/edge-bridge/token')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { bridgeToken?: string } | null) => {
        if (active && data?.bridgeToken) {
          setEdgeBridgeToken(data.bridgeToken);
        }
      })
      .catch(() => {
        // Servidor local indisponível ou modo estático offline
      });
    return () => {
      active = false;
    };
  }, [isAndroidApk]);

  // Publica o estado autoritativo da aplicação (previsão + tempo + acertos/erros + últimas 4)
  useEffect(() => {
    if (isAndroidApk || !edgeBridgeToken) return;
    const { strategies, statistics } = analysis;
    const lastRound = rounds.length > 0 ? rounds[rounds.length - 1] : null;
    const last4 = statistics.last5Evaluations.slice(-4).map((ev) => ({
      roundNumber: ev.roundNumber,
      predictedLabel: ev.predictedLabel,
      actualLabel: ev.actualLabel,
      hit: ev.hit,
      tieCovered: ev.tieCovered,
    }));

    const snapshot: EdgeAppSyncSnapshot = {
      updatedAt: new Date().toISOString(),
      appActive: true,
      roundsCount: rounds.length,
      lastRound: lastRound
        ? {
            roundNumber: lastRound.roundNumber,
            outcome: lastRound.outcome,
            playerTotal: lastRound.playerTotal,
            bankerTotal: lastRound.bankerTotal,
            winningTotal: lastRound.winningTotal,
            readingStatus: lastRound.readingStatus,
            timestamp: lastRound.timestamp,
          }
        : null,
      lastReadingStatus:
        lastRound?.readingStatus === 'corrected'
          ? 'Corrigida'
          : lastRound?.readingStatus === 'dubious'
          ? 'Duvidosa'
          : 'Confirmada',
      prediction: {
        entryDecision: strategies.entryDecision,
        recommendedBet: strategies.recommendedBet,
        recommendedLabel: strategies.recommendedLabel,
        statusLabel: strategies.statusLabel,
        realisticProbPct: strategies.realisticProbPct,
        uncertaintyPct: strategies.uncertaintyPct,
        confidencePct: strategies.confidencePct,
        blockedReason: strategies.blockedReason,
        stakeSplitLabel: strategies.stakeSplitLabel,
        analysisDurationMs: analysis.analysisDurationMs,
        recurrentBet: strategies.recurrent.bet,
        recurrentLabel: strategies.recurrent.label,
        recurrentProbPct: strategies.recurrent.probPct,
      },
      stats: {
        totalEvaluated: statistics.livePredictions.suggestions,
        placedCount: statistics.placedBets.suggestions,
        hits: statistics.livePredictions.hits,
        misses: statistics.livePredictions.misses,
        hitRatePct: statistics.livePredictions.hitRatePct,
        masterHitRatePct: statistics.masterMetrics.winRatePct,
        recurrentHitRatePct: statistics.recurrentMetrics.winRatePct,
        last4Evaluations: last4,
      },
    };

    void fetch('/api/edge-bridge/app-state', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bridge-Token': edgeBridgeToken,
      },
      body: JSON.stringify(snapshot),
    }).catch(() => {});
  }, [isAndroidApk, edgeBridgeToken, rounds, analysis]);

  // Recebe eventos validados da Extensão Edge via SSE + poll de segurança
  useEffect(() => {
    if (isAndroidApk || !edgeBridgeToken) return;
    let active = true;
    const processedIds = new Set<string>();

    const consumeEvents = async (events: EdgeBridgeIngestEvent[]) => {
      const ackIds: string[] = [];
      for (const ev of events) {
        if (!ev || !ev.clientEventId || processedIds.has(ev.clientEventId)) continue;
        processedIds.add(ev.clientEventId);
        ackIds.push(ev.clientEventId);

        if (ev.type === 'history_batch' && Array.isArray(ev.items) && ev.items.length > 0) {
          const built = buildPreSessionBacBoRounds(ev.items, roundsRef.current, 'replace');
          edgeHandlersRef.current.importRounds(built, { replace: true });
          setEdgeLastEventSummary(
            `Histórico L1 sincronizado (${built.length} jogadas${
              ev.sequenceHints?.summary ? ` · ${ev.sequenceHints.summary}` : ''
            })`
          );
        } else if (ev.type === 'correct_last') {
          const res = edgeHandlersRef.current.correctLast({
            outcome: ev.outcome,
            playerTotal: ev.playerTotal,
            bankerTotal: ev.bankerTotal,
            winningTotal: ev.winningTotal,
            note: ev.correctionNote,
          });
          setEdgeLastEventSummary(
            res.valid
              ? `Última jogada corrigida via Edge (${ev.playerTotal ?? '—'}×${ev.bankerTotal ?? '—'})`
              : res.reason ?? 'Falha ao corrigir jogada'
          );
        } else if (ev.type === 'live_round' || ev.type === 'manual_round') {
          if (ev.type === 'live_round' && !edgeAutoIntakeRef.current) {
            setEdgeLastEventSummary('Leitura automática recebida mas pausada (Modo Manual ativo na app)');
            continue;
          }
          const res = edgeHandlersRef.current.addRound({
            outcome: ev.outcome,
            playerTotal: ev.playerTotal,
            bankerTotal: ev.bankerTotal,
            winningTotal: ev.winningTotal,
            source: ev.type === 'manual_round' ? 'manual' : 'ocr',
            betPlaced: ev.betPlaced ?? true,
            externalSource: 'edge-extension',
            readingStatus: ev.dubious ? 'dubious' : 'confirmed',
          });
          if (res.valid) {
            setEdgeLastEventSummary(
              `Rodada recebida: Jogador ${ev.playerTotal ?? '—'} × Banca ${ev.bankerTotal ?? '—'} (${formatOutcomeShort(
                ev.outcome ?? 'P'
              )})`
            );
          }
        }
      }

      if (ackIds.length > 0) {
        void fetch('/api/edge-bridge/ack', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Bridge-Token': edgeBridgeToken,
          },
          body: JSON.stringify({ ids: ackIds }),
        }).catch(() => {});
      }
    };

    const pullPendingAndState = async () => {
      if (!active) return;
      try {
        const [pendResp, stateResp] = await Promise.all([
          fetch('/api/edge-bridge/pending', {
            headers: { 'X-Bridge-Token': edgeBridgeToken },
          }),
          fetch('/api/edge-bridge/state', {
            headers: { 'X-Bridge-Token': edgeBridgeToken },
          }),
        ]);
        if (pendResp.ok) {
          const pData = (await pendResp.json()) as { events?: EdgeBridgeIngestEvent[] };
          if (Array.isArray(pData.events) && pData.events.length > 0) {
            await consumeEvents(pData.events);
          }
        }
        if (stateResp.ok) {
          const sData = (await stateResp.json()) as { extensionActive?: boolean };
          if (active) setEdgeExtensionActive(Boolean(sData.extensionActive));
        }
      } catch {
        // ignore network hiccup
      }
    };

    void pullPendingAndState();

    const es = new EventSource(
      `/api/edge-bridge/stream?token=${encodeURIComponent(edgeBridgeToken)}`
    );
    es.onmessage = (msg) => {
      if (!active) return;
      try {
        const parsed = JSON.parse(msg.data) as {
          type?: string;
          event?: EdgeBridgeIngestEvent;
        };
        if (parsed.type === 'ingest' && parsed.event) {
          void consumeEvents([parsed.event]);
        }
      } catch {
        // ignore malformed sse packet
      }
    };

    const pollId = window.setInterval(() => {
      void pullPendingAndState();
    }, 2500);

    return () => {
      active = false;
      es.close();
      window.clearInterval(pollId);
    };
  }, [isAndroidApk, edgeBridgeToken]);

  const handlePairEdgeExtension = () => {
    if (!edgeBridgeToken) {
      setEdgePairMessage('Token da ponte ainda não está disponível.');
      return;
    }
    window.dispatchEvent(
      new CustomEvent('roletavision:pair-extension', {
        detail: {
          appUrl: window.location.origin,
          bridgeToken: edgeBridgeToken,
        },
      })
    );
    setEdgePairMessage('Sinal de pareamento enviado para a extensão Edge.');
  };

  const handleChangeBacBoScanMode = async (mode: 'auto' | 'blocks' | 'bead_plate') => {
    setBacboScanMode(mode);
    if (isAndroidApk) {
      await BrowserScanner.setBacBoScanMode({ mode });
    }
  };

  const handleOpenIntegratedBrowser = async () => {
    setBrowserNotice(null);
    if (!isAndroidApk) {
      setBrowserNotice(
        'O navegador integrado em ecrã dividido abre no APK Android (RoletaVision.apk). Na versão Web, carregue o print da grelha de resultados anteriores ou marque os resultados ao vivo nos botões Azul / Amarelo / Vermelho.'
      );
      setShowPreloadPanel(true);
      setActiveTab('live');
      return;
    }
    if (nativeBrowserOpen) {
      await BrowserScanner.closeBrowser();
    } else {
      await BrowserScanner.setGameMode({ mode: 'bacbo' });
      await BrowserScanner.openBrowser({ url: browserUrlInput });
    }
  };

  const handleCycleSplitRatio = async () => {
    if (!isAndroidApk) return;
    const nextIdx = (splitPresetIdx + 1) % SPLIT_PRESETS.length;
    setSplitPresetIdx(nextIdx);
    await BrowserScanner.setSplitRatio({ browserWeight: SPLIT_PRESETS[nextIdx] });
  };

  const handleToggleAndroidCalibration = async () => {
    if (!isAndroidApk) return;
    await BrowserScanner.toggleCalibration();
  };

  const handleSplitScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSplitUploadStatus('A ler grelha do print...');
    try {
      const scan = await scanBacBoScreenshotImage(file, { fullImage: true });
      if (scan.cells.length === 0) {
        setSplitUploadStatus('Nenhuma bola lida. Tente colar ex: P B T P P.');
        return;
      }
      const mapped = scan.cells.map((c) => ({ outcome: c.outcome, total: c.total }));
      const built = buildPreSessionBacBoRounds(mapped, rounds, 'replace');
      handleImportRounds(built, { replace: true });
      setSplitUploadStatus(`${mapped.length} resultados carregados na mesa.`);
      setSplitUploadOpen(false);
    } catch {
      setSplitUploadStatus('Erro ao ler imagem.');
    }
  };

  const handleSplitBatchApply = () => {
    const parsed = parseBacBoBatchSequence(splitBatchText);
    if (parsed.items.length === 0) {
      setSplitUploadStatus('Use letras P (Azul), B (Vermelho) e T (Amarelo).');
      return;
    }
    const built = buildPreSessionBacBoRounds(parsed.items, rounds, 'replace');
    handleImportRounds(built, { replace: true });
    setSplitBatchText('');
    setSplitUploadOpen(false);
    setSplitUploadStatus(`${parsed.items.length} jogadas carregadas.`);
  };

  // ============================================================================
  // MODO INTEGRADO SPLIT-SCREEN (Navegador Kwanzabet em cima no APK Android)
  // ============================================================================
  if (nativeBrowserOpen) {
    const splitLabel =
      splitPresetIdx === 0 ? 'Tela 56%' : splitPresetIdx === 1 ? 'Tela 45%' : 'Tela 66%';
    const { strategies, streaks, statistics } = analysis;
    const lastRound = rounds.length > 0 ? rounds[rounds.length - 1] : null;

    const last5Slots = (() => {
      const evals = statistics.last5Evaluations;
      const padded: (typeof evals[number] | null)[] = [];
      for (let i = 0; i < Math.max(0, 5 - evals.length); i++) padded.push(null);
      for (const ev of evals) padded.push(ev);
      return padded;
    })();

    return (
      <div className="h-screen overflow-y-auto bg-[#0B0F17] text-slate-100 p-2 space-y-1.5">
        <input
          ref={splitFileInputRef}
          type="file"
          accept="image/*"
          onChange={handleSplitScreenshotUpload}
          className="hidden"
        />

        {/* Cabeçalho compacto Split-Screen Bac Bo */}
        <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-800 pb-1.5">
          <div className="flex items-center gap-1.5 min-w-0 font-mono tabular-nums">
            {lastRound && (
              <span
                className={`inline-flex h-5 min-w-[24px] px-1 items-center justify-center rounded border text-[10px] font-bold text-white ${
                  lastRound.outcome === 'P'
                    ? 'bg-blue-600 border-blue-400'
                    : lastRound.outcome === 'B'
                    ? 'bg-[#B91C1C] border-red-400'
                    : 'bg-amber-600 border-amber-400'
                }`}
              >
                {lastRound.outcome}
              </span>
            )}
            <div className="text-[10px] leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="text-emerald-400 font-semibold">
                  Apostas: {statistics.placedBets.hits}/{statistics.placedBets.suggestions} (
                  {statistics.placedBets.hitRatePct.toFixed(0)}%)
                </span>
                <span className="text-red-400 font-semibold">
                  Erros: {statistics.placedBets.misses}
                </span>
              </div>
              <div className="text-[9px] text-slate-400">
                Hist: {statistics.importedCount} · Ao Vivo: {statistics.liveCount} · {streaks.surf.status}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSplitUploadOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-slate-950"
            >
              <Upload className="h-2.5 w-2.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={handleUndoLast}
              disabled={rounds.length === 0}
              className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-200 disabled:opacity-40"
            >
              <Undo2 className="h-2.5 w-2.5" />
              <span>Desfazer</span>
            </button>
            <button
              type="button"
              onClick={handleResetSessionOnly}
              className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-200"
            >
              Zerar 0%
            </button>
            <button
              type="button"
              onClick={handleCycleSplitRatio}
              className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-200"
            >
              <ArrowUpDown className="h-2.5 w-2.5" />
              <span>{splitLabel}</span>
            </button>
            <button
              type="button"
              onClick={handleToggleAndroidCalibration}
              className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-200"
            >
              <Crosshair className="h-2.5 w-2.5" />
              <span>Mira</span>
            </button>
            <button
              type="button"
              onClick={handleOpenIntegratedBrowser}
              className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-semibold text-slate-950"
            >
              Painel
            </button>
          </div>
        </div>

        {/* Painel rápido de Print / Sequência no Split-Screen */}
        {splitUploadOpen && (
          <div className="rounded-md border border-emerald-500/40 bg-[#131924] p-2 space-y-1.5 text-[10px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-emerald-300">
                Carregar Resultados Anteriores
              </span>
              <button
                type="button"
                onClick={() => splitFileInputRef.current?.click()}
                className="rounded bg-emerald-500 px-2 py-0.5 font-bold text-slate-950"
              >
                Escolher Print
              </button>
            </div>
            <div className="flex gap-1">
              <input
                type="text"
                value={splitBatchText}
                onChange={(e) => setSplitBatchText(e.target.value)}
                placeholder="Ou digite: P B P P T B..."
                className="flex-1 rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-[10px] text-slate-100"
              />
              <button
                type="button"
                onClick={handleSplitBatchApply}
                className="rounded border border-slate-700 bg-slate-800 px-2 py-1 font-semibold text-slate-100"
              >
                Aplicar
              </button>
            </div>
            {splitUploadStatus && (
              <div className="text-[10px] text-amber-300">{splitUploadStatus}</div>
            )}
          </div>
        )}

        {/* Cartão Principal Compacto: Aposta Recorrente + Aposta Master */}
        <div className="grid grid-cols-1 gap-1.5">
          {/* Aposta Recorrente */}
          <div
            className={`rounded-md border p-2 space-y-1 ${
              strategies.recurrent.bet !== 'NONE'
                ? 'border-sky-500/60 bg-sky-950/25'
                : 'border-slate-700 bg-[#131924]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="rounded border border-sky-400/60 bg-sky-500 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-slate-950 shrink-0">
                  RECORRENTE
                </span>
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-bold tracking-wide truncate ${betBadgeClass(
                    strategies.recurrent.bet
                  )}`}
                >
                  {formatBetOptionLabel(strategies.recurrent.bet)}
                </span>
                <span className="font-mono text-[10px] font-bold text-slate-200 tabular-nums shrink-0">
                  {strategies.recurrent.bet !== 'NONE'
                    ? `${strategies.recurrent.probPct.toFixed(1)}%`
                    : 'Aguardar'}
                </span>
              </div>
              <span className="text-[10px] font-mono font-bold text-sky-300 tabular-nums shrink-0">
                Acerto: {statistics.recurrentMetrics.winRatePct.toFixed(1)}%
              </span>
            </div>
            <div className="text-[10px] text-slate-300 truncate">
              {strategies.recurrent.sourceLabel} · {strategies.recurrent.reason}
            </div>
          </div>

          {/* Aposta Master */}
          <div
            className={`rounded-md border p-2 space-y-1 ${
              strategies.entryDecision === 'PODES_APOSTAR'
                ? 'border-emerald-500/60 bg-emerald-950/25'
                : 'border-amber-500/40 bg-[#131924]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide shrink-0 ${
                    strategies.entryDecision === 'PODES_APOSTAR'
                      ? 'border-emerald-400/60 bg-emerald-500 text-slate-950'
                      : 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                  }`}
                >
                  {strategies.entryDecision === 'PODES_APOSTAR'
                    ? 'MASTER: PODES APOSTAR'
                    : 'MASTER: AGUARDAR'}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-bold tracking-wide truncate ${betBadgeClass(
                    strategies.recommendedBet
                  )}`}
                >
                  {formatBetOptionLabel(strategies.recommendedBet)}
                </span>
                <span className="font-mono text-[10px] font-bold text-slate-200 tabular-nums shrink-0">
                  {strategies.entryDecision === 'PODES_APOSTAR'
                    ? `${strategies.realisticProbPct.toFixed(1)}%`
                    : `${strategies.entryGateChecks.filter((g) => g.passed).length}/${strategies.entryGateChecks.length} crit.`}
                </span>
              </div>
              <span className="text-[10px] font-mono font-bold text-emerald-300 tabular-nums shrink-0">
                Acerto: {statistics.masterMetrics.winRatePct.toFixed(1)}%
              </span>
            </div>
            <div className="text-[10px] text-slate-300 truncate">
              {strategies.entryDecision === 'PODES_APOSTAR'
                ? `${strategies.stakeSplitLabel} · ${analysis.derivedRoads.summary}`
                : strategies.blockedReason ?? analysis.derivedRoads.summary}
            </div>
          </div>
        </div>

        {/* Barra das Últimas 5 Previsões da Aposta Recorrente (CERTO / ERRADO) */}
        <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 px-0.5">
          <span>Últimas 5 Jogadas (Recorrente)</span>
          <span>{streaks.surf.recommendation}</span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {last5Slots.map((ev, idx) => {
            if (!ev) {
              return (
                <div
                  key={`s-empty-${idx}`}
                  className="rounded border border-dashed border-slate-800 bg-[#0B0F17] px-1 py-1 text-center text-[9px] text-slate-500"
                >
                  —
                </div>
              );
            }
            return (
              <div
                key={`s-eval-${ev.roundNumber}-${idx}`}
                className={`rounded border px-1 py-1 text-[9px] font-mono tabular-nums ${
                  ev.hit
                    ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-300'
                    : 'border-red-500/50 bg-red-950/30 text-red-300'
                }`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>#{ev.roundNumber}</span>
                  {ev.hit ? (
                    <CheckCircle2 className="h-2.5 w-2.5 text-emerald-400" />
                  ) : (
                    <XCircle className="h-2.5 w-2.5 text-red-400" />
                  )}
                </div>
                <div className="truncate text-[8px] text-slate-300">
                  {formatBetOptionShort(ev.predictedBet)}→{formatOutcomeShort(ev.actualOutcome)}
                </div>
                <div className="font-bold text-[8px]">{ev.hit ? 'CERTO' : 'ERRADO'}</div>
              </div>
            );
          })}
        </div>

        {/* Percentuais Rápidos por Cor + Duplas */}
        <div className="grid grid-cols-4 gap-1 font-mono text-[9px] tabular-nums">
          <div className="rounded border border-blue-500/30 bg-[#131924] px-1.5 py-1">
            <div className="text-blue-400 font-bold">AZUL</div>
            <div className="text-emerald-400">{statistics.byOption.P.hitRatePct.toFixed(0)}% OK</div>
            <div className="text-red-400">{statistics.byOption.P.errorRatePct.toFixed(0)}% Err</div>
          </div>
          <div className="rounded border border-red-500/30 bg-[#131924] px-1.5 py-1">
            <div className="text-red-400 font-bold">VERM.</div>
            <div className="text-emerald-400">{statistics.byOption.B.hitRatePct.toFixed(0)}% OK</div>
            <div className="text-red-400">{statistics.byOption.B.errorRatePct.toFixed(0)}% Err</div>
          </div>
          <div className="rounded border border-amber-500/30 bg-[#131924] px-1.5 py-1">
            <div className="text-amber-300 font-bold">AMAR.</div>
            <div className="text-emerald-400">{statistics.byOption.T.hitRatePct.toFixed(0)}% OK</div>
            <div className="text-red-400">{statistics.byOption.T.errorRatePct.toFixed(0)}% Err</div>
          </div>
          <div className="rounded border border-slate-700 bg-[#131924] px-1.5 py-1">
            <div className="text-slate-200 font-bold">DUPLAS</div>
            <div className="text-blue-300">
              A+E: {statistics.byBetOption.PT.hitRatePct.toFixed(0)}%
            </div>
            <div className="text-red-300">
              V+E: {statistics.byBetOption.BT.hitRatePct.toFixed(0)}%
            </div>
          </div>
        </div>

        {/* Botões 2-12 + 1-toque para marcar resultado da jogada ao vivo */}
        <div className="space-y-1">
          <div className="grid grid-cols-11 gap-0.5">
            {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => {
              const active = splitWinningNum === n;
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => setSplitWinningNum(active ? null : n)}
                  className={`rounded border py-1 font-mono text-[9px] font-bold tabular-nums ${
                    active
                      ? 'border-amber-400 bg-amber-400 text-slate-950'
                      : 'border-slate-700 bg-[#131924] text-slate-300'
                  }`}
                >
                  {n}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[10px] text-slate-300 px-0.5">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={splitCountBet && strategies.recommendedBet !== 'NONE'}
                disabled={strategies.recommendedBet === 'NONE'}
                onChange={(e) => setSplitCountBet(e.target.checked)}
                className="accent-emerald-500 h-3 w-3"
              />
              <span>
                {strategies.recommendedBet === 'NONE'
                  ? 'Sem entrada recomendada (só registo)'
                  : 'Contar como aposta efetiva'}
              </span>
            </label>
            <span className="font-mono text-slate-400">{analysis.analysisDurationMs.toFixed(1)}ms</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                handleAddRound({
                  outcome: 'P',
                  winningTotal: splitWinningNum,
                  source: 'manual',
                  betPlaced: splitCountBet && strategies.recommendedBet !== 'NONE',
                });
                setSplitWinningNum(null);
              }}
              className="rounded-md border border-blue-400/50 bg-blue-600/90 py-2 text-xs font-bold text-white active:scale-95"
            >
              + AZUL{splitWinningNum !== null ? ` (${splitWinningNum})` : ' (P)'}
            </button>
            <button
              type="button"
              onClick={() => {
                handleAddRound({
                  outcome: 'T',
                  winningTotal: splitWinningNum,
                  source: 'manual',
                  betPlaced: splitCountBet && strategies.recommendedBet !== 'NONE',
                });
                setSplitWinningNum(null);
              }}
              className="rounded-md border border-amber-400/50 bg-amber-600/90 py-2 text-xs font-bold text-white active:scale-95"
            >
              + AMAR.{splitWinningNum !== null ? ` (${splitWinningNum})` : ' (T)'}
            </button>
            <button
              type="button"
              onClick={() => {
                handleAddRound({
                  outcome: 'B',
                  winningTotal: splitWinningNum,
                  source: 'manual',
                  betPlaced: splitCountBet && strategies.recommendedBet !== 'NONE',
                });
                setSplitWinningNum(null);
              }}
              className="rounded-md border border-red-400/50 bg-[#B91C1C] py-2 text-xs font-bold text-white active:scale-95"
            >
              + VERM.{splitWinningNum !== null ? ` (${splitWinningNum})` : ' (B)'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // LAYOUT DESKTOP / WEB PRINCIPAL (100% FOCADO EM BAC BO AO VIVO)
  // ============================================================================
  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col">
      {/* Top Bar de 3 Zonas: Wordmark | Navegação Bac Bo | CTA */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0B0F17]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 h-16">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('live');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <img
              src="/app-icon.png"
              alt="RoletaVision"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-full border border-amber-500/40 object-cover shrink-0"
            />
            <span className="font-display text-lg font-bold tracking-tight text-slate-100">
              RoletaVision
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {[
              { id: 'live', label: 'Mesa ao Vivo' },
              { id: 'patterns', label: 'Padrões & Surf' },
              { id: 'learning', label: 'Estratégias & IA' },
              { id: 'android', label: 'App Android' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id as BacBoMainTab)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  activeTab === item.id
                    ? 'border-amber-400 text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleOpenIntegratedBrowser}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 sm:px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAndroidApk ? (
                <>
                  <Globe className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Abrir Navegador</span>
                  <span className="sm:hidden">Navegador</span>
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Carregar Print</span>
                  <span className="sm:hidden">Print</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex md:hidden border-t border-slate-800/80 px-2 overflow-x-auto">
          {[
            { id: 'live', label: 'Mesa' },
            { id: 'patterns', label: 'Surf & Padrões' },
            { id: 'learning', label: 'IA' },
            { id: 'android', label: 'APK' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id as BacBoMainTab)}
              className={`flex-1 py-2.5 px-3 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === item.id
                  ? 'border-amber-400 text-slate-100'
                  : 'border-transparent text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 space-y-5">
        {browserNotice && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span>{browserNotice}</span>
            <button
              type="button"
              onClick={() => setBrowserNotice(null)}
              className="text-amber-300 underline shrink-0 self-start sm:self-center cursor-pointer"
            >
              Fechar
            </button>
          </div>
        )}

        {activeTab === 'android' ? (
          <div className="space-y-5">
            <section className="rounded-xl border border-slate-800 bg-[#131924] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Navegador Integrado (Kwanzabet Bac Bo Ao Vivo)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  No APK Android, o navegador abre em ecrã dividido acima deste painel para leitura ou marcação rápida.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={browserUrlInput}
                  onChange={(e) => setBrowserUrlInput(e.target.value)}
                  aria-label="Endereço da mesa Kwanzabet"
                  className="w-full sm:w-64 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 font-mono text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleOpenIntegratedBrowser}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>Abrir</span>
                </button>
              </div>
            </section>
            <AndroidBuilderTab roiTopPct={64} roiHeightPct={28} />
          </div>
        ) : (
          <BacBoDashboard
            activeTab={activeTab}
            rounds={rounds}
            sessionCount={sessionCount}
            baseCount={baseCount}
            analysis={analysis}
            roiTopPct={64}
            roiHeightPct={28}
            lastLiveResultAt={lastLiveResultAt}
            cycleNowMs={cycleNowMs}
            scanDebug={scanDebug}
            showPreloadPanel={showPreloadPanel}
            onTogglePreloadPanel={(open) =>
              setShowPreloadPanel((prev) => (typeof open === 'boolean' ? open : !prev))
            }
            onAddRound={handleAddRound}
            onUndoLast={handleUndoLast}
            onImportRounds={handleImportRounds}
            onResetAll={handleResetAll}
            onResetSessionOnly={handleResetSessionOnly}
            onLoadSample={handleLoadSample}
            persistentMemory={persistentMemory}
            onClearPersistentMemory={handleClearPersistentMemory}
            bankrollConfig={bankrollConfig}
            onChangeBankrollConfig={setBankrollConfig}
            bacboScanMode={bacboScanMode}
            onChangeBacBoScanMode={handleChangeBacBoScanMode}
            showEdgePanel={showEdgePanel}
            onToggleEdgePanel={(open) =>
              setShowEdgePanel((prev) => (typeof open === 'boolean' ? open : !prev))
            }
            edgeBridgeInfo={{
              token: edgeBridgeToken,
              extensionInstalled: edgeExtensionInstalled,
              extensionActive: edgeExtensionActive,
              autoIntake: edgeAutoIntake,
              lastEventSummary: edgeLastEventSummary,
              pairMessage: edgePairMessage,
            }}
            onToggleEdgeAutoIntake={setEdgeAutoIntake}
            onPairEdgeExtension={handlePairEdgeExtension}
            onCorrectLastRound={handleCorrectLastRound}
          />
        )}
      </main>
    </div>
  );
}
