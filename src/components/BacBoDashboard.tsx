import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Download,
  Flame,
  FlaskConical,
  Layers,
  Plus,
  Puzzle,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  Wallet,
  XCircle,
} from 'lucide-react';
import { RoadScoreboard } from './RoadScoreboard';
import {
  BacBoBankrollConfig,
  BacBoBetOption,
  BacBoEngineAnalysis,
  BacBoOutcome,
  BacBoPersistentMemory,
  BacBoRoundRecord,
  BacBoTestReport,
  BEAD_PLATE_ROWS,
  buildPreSessionBacBoRounds,
  computeBankrollPlan,
  createBackupPayload,
  exportRoundsToCsv,
  filterRounds,
  formatBetOptionLabel,
  formatBetOptionShort,
  formatOutcomeShort,
  getBacBoRoundCycleStatus,
  parseBacBoBatchSequence,
  parseBackupPayload,
  runAllBacBoTests,
  scanBacBoScreenshotImage,
} from '../modules/bacbo';

export type BacBoMainTab = 'live' | 'patterns' | 'learning' | 'android';

interface BacBoDashboardProps {
  activeTab: BacBoMainTab;
  rounds: BacBoRoundRecord[];
  sessionCount: number;
  baseCount: number;
  analysis: BacBoEngineAnalysis;
  roiTopPct: number;
  roiHeightPct: number;
  lastLiveResultAt?: number | null;
  cycleNowMs?: number;
  scanDebug: {
    lastReadTime: string;
    lastOutcomeLabel: string;
    lastReadMs: number | null;
    consecutiveFailures: number;
  };
  showPreloadPanel: boolean;
  onTogglePreloadPanel: (open?: boolean) => void;
  onAddRound: (input: {
    outcome?: BacBoOutcome | null;
    playerTotal?: number | null;
    bankerTotal?: number | null;
    winningTotal?: number | null;
    playerDice?: [number, number] | null;
    bankerDice?: [number, number] | null;
    source: 'ocr' | 'manual' | 'import';
    betPlaced?: boolean;
  }) => { valid: boolean; reason?: string };
  onUndoLast: () => void;
  onImportRounds: (restored: BacBoRoundRecord[], options?: { replace?: boolean }) => void;
  onResetAll: () => void;
  onResetSessionOnly: () => void;
  onLoadSample: () => void;
  persistentMemory: BacBoPersistentMemory;
  onClearPersistentMemory: () => void;
  bankrollConfig: BacBoBankrollConfig;
  onChangeBankrollConfig: (next: BacBoBankrollConfig) => void;
  bacboScanMode?: 'auto' | 'blocks' | 'bead_plate';
  onChangeBacBoScanMode?: (mode: 'auto' | 'blocks' | 'bead_plate') => void;
  showEdgePanel?: boolean;
  onToggleEdgePanel?: (open?: boolean) => void;
  edgeBridgeInfo?: {
    token: string | null;
    extensionInstalled: boolean;
    extensionActive: boolean;
    autoIntake: boolean;
    lastEventSummary: string | null;
    pairMessage: string | null;
  };
  onToggleEdgeAutoIntake?: (auto: boolean) => void;
  onPairEdgeExtension?: () => void;
  onCorrectLastRound?: (correction: {
    outcome?: BacBoOutcome | null;
    playerTotal?: number | null;
    bankerTotal?: number | null;
    winningTotal?: number | null;
    note?: string | null;
  }) => { valid: boolean; reason?: string };
}

function outcomeStyle(outcome: BacBoOutcome | 'NONE') {
  if (outcome === 'P') {
    return {
      bg: 'bg-blue-600 border-blue-400',
      soft: 'bg-blue-500/15 border-blue-500/40 text-blue-300',
      text: 'text-blue-400',
      bar: 'bg-blue-500',
    };
  }
  if (outcome === 'B') {
    return {
      bg: 'bg-[#B91C1C] border-red-400',
      soft: 'bg-red-500/15 border-red-500/40 text-red-300',
      text: 'text-red-400',
      bar: 'bg-red-500',
    };
  }
  if (outcome === 'T') {
    return {
      bg: 'bg-amber-600 border-amber-400',
      soft: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
      text: 'text-amber-300',
      bar: 'bg-amber-400',
    };
  }
  return {
    bg: 'bg-slate-800 border-slate-700',
    soft: 'bg-slate-800/70 border-slate-700 text-slate-300',
    text: 'text-slate-300',
    bar: 'bg-slate-600',
  };
}

function betOptionStyle(bet: BacBoBetOption) {
  if (bet === 'P') {
    return {
      panel: 'border-blue-500/50 bg-blue-950/20',
      badge: 'border-blue-400/60 bg-blue-600 text-white',
      text: 'text-blue-300',
    };
  }
  if (bet === 'B') {
    return {
      panel: 'border-red-500/50 bg-red-950/20',
      badge: 'border-red-400/60 bg-[#B91C1C] text-white',
      text: 'text-red-300',
    };
  }
  if (bet === 'T') {
    return {
      panel: 'border-amber-500/50 bg-amber-950/20',
      badge: 'border-amber-400/60 bg-amber-600 text-white',
      text: 'text-amber-300',
    };
  }
  if (bet === 'PT') {
    return {
      panel: 'border-blue-500/45 bg-gradient-to-r from-blue-950/25 via-[#131924] to-amber-950/20',
      badge: 'border-amber-400/60 bg-gradient-to-r from-blue-600 to-amber-600 text-white',
      text: 'text-blue-200',
    };
  }
  if (bet === 'BT') {
    return {
      panel: 'border-red-500/45 bg-gradient-to-r from-red-950/25 via-[#131924] to-amber-950/20',
      badge: 'border-amber-400/60 bg-gradient-to-r from-[#B91C1C] to-amber-600 text-white',
      text: 'text-red-200',
    };
  }
  return {
    panel: 'border-slate-800 bg-[#131924]',
    badge: 'border-slate-700 bg-slate-800 text-slate-300',
    text: 'text-slate-300',
  };
}

export const BacBoDashboard: React.FC<BacBoDashboardProps> = ({
  activeTab,
  rounds,
  sessionCount,
  baseCount,
  analysis,
  roiTopPct,
  roiHeightPct,
  lastLiveResultAt = null,
  cycleNowMs,
  scanDebug,
  showPreloadPanel,
  onTogglePreloadPanel,
  onAddRound,
  onUndoLast,
  onImportRounds,
  onResetAll,
  onResetSessionOnly,
  onLoadSample,
  persistentMemory,
  onClearPersistentMemory,
  bankrollConfig,
  onChangeBankrollConfig,
  bacboScanMode = 'auto',
  onChangeBacBoScanMode,
  showEdgePanel = false,
  onToggleEdgePanel,
  edgeBridgeInfo,
  onToggleEdgeAutoIntake,
  onPairEdgeExtension,
  onCorrectLastRound,
}) => {
  const [selectedWinningNum, setSelectedWinningNum] = useState<number | null>(null);
  const [edgeCorrectOpen, setEdgeCorrectOpen] = useState(false);
  const [edgeCorrP, setEdgeCorrP] = useState('');
  const [edgeCorrB, setEdgeCorrB] = useState('');
  const [edgeCorrMsg, setEdgeCorrMsg] = useState<string | null>(null);
  const [copiedEdgeToken, setCopiedEdgeToken] = useState(false);
  const [downloadingEdgeZip, setDownloadingEdgeZip] = useState(false);
  const [edgeZipError, setEdgeZipError] = useState<string | null>(null);
  const [countAsPlacedBet, setCountAsPlacedBet] = useState(true);
  const [quickCommandInput, setQuickCommandInput] = useState('');
  const [showBankrollPanel, setShowBankrollPanel] = useState(false);
  const [gridViewMode, setGridViewMode] = useState<'bead' | 'roads'>('bead');
  const [soundAlertsEnabled, setSoundAlertsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('roletavision_sound_alerts_v1') === '1';
    } catch {
      return false;
    }
  });
  const [copiedPromptMsg, setCopiedPromptMsg] = useState(false);
  const [confirmClearMemory, setConfirmClearMemory] = useState(false);
  const [showTotalsForm, setShowTotalsForm] = useState(false);
  const [pTotalInput, setPTotalInput] = useState('');
  const [bTotalInput, setBTotalInput] = useState('');
  const [pDice1, setPDice1] = useState('');
  const [pDice2, setPDice2] = useState('');
  const [bDice1, setBDice1] = useState('');
  const [bDice2, setBDice2] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [ocrImageMsg, setOcrImageMsg] = useState<string | null>(null);
  const [testReport, setTestReport] = useState<BacBoTestReport | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Pré-carregamento de Print / Lote (Resultados Anteriores)
  const [preloadTab, setPreloadTab] = useState<'image' | 'batch'>('image');
  const [cropIsPlateOnly, setCropIsPlateOnly] = useState(true);
  const [isScanningPlateImage, setIsScanningPlateImage] = useState(false);
  const [stagedItems, setStagedItems] = useState<{ outcome: BacBoOutcome; total: number | null }[]>([]);
  const [stagedEngineInfo, setStagedEngineInfo] = useState<string | null>(null);
  const [batchInputText, setBatchInputText] = useState('');
  const [batchQuickTotal, setBatchQuickTotal] = useState('');
  const [selectedStageIdx, setSelectedStageIdx] = useState<number | null>(null);

  // Filtros do Histórico
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<BacBoOutcome | 'ALL'>('ALL');
  const [patternQuery, setPatternQuery] = useState('');

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);
  const prevDecisionRef = useRef<string | null>(null);

  const handleQuickOutcome = (outcome: BacBoOutcome) => {
    setInputError(null);
    const pt = pTotalInput.trim() ? Number(pTotalInput.trim()) : null;
    const bt = bTotalInput.trim() ? Number(bTotalInput.trim()) : null;
    const wt =
      pt !== null && bt !== null
        ? outcome === 'P'
          ? pt
          : outcome === 'B'
          ? bt
          : pt
        : pt ?? bt ?? selectedWinningNum ?? null;

    const pDice =
      pDice1.trim() && pDice2.trim()
        ? ([Number(pDice1), Number(pDice2)] as [number, number])
        : null;
    const bDice =
      bDice1.trim() && bDice2.trim()
        ? ([Number(bDice1), Number(bDice2)] as [number, number])
        : null;

    const res = onAddRound({
      outcome,
      playerTotal: pt,
      bankerTotal: bt,
      winningTotal: wt,
      playerDice: pDice,
      bankerDice: bDice,
      source: 'manual',
      betPlaced: countAsPlacedBet && strategies.recommendedBet !== 'NONE',
    });

    if (!res.valid) {
      setInputError(res.reason ?? 'Dados inválidos.');
      return;
    }

    setSelectedWinningNum(null);
    setPTotalInput('');
    setBTotalInput('');
    setPDice1('');
    setPDice2('');
    setBDice1('');
    setBDice2('');
  };

  const handleQuickCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setInputError(null);
    const trimmed = quickCommandInput.trim();
    if (!trimmed) return;
    if (trimmed.toUpperCase().includes('ZERAR')) {
      onResetSessionOnly();
      setQuickCommandInput('');
      return;
    }
    const parsed = parseBacBoBatchSequence(trimmed);
    if (parsed.items.length === 0) {
      setInputError('Formato inválido. Use ex: "8 AZUL", "10 VERMELHO", "7 EMPATE" ou P8 B10 T7.');
      return;
    }
    if (parsed.items.length === 1) {
      const item = parsed.items[0];
      const res = onAddRound({
        outcome: item.outcome,
        winningTotal: item.total ?? selectedWinningNum ?? null,
        source: 'manual',
        betPlaced: countAsPlacedBet && strategies.recommendedBet !== 'NONE',
      });
      if (!res.valid) {
        setInputError(res.reason ?? 'Dados inválidos.');
        return;
      }
      setSelectedWinningNum(null);
      setQuickCommandInput('');
      return;
    }
    const built = buildPreSessionBacBoRounds(parsed.items, rounds, 'append');
    onImportRounds(built, { replace: false });
    setQuickCommandInput('');
  };

  const handleTotalsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setInputError(null);
    const pDice =
      pDice1.trim() && pDice2.trim()
        ? ([Number(pDice1), Number(pDice2)] as [number, number])
        : null;
    const bDice =
      bDice1.trim() && bDice2.trim()
        ? ([Number(bDice1), Number(bDice2)] as [number, number])
        : null;

    const pt = pDice ? pDice[0] + pDice[1] : pTotalInput.trim() ? Number(pTotalInput) : null;
    const bt = bDice ? bDice[0] + bDice[1] : bTotalInput.trim() ? Number(bTotalInput) : null;

    if (pt === null || bt === null) {
      setInputError('Informe os totais ou dados dos dois lados, ou toque nos botões Azul / Amarelo / Vermelho.');
      return;
    }

    const res = onAddRound({
      playerTotal: pt,
      bankerTotal: bt,
      playerDice: pDice,
      bankerDice: bDice,
      source: 'manual',
      betPlaced: countAsPlacedBet && strategies.recommendedBet !== 'NONE',
    });
    if (!res.valid) {
      setInputError(res.reason ?? 'Totais inválidos.');
      return;
    }
    setPTotalInput('');
    setBTotalInput('');
    setPDice1('');
    setPDice2('');
    setBDice1('');
    setBDice2('');
  };

  const handleScanScreenshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onTogglePreloadPanel(true);
    setPreloadTab('image');
    setIsScanningPlateImage(true);
    setSelectedStageIdx(null);
    setOcrImageMsg('A analisar print dos resultados anteriores (Bead Plate)...');
    try {
      const scanTop =
        (roiTopPct === 4 && roiHeightPct === 7) ||
        (roiTopPct === 40 && roiHeightPct === 36) ||
        (roiTopPct === 34 && roiHeightPct === 40)
          ? 64
          : roiTopPct;
      const scanHeight =
        (roiTopPct === 4 && roiHeightPct === 7) ||
        (roiTopPct === 40 && roiHeightPct === 36) ||
        (roiTopPct === 34 && roiHeightPct === 40)
          ? 28
          : roiHeightPct;
      const scan = await scanBacBoScreenshotImage(file, {
        fullImage: cropIsPlateOnly,
        roiTopPct: scanTop,
        roiHeightPct: scanHeight,
      });
      if (scan.cells.length === 0) {
        setStagedItems([]);
        setStagedEngineInfo(null);
        setOcrImageMsg(
          'Nenhuma bola Azul, Vermelha ou Amarela detetada. Tente alternar entre "Print Só dos Resultados" e "Print da Tela Inteira" ou usar Sequência / Lote.'
        );
        return;
      }
      const mapped = scan.cells.map((c) => ({ outcome: c.outcome, total: c.total }));
      setStagedItems(mapped);
      const pCnt = mapped.filter((m) => m.outcome === 'P').length;
      const bCnt = mapped.filter((m) => m.outcome === 'B').length;
      const tCnt = mapped.filter((m) => m.outcome === 'T').length;
      const engineLabel =
        scan.engine === 'ai-vision' ? 'Leitura Vision (IA)' : 'Scanner HSV 2D Offline';
      setStagedEngineInfo(
        `${mapped.length} jogadas detetadas (${pCnt} Azul · ${bCnt} Vermelho · ${tCnt} Amarelo) · ${engineLabel}`
      );
      setOcrImageMsg(
        `Pré-visualização pronta: ${mapped.length} resultados lidos. Confira se todas as bolas estão certas e clique em "Carregar na Mesa".`
      );
    } catch {
      setOcrImageMsg('Falha ao processar a imagem selecionada.');
    } finally {
      setIsScanningPlateImage(false);
    }
  };

  const handleBatchTextChange = (text: string) => {
    setBatchInputText(text);
    const parsed = parseBacBoBatchSequence(text);
    setStagedItems(parsed.items);
    setSelectedStageIdx(null);
    if (parsed.items.length > 0) {
      const pCnt = parsed.items.filter((m) => m.outcome === 'P').length;
      const bCnt = parsed.items.filter((m) => m.outcome === 'B').length;
      const tCnt = parsed.items.filter((m) => m.outcome === 'T').length;
      const invMsg =
        parsed.invalidTokens.length > 0
          ? ` · Ignorados: ${parsed.invalidTokens.slice(0, 4).join(', ')}`
          : '';
      setStagedEngineInfo(
        `Lote manual: ${parsed.items.length} jogadas (${pCnt} Azul · ${bCnt} Vermelho · ${tCnt} Amarelo)${invMsg}`
      );
    } else {
      setStagedEngineInfo(null);
    }
  };

  const handleAppendQuickStaged = (outcome: BacBoOutcome) => {
    const trimmedTot = batchQuickTotal.trim();
    let validTot: number | null = null;
    if (trimmedTot) {
      const n = Number(trimmedTot);
      if (Number.isInteger(n) && n >= 2 && n <= 12) {
        validTot = n;
      }
    }
    const token = validTot !== null ? `${outcome}${validTot}` : outcome;
    const nextText = batchInputText.trim() ? `${batchInputText.trim()} ${token}` : token;
    setBatchInputText(nextText);
    const nextItems = [...stagedItems, { outcome, total: validTot }];
    setStagedItems(nextItems);
    setBatchQuickTotal('');
    const pCnt = nextItems.filter((m) => m.outcome === 'P').length;
    const bCnt = nextItems.filter((m) => m.outcome === 'B').length;
    const tCnt = nextItems.filter((m) => m.outcome === 'T').length;
    setStagedEngineInfo(
      `Sequência preparada: ${nextItems.length} jogadas (${pCnt} Azul · ${bCnt} Vermelho · ${tCnt} Amarelo)`
    );
  };

  const handleCycleStagedOutcome = (idx: number) => {
    setStagedItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const nextOut: BacBoOutcome =
          item.outcome === 'P' ? 'B' : item.outcome === 'B' ? 'T' : 'P';
        return { ...item, outcome: nextOut };
      })
    );
  };

  const handleUpdateStagedTotal = (idx: number, rawVal: string) => {
    const parsed = rawVal.trim() ? Number(rawVal.trim()) : null;
    const valid =
      parsed !== null && Number.isInteger(parsed) && parsed >= 2 && parsed <= 12 ? parsed : null;
    setStagedItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, total: valid } : item))
    );
  };

  const handleRemoveStagedCell = (idx: number) => {
    setStagedItems((prev) => prev.filter((_, i) => i !== idx));
    setSelectedStageIdx(null);
  };

  const handleApplyStagedTable = (mode: 'replace' | 'append') => {
    if (stagedItems.length === 0) return;
    const built = buildPreSessionBacBoRounds(stagedItems, rounds, mode);
    onImportRounds(built, { replace: mode === 'replace' });
    onTogglePreloadPanel(false);
    setSelectedStageIdx(null);
    setOcrImageMsg(
      mode === 'replace'
        ? `Mesa carregada com ${stagedItems.length} jogadas anteriores! Análise de Surf, padrões e apostas atualizadas.`
        : `${stagedItems.length} jogadas adicionadas ao histórico (total: ${built.length}).`
    );
  };

  const handleRunLogicTests = () => {
    const report = runAllBacBoTests();
    setTestReport(report);
  };

  const handleDownloadEdgeZip = async () => {
    setEdgeZipError(null);
    setDownloadingEdgeZip(true);
    try {
      const candidates = ['/api/edge-extension/download', '/RoletaVision-Edge-Extension.zip'];
      let validBytes: ArrayBuffer | null = null;
      for (const url of candidates) {
        try {
          const res = await fetch(url, { cache: 'no-store' });
          if (!res.ok) continue;
          const ab = await res.arrayBuffer();
          const buf = new Uint8Array(ab);
          // Verify PKZIP signature (0x50 0x4B 0x03 0x04)
          if (
            buf.length >= 64 &&
            buf[0] === 0x50 &&
            buf[1] === 0x4b &&
            buf[2] === 0x03 &&
            buf[3] === 0x04
          ) {
            validBytes = ab;
            break;
          }
        } catch {
          // try fallback
        }
      }
      if (!validBytes) {
        setEdgeZipError(
          'Não foi possível obter um arquivo .zip válido do servidor neste momento.'
        );
        return;
      }
      const blob = new Blob([validBytes], { type: 'application/zip' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = 'RoletaVision-Edge-Extension.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    } finally {
      setDownloadingEdgeZip(false);
    }
  };

  const handleDownloadBackupJson = () => {
    const payload = createBackupPayload(rounds);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bacbo_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCsv = () => {
    const csv = exportRoundsToCsv(rounds);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bacbo_historico_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const restored = parseBackupPayload(text);
      onImportRounds(restored, { replace: true });
      setInputError(null);
      setOcrImageMsg(`Backup restaurado com ${restored.length} rodadas.`);
    } catch (err) {
      setInputError(err instanceof Error ? err.message : 'Erro ao restaurar backup.');
    }
  };

  const filteredHistory = useMemo(
    () =>
      filterRounds(rounds, {
        dateFrom,
        dateTo,
        outcomeFilter,
        patternQuery,
      })
        .slice()
        .reverse(),
    [rounds, dateFrom, dateTo, outcomeFilter, patternQuery]
  );

  const roundById = useMemo(() => {
    const map = new Map<string, BacBoRoundRecord>();
    for (const r of rounds) {
      map.set(r.id, r);
    }
    return map;
  }, [rounds]);

  const beadColumns = useMemo(() => {
    const cols: (typeof analysis.beadPlate)[] = [];
    const recentCells = analysis.beadPlate.slice(-108); // últimas 18 colunas (18x6=108)
    const offsetCol = recentCells.length > 0 ? recentCells[0].col : 0;
    for (const cell of recentCells) {
      const localCol = cell.col - offsetCol;
      if (!cols[localCol]) cols[localCol] = [];
      cols[localCol][cell.row] = cell;
    }
    return cols;
  }, [analysis.beadPlate]);

  const { probabilities, strategies, streaks, ties, patterns, statistics, learning, derivedRoads } =
    analysis;
  const roundCycle = getBacBoRoundCycleStatus(lastLiveResultAt, cycleNowMs ?? Date.now());
  const betStyle = betOptionStyle(strategies.recommendedBet);
  const bankrollPlan = useMemo(
    () => computeBankrollPlan(bankrollConfig, strategies.recommendedBet),
    [bankrollConfig, strategies.recommendedBet]
  );

  // Curva de evolução da banca na sessão (para gráfico inline SVG)
  const equityCurvePoints = useMemo(() => {
    const pts: number[] = [bankrollConfig.bancaInicial];
    for (const r of rounds) {
      if (r.bankrollSnapshotBefore && r.bankrollSnapshotBefore.deltaApplied !== 0) {
        pts.push(
          Number(
            Math.max(
              0,
              r.bankrollSnapshotBefore.bancaAtual + r.bankrollSnapshotBefore.deltaApplied
            ).toFixed(2)
          )
        );
      }
    }
    if (
      pts.length === 1 &&
      Math.abs(bankrollConfig.bancaAtual - bankrollConfig.bancaInicial) >= 0.01
    ) {
      pts.push(bankrollConfig.bancaAtual);
    } else if (
      pts.length > 1 &&
      Math.abs(pts[pts.length - 1] - bankrollConfig.bancaAtual) >= 0.01
    ) {
      pts.push(bankrollConfig.bancaAtual);
    }
    return pts;
  }, [rounds, bankrollConfig.bancaInicial, bankrollConfig.bancaAtual]);

  // Alerta sonoro discreto (Web Audio API) ao passar de NÃO APOSTAR para PODES APOSTAR
  useEffect(() => {
    const prev = prevDecisionRef.current;
    prevDecisionRef.current = strategies.entryDecision;
    if (
      !soundAlertsEnabled ||
      prev !== 'NAO_APOSTAR' ||
      strategies.entryDecision !== 'PODES_APOSTAR' ||
      bankrollPlan.status === 'STOP_LOSS'
    ) {
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const playTone = (freq: number, start: number, dur: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur);
      };
      playTone(659.25, now, 0.14);
      playTone(880, now + 0.11, 0.22);
      window.setTimeout(() => void ctx.close(), 500);
    } catch {
      // ignore audio restrictions
    }
  }, [strategies.entryDecision, soundAlertsEnabled, bankrollPlan.status]);

  // Atalhos rápidos de teclado na Mesa ao Vivo (1=Azul, 2=Amarelo, 3=Vermelho, Ctrl+Z=Desfazer)
  const quickHandlerRef = useRef({
    onOutcome: handleQuickOutcome,
    onUndo: onUndoLast,
  });
  quickHandlerRef.current = {
    onOutcome: handleQuickOutcome,
    onUndo: onUndoLast,
  };

  useEffect(() => {
    if (activeTab !== 'live') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        quickHandlerRef.current.onUndo();
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === '1') {
        e.preventDefault();
        quickHandlerRef.current.onOutcome('P');
      } else if (e.key === '2') {
        e.preventDefault();
        quickHandlerRef.current.onOutcome('T');
      } else if (e.key === '3') {
        e.preventDefault();
        quickHandlerRef.current.onOutcome('B');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab]);

  const toggleSoundAlerts = () => {
    setSoundAlertsEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('roletavision_sound_alerts_v1', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Top transições [NÚMERO, COR] aprendidas na memória global contínua
  const topLearnedTransitions = useMemo(() => {
    const rows: {
      key: string;
      label: string;
      total: number;
      counts: Record<BacBoOutcome, number>;
      bestOutcome: BacBoOutcome;
      bestPct: number;
    }[] = [];
    for (const [k, counts] of Object.entries(persistentMemory.numberColorTransitions)) {
      const total = (counts.P ?? 0) + (counts.B ?? 0) + (counts.T ?? 0);
      if (total < 2) continue;
      const [numPart, colorPart] = k.split('_');
      const colorName = colorPart === 'P' ? 'AZUL' : colorPart === 'B' ? 'VERMELHO' : 'EMPATE';
      const bestOutcome: BacBoOutcome =
        counts.P >= counts.B && counts.P >= counts.T ? 'P' : counts.B >= counts.T ? 'B' : 'T';
      const bestPct = Math.round(((counts[bestOutcome] ?? 0) / total) * 100);
      rows.push({
        key: k,
        label: `${numPart === 'ANY' ? '—' : numPart} ${colorName}`,
        total,
        counts,
        bestOutcome,
        bestPct,
      });
    }
    return rows.sort((a, b) => b.total - a.total || b.bestPct - a.bestPct).slice(0, 8);
  }, [persistentMemory]);

  const handleCopyOneMessageIa = async () => {
    const recent12 = rounds
      .slice(-12)
      .map(
        (r) =>
          `${r.winningTotal ?? '?'}${r.outcome === 'P' ? ' AZUL' : r.outcome === 'B' ? ' VERMELHO' : ' EMPATE'}`
      )
      .join(' | ');
    const activeSignalsTxt = strategies.strategies
      .filter((s) => s.currentSignal.active)
      .map((s) => `${s.name} -> ${formatOutcomeShort(s.currentSignal.suggestion)} (${s.currentSignal.reason})`)
      .join('; ');
    const summaryText = [
      '=== BASE BAC BO (SNIPER + ESTRUTURAL + PROTEÇÃO 10%) ===',
      'Regras: Alternância (ignora/pausa 1 Tie) · Xadrez Posicional (linhas/colunas/números 2-12) · Surf (3ª-4ª casa, pausa 1 rodada após Empate, bloqueio total na 6ª+ casa) · Sniper 2x2x2 · Escadinha 3-2-1 · Corte Mínimo ' +
        `${bankrollConfig.corteMinimoPct}% · Stake ${bankrollConfig.stakePct}% + ${bankrollConfig.tieProtectionPct}% Empate (90% devolução cor + 4x..88x).`,
      `Sessão: Base ${baseCount} · Ao vivo ${sessionCount} · Memória Global ${persistentMemory.totalLearnedRounds} jogadas (${persistentMemory.sessionsCount} sessões).`,
      `Últimas 12 [NÚMERO COR]: ${recent12 || 'Mesa vazia'}`,
      `Decisão: ${strategies.entryDecision === 'PODES_APOSTAR' ? 'PODES APOSTAR' : 'NÃO APOSTAR (AGUARDAR)'} (${strategies.statusLabel}) | Sugestão: ${strategies.recommendedLabel} (${strategies.confidencePct}%) | Surf: ${streaks.surf.status} (${streaks.surf.summary})`,
      `Estradas Derivadas: ${derivedRoads.summary} | Índice Caos: ${(derivedRoads.choppyIndex * 100).toFixed(0)}%`,
      `Gale/Entrada: ${strategies.galeAdvice} | Banca: ${bankrollConfig.bancaAtual.toFixed(2)} (Stake Cor ${bankrollPlan.stakeCor.toFixed(2)} + Empate ${bankrollPlan.stakeEmpate.toFixed(2)})`,
      activeSignalsTxt ? `Sinais Ativos: ${activeSignalsTxt}` : 'Sinais Ativos: Nenhum acima do corte.',
      'Diretriz obrigatória: Tratar todas as leituras como critério de organização e disciplina, nunca como garantia matemática, pois cada lançamento de dados é aleatório e independente.',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedPromptMsg(true);
      window.setTimeout(() => setCopiedPromptMsg(false), 2600);
    } catch {
      setOcrImageMsg('Não foi possível copiar automaticamente neste navegador.');
    }
  };

  // Garante 5 posições visíveis na barra das últimas 5 partidas
  const last5Slots = useMemo(() => {
    const evals = statistics.last5Evaluations;
    const padded: (typeof evals[number] | null)[] = [];
    const missing = Math.max(0, 5 - evals.length);
    for (let i = 0; i < missing; i++) padded.push(null);
    for (const ev of evals) padded.push(ev);
    return padded;
  }, [statistics.last5Evaluations]);

  return (
    <div className="space-y-5">
      {/* Barra de Ações & Contadores da Mesa */}
      <section className="rounded-xl border border-slate-800 bg-[#131924] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-slate-400">
              <span>
                Histórico Mesa: <strong className="text-slate-100">{statistics.importedCount}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Apostas Reais:{' '}
                <strong className="text-slate-100">{statistics.placedBets.suggestions}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400 font-semibold">
                Acerto Real:{' '}
                {statistics.placedBets.suggestions > 0
                  ? `${statistics.placedBets.hitRatePct.toFixed(1)}% (${statistics.placedBets.hits})`
                  : `${statistics.overall.hitRatePct.toFixed(1)}% (${statistics.overall.hits})`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-red-400 font-semibold">
                Erros:{' '}
                {statistics.placedBets.suggestions > 0
                  ? statistics.placedBets.misses
                  : statistics.overall.misses}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-blue-300 font-semibold">
                Memória: {persistentMemory.totalLearnedRounds} ({persistentMemory.sessionsCount}s)
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-300">{strategies.marketRegimeLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-400">{analysis.analysisDurationMs.toFixed(1)}ms</span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-slate-100">
              Bac Bo Ao Vivo — Sniper, Grelha 2–12 &amp; Proteção de Banca
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={screenshotInputRef}
              type="file"
              accept="image/*"
              onChange={handleScanScreenshot}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => onTogglePreloadPanel(!showPreloadPanel)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showPreloadPanel
                  ? 'bg-blue-600 text-white'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Carregar Print (Resultados)</span>
            </button>

            {onToggleEdgePanel && (
              <button
                type="button"
                onClick={() => onToggleEdgePanel(!showEdgePanel)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showEdgePanel
                    ? 'border-blue-400 bg-blue-600 text-white'
                    : edgeBridgeInfo?.extensionActive
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                    : 'border-slate-700 bg-[#0B0F17] text-slate-200 hover:bg-slate-800'
                }`}
              >
                <Puzzle className="h-3.5 w-3.5" />
                <span>
                  {edgeBridgeInfo?.extensionActive ? 'Edge Ativa' : 'Extensão Edge'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleSoundAlerts}
              title="Alerta sonoro discreto quando surgir PODES APOSTAR"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                soundAlertsEnabled
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-[#0B0F17] text-slate-300 hover:bg-slate-800'
              }`}
            >
              {soundAlertsEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{soundAlertsEnabled ? 'Som ON' : 'Som OFF'}</span>
            </button>

            <button
              type="button"
              onClick={onLoadSample}
              className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Exemplo
            </button>

            <button
              type="button"
              onClick={onUndoLast}
              disabled={rounds.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Desfazer</span>
            </button>

            <button
              type="button"
              onClick={onResetSessionOnly}
              title="Apaga apenas a grelha e os dados desta sessão, mantendo toda a memória contínua global"
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Zerar Sessão (0%)
            </button>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 px-3 py-2 text-xs font-medium text-slate-400 hover:text-red-300 hover:border-red-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Limpar Tudo</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onResetAll();
                    setConfirmReset(false);
                  }}
                  className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-slate-700 px-2.5 py-2 text-xs text-slate-300 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>

        {ocrImageMsg && (
          <div className="rounded-lg border border-blue-500/35 bg-blue-500/10 px-3.5 py-2 text-xs text-blue-200 flex items-center justify-between gap-2">
            <span>{ocrImageMsg}</span>
            <button
              type="button"
              onClick={() => setOcrImageMsg(null)}
              className="underline shrink-0 cursor-pointer"
            >
              OK
            </button>
          </div>
        )}
      </section>

      {/* PAINEL DE CARREGAMENTO DE PRINT ANTERIOR */}
      {showPreloadPanel && (
        <section className="rounded-xl border border-blue-500/45 bg-[#131924] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Carregar Print dos Resultados Anteriores
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Envie um print da grelha de bolas (Azul / Vermelho / Amarelo) ou cole a sequência antes de começar a apostar.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-800 bg-[#0B0F17] p-0.5">
                <button
                  type="button"
                  onClick={() => setPreloadTab('image')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    preloadTab === 'image' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Print da Grelha
                </button>
                <button
                  type="button"
                  onClick={() => setPreloadTab('batch')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    preloadTab === 'batch' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Digitar Sequência
                </button>
              </div>
              <button
                type="button"
                onClick={() => onTogglePreloadPanel(false)}
                className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>

          {preloadTab === 'image' ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B0F17] p-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCropIsPlateOnly(true)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                      cropIsPlateOnly
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Print Só dos Resultados (Recomendado)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCropIsPlateOnly(false)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                      !cropIsPlateOnly
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                        : 'border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Print da Tela Inteira
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  Suporta bolas com letras (P / B / T) e bolas com números (2–12), lidas da esquerda para a direita, de cima para baixo.
                </p>
              </div>

              <button
                type="button"
                disabled={isScanningPlateImage}
                onClick={() => screenshotInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{isScanningPlateImage ? 'A ler resultados...' : 'Escolher Imagem'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3 rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={batchQuickTotal}
                  onChange={(e) => setBatchQuickTotal(e.target.value)}
                  placeholder="Total (opcional 2–12)"
                  className="w-40 rounded-lg border border-slate-700 bg-[#131924] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleAppendQuickStaged('P')}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500 cursor-pointer"
                >
                  + Azul (P)
                </button>
                <button
                  type="button"
                  onClick={() => handleAppendQuickStaged('T')}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-500 cursor-pointer"
                >
                  + Amarelo (T)
                </button>
                <button
                  type="button"
                  onClick={() => handleAppendQuickStaged('B')}
                  className="rounded-lg bg-[#B91C1C] px-3 py-1.5 text-xs font-bold text-white hover:bg-red-600 cursor-pointer"
                >
                  + Vermelho (B)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (stagedItems.length > 0) setStagedItems((prev) => prev.slice(0, -1));
                  }}
                  className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Apagar Último
                </button>
              </div>
              <textarea
                rows={2}
                value={batchInputText}
                onChange={(e) => handleBatchTextChange(e.target.value)}
                placeholder="Cole a sequência do mais antigo ao mais recente. Ex: P B P P T B B..."
                className="w-full rounded-lg border border-slate-700 bg-[#131924] px-3 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
          )}

          {stagedItems.length > 0 && (
            <div className="space-y-3 rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-emerald-300">
                  {stagedEngineInfo ?? `${stagedItems.length} jogadas prontas`}
                </span>
                <span className="text-[11px] text-slate-400">
                  Toque numa bola abaixo caso precise corrigir a cor antes de carregar.
                </span>
              </div>

              <div className="overflow-x-auto pb-1">
                <div className="inline-flex gap-1.5">
                  {Array.from(
                    { length: Math.ceil(stagedItems.length / BEAD_PLATE_ROWS) },
                    (_, colIdx) => (
                      <div key={colIdx} className="grid grid-rows-6 gap-1.5">
                        {Array.from({ length: BEAD_PLATE_ROWS }, (_, rowIdx) => {
                          const itemIdx = colIdx * BEAD_PLATE_ROWS + rowIdx;
                          const item = stagedItems[itemIdx];
                          if (!item) {
                            return (
                              <span
                                key={rowIdx}
                                className="h-7 w-7 rounded-full border border-slate-800/60 bg-slate-950/50"
                              />
                            );
                          }
                          const st = outcomeStyle(item.outcome);
                          const isSel = selectedStageIdx === itemIdx;
                          return (
                            <button
                              key={itemIdx}
                              type="button"
                              onClick={() => setSelectedStageIdx(isSel ? null : itemIdx)}
                              title={`#${itemIdx + 1} · Toque para editar`}
                              className={`h-7 w-7 rounded-full border font-mono text-[11px] font-bold text-white cursor-pointer flex items-center justify-center ${st.bg} ${
                                isSel ? 'ring-2 ring-white scale-105' : ''
                              }`}
                            >
                              {item.total ?? item.outcome}
                            </button>
                          );
                        })}
                      </div>
                    )
                  )}
                </div>
              </div>

              {selectedStageIdx !== null && stagedItems[selectedStageIdx] && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-[#131924] px-3 py-2 text-xs">
                  <span className="font-mono text-slate-300">Jogada #{selectedStageIdx + 1}:</span>
                  <button
                    type="button"
                    onClick={() => handleCycleStagedOutcome(selectedStageIdx)}
                    className="rounded border border-slate-600 bg-slate-800 px-2.5 py-1 font-semibold text-slate-100 hover:bg-slate-700 cursor-pointer"
                  >
                    Mudar Cor ({formatOutcomeShort(stagedItems[selectedStageIdx].outcome)})
                  </button>
                  <input
                    type="number"
                    min={2}
                    max={12}
                    value={stagedItems[selectedStageIdx].total ?? ''}
                    onChange={(e) => handleUpdateStagedTotal(selectedStageIdx, e.target.value)}
                    placeholder="Nº 2–12"
                    className="w-20 rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveStagedCell(selectedStageIdx)}
                    className="rounded border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-red-300 hover:bg-red-500/20 cursor-pointer"
                  >
                    Remover
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleApplyStagedTable('append')}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 cursor-pointer"
                >
                  Adicionar ao Histórico ({rounds.length} + {stagedItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyStagedTable('replace')}
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                >
                  Carregar na Mesa ({stagedItems.length} jogadas)
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* PAINEL DA EXTENSÃO MICROSOFT EDGE (KWANZABET AO VIVO) */}
      {showEdgePanel && onToggleEdgePanel && (
        <section className="rounded-xl border border-blue-500/40 bg-[#131924] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
                <span>Microsoft Edge (Manifest V3)</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    edgeBridgeInfo?.extensionActive
                      ? 'text-emerald-400 font-semibold'
                      : edgeBridgeInfo?.extensionInstalled
                      ? 'text-blue-300 font-semibold'
                      : 'text-amber-300'
                  }
                >
                  {edgeBridgeInfo?.extensionActive
                    ? 'Conectada à mesa Kwanzabet'
                    : edgeBridgeInfo?.extensionInstalled
                    ? 'Extensão detetada neste navegador'
                    : 'Aguardando extensão Edge'}
                </span>
              </div>
              <h2 className="text-base font-semibold text-slate-100 mt-0.5">
                Leitura Automática e Manual na Kwanza Bet via Extensão Edge
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Os 3 leitores posicionáveis e o painel flutuante recolhem os dados e enviam para este motor sem alterar estratégias ou cálculos.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={downloadingEdgeZip}
                onClick={() => void handleDownloadEdgeZip()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {downloadingEdgeZip ? 'Empacotando .zip...' : 'Baixar Extensão Edge (.zip)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onToggleEdgePanel(false)}
                className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-200">Pareamento &amp; Modo de Recepção</span>
                {onToggleEdgeAutoIntake && (
                  <button
                    type="button"
                    onClick={() => onToggleEdgeAutoIntake(!edgeBridgeInfo?.autoIntake)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                      edgeBridgeInfo?.autoIntake
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                    }`}
                  >
                    {edgeBridgeInfo?.autoIntake ? 'Recepção: Automática' : 'Recepção: Apenas Manual'}
                  </button>
                )}
              </div>

              <div className="space-y-1.5 font-mono text-[11px] text-slate-300">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">URL da Aplicação:</span>
                  <span className="truncate">{typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Código da Ponte:</span>
                  <span className="text-amber-300 truncate max-w-[200px]">
                    {edgeBridgeInfo?.token ?? 'Indisponível em modo offline'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {onPairEdgeExtension && (
                  <button
                    type="button"
                    onClick={onPairEdgeExtension}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500 cursor-pointer"
                  >
                    Parear Extensão Agora
                  </button>
                )}
                {edgeBridgeInfo?.token && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(edgeBridgeInfo.token || '');
                      setCopiedEdgeToken(true);
                      window.setTimeout(() => setCopiedEdgeToken(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
                  >
                    {copiedEdgeToken ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedEdgeToken ? 'Código Copiado' : 'Copiar Código'}</span>
                  </button>
                )}
                {onCorrectLastRound && rounds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEdgeCorrectOpen((v) => !v);
                      setEdgeCorrMsg(null);
                    }}
                    className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                  >
                    Corrigir Última Jogada
                  </button>
                )}
              </div>

              {edgeZipError && (
                <div className="text-[11px] text-red-400">{edgeZipError}</div>
              )}
              {edgeBridgeInfo?.pairMessage && (
                <div className="text-[11px] text-emerald-300">{edgeBridgeInfo.pairMessage}</div>
              )}
              {edgeBridgeInfo?.lastEventSummary && (
                <div className="text-[11px] text-blue-300 font-mono">
                  Última sincronização: {edgeBridgeInfo.lastEventSummary}
                </div>
              )}

              {edgeCorrectOpen && rounds.length > 0 && onCorrectLastRound && (
                <div className="border-t border-slate-800 pt-3 space-y-2">
                  <div className="text-[11px] text-slate-300">
                    Corrigir Jogada #{rounds[rounds.length - 1].roundNumber} (o registo original fica preservado em auditoria):
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={2}
                      max={12}
                      value={edgeCorrP}
                      onChange={(e) => setEdgeCorrP(e.target.value)}
                      placeholder="Jogador (2-12)"
                      className="w-28 rounded border border-slate-700 bg-[#131924] px-2 py-1 font-mono text-xs text-slate-100"
                    />
                    <input
                      type="number"
                      min={2}
                      max={12}
                      value={edgeCorrB}
                      onChange={(e) => setEdgeCorrB(e.target.value)}
                      placeholder="Banca (2-12)"
                      className="w-28 rounded border border-slate-700 bg-[#131924] px-2 py-1 font-mono text-xs text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const pv = Number(edgeCorrP);
                        const bv = Number(edgeCorrB);
                        if (!Number.isInteger(pv) || !Number.isInteger(bv) || pv < 2 || pv > 12 || bv < 2 || bv > 12) {
                          setEdgeCorrMsg('Informe valores inteiros entre 2 e 12 para Jogador e Banca.');
                          return;
                        }
                        const res = onCorrectLastRound({
                          playerTotal: pv,
                          bankerTotal: bv,
                          note: 'Correção manual no painel da aplicação',
                        });
                        setEdgeCorrMsg(res.valid ? `Corrigida para ${pv}×${bv} (original guardado).` : res.reason ?? 'Erro');
                        if (res.valid) {
                          setEdgeCorrP('');
                          setEdgeCorrB('');
                        }
                      }}
                      className="rounded bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
                    >
                      Aplicar Placar
                    </button>
                  </div>
                  {edgeCorrMsg && <div className="text-[11px] text-amber-300">{edgeCorrMsg}</div>}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-2 text-slate-300 leading-relaxed">
              <div className="font-semibold text-slate-100">Como instalar e usar no Microsoft Edge</div>
              <ol className="space-y-1.5 text-[11px] list-decimal pl-4">
                <li>
                  Clique em <strong className="text-slate-100">Baixar Extensão Edge (.zip)</strong> acima e extraia a pasta no computador (ou use a pasta <span className="font-mono text-amber-300">edge-extension/</span> do projeto).
                </li>
                <li>
                  No Microsoft Edge, abra <span className="font-mono text-blue-300">edge://extensions</span>, ative o <strong className="text-slate-100">Modo de programador</strong> e clique em <strong className="text-slate-100">Carregar sem pacote</strong> selecionando a pasta extraída.
                </li>
                <li>
                  Mantenha esta aba aberta e clique em <strong className="text-slate-100">Parear Extensão Agora</strong> (ou cole a URL e o Código no ícone da extensão no Edge).
                </li>
                <li>
                  Abra o <strong className="text-slate-100">Bac Bo Ao Vivo</strong> na Kwanza Bet: posicione o <strong>Leitor 1</strong> (Grelha dos Números), <strong>Leitor 2</strong> (Gráfico de Sequências) e <strong>Leitor 3</strong> (Placar Jogador | Banca), clique em <strong className="text-slate-100">Travar</strong> para apostar livremente e acompanhe o painel flutuante.
                </li>
              </ol>
            </div>
          </div>
        </section>
      )}

      {/* SECÇÃO PRINCIPAL: MESA AO VIVO */}
      {activeTab === 'live' && (
        <div className="space-y-5">
          {/* HERO: APOSTA RECOMENDADA (SINGLE OU DUPLA) + GUARDRAIL DE BANCA */}
          <section className={`rounded-xl border p-5 space-y-4 ${betStyle.panel}`}>
            {(bankrollPlan.status === 'STOP_LOSS' || bankrollPlan.status === 'STOP_GREEN_META') && (
              <div
                className={`rounded-lg border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                  bankrollPlan.status === 'STOP_LOSS'
                    ? 'border-red-500/60 bg-red-950/40 text-red-200'
                    : 'border-emerald-500/60 bg-emerald-950/40 text-emerald-200'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">
                      {bankrollPlan.status === 'STOP_LOSS'
                        ? 'STOP LOSS ATINGIDO — Proteção de Banca Ativa'
                        : 'META STOP GREEN ATINGIDA — Proteja o Lucro'}
                    </div>
                    <div className="opacity-90 mt-0.5">
                      {bankrollPlan.status === 'STOP_LOSS'
                        ? `Banca atual (${bankrollConfig.bancaAtual.toFixed(2)}) atingiu o limite de proteção (${bankrollPlan.limiteStopLossValor.toFixed(2)}). Encerre a sessão ou reajuste a banca manualmente.`
                        : `Lucro de +${bankrollPlan.lucroSessaoPct.toFixed(1)}% atingiu a meta. Recomenda-se encerrar ou reduzir a stake para 50% (Modo Gordura).`}
                    </div>
                  </div>
                </div>
                {bankrollPlan.status === 'STOP_GREEN_META' && !bankrollConfig.operandoGordura && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeBankrollConfig({ ...bankrollConfig, operandoGordura: true })
                    }
                    className="rounded-md bg-amber-400 px-3 py-1.5 font-bold text-slate-950 hover:bg-amber-300 shrink-0 cursor-pointer"
                  >
                    Ativar Gordura (50%)
                  </button>
                )}
              </div>
            )}

            {/* Decisão Explícita de Entrada: PODES APOSTAR vs NÃO APOSTAR */}
            <div
              className={`rounded-lg border px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                bankrollPlan.status === 'STOP_LOSS'
                  ? 'border-red-500/55 bg-red-950/25 text-red-200'
                  : strategies.entryDecision === 'PODES_APOSTAR'
                  ? 'border-emerald-500/60 bg-emerald-950/35 text-emerald-200'
                  : 'border-amber-500/45 bg-amber-950/20 text-amber-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {bankrollPlan.status === 'STOP_LOSS' ? (
                  <Ban className="h-5 w-5 text-red-400 shrink-0" />
                ) : strategies.entryDecision === 'PODES_APOSTAR' ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                ) : (
                  <Ban className="h-5 w-5 text-amber-300 shrink-0" />
                )}
                <div>
                  <div className="font-display text-sm sm:text-base font-bold tracking-wide">
                    {bankrollPlan.status === 'STOP_LOSS'
                      ? 'PAUSA OBRIGATÓRIA — STOP LOSS DA SESSÃO'
                      : strategies.entryDecision === 'PODES_APOSTAR'
                      ? 'PODES APOSTAR — Critérios Validados'
                      : 'NÃO APOSTAR — AGUARDAR MELHOR CENÁRIO'}
                  </div>
                  <div className="text-[11px] opacity-85">
                    {bankrollPlan.status === 'STOP_LOSS'
                      ? 'Disciplina acima de tudo: não force entradas abaixo do limite Stop Loss.'
                      : strategies.entryDecision === 'PODES_APOSTAR'
                      ? `${strategies.agreeingCount} estratégias convergentes + Estradas Derivadas alinhadas + cenário Xadrez positivo.`
                      : 'O motor exige alinhamento multi-critério sólido para evitar apostas em ruído aleatório.'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 font-mono text-xs font-bold tabular-nums shrink-0">
                <span
                  className={
                    bankrollPlan.galeStep > 0 ? 'text-amber-300' : 'text-slate-300'
                  }
                >
                  {bankrollPlan.galeStep === 0
                    ? 'Passo: G0 (1×)'
                    : `Passo: G${bankrollPlan.galeStep} (${bankrollPlan.galeMultiplier}×)`}
                </span>
                <span>
                  {strategies.entryGateChecks.filter((g) => g.passed).length}/
                  {strategies.entryGateChecks.length} critérios
                </span>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Bloco 1: Aposta Recorrente (Frequente) */}
                <div className="rounded-lg border border-sky-500/45 bg-[#0B0F17]/90 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                    <span className="font-bold uppercase tracking-wider text-sky-300">
                      Aposta Recorrente
                    </span>
                    <span className="text-slate-300">
                      Acerto:{' '}
                      <strong className="text-sky-300">
                        {statistics.recurrentMetrics.winRatePct.toFixed(1)}%
                      </strong>{' '}
                      ({statistics.recurrentMetrics.g0Hits +
                        statistics.recurrentMetrics.g1Hits +
                        statistics.recurrentMetrics.g2Hits}
                      /{statistics.recurrentMetrics.totalSignals})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={`inline-flex items-center rounded-lg border px-3.5 py-1.5 font-display text-base sm:text-lg font-bold tracking-wide ${
                        betOptionStyle(strategies.recurrent.bet).badge
                      }`}
                    >
                      {strategies.recurrent.label}
                    </span>
                    <div className="font-mono text-xs tabular-nums space-y-0.5">
                      <div className="text-slate-100 font-semibold">
                        Prob. Recorrente:{' '}
                        <strong className="text-sky-300">
                          {strategies.recurrent.bet !== 'NONE'
                            ? `${strategies.recurrent.probPct.toFixed(1)}%`
                            : '—'}
                        </strong>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {strategies.recurrent.sourceLabel}
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-300 leading-snug">
                    {strategies.recurrent.reason}
                  </p>
                </div>

                {/* Bloco 2: Aposta Master (6 Portões) */}
                <div className="rounded-lg border border-slate-700/80 bg-[#0B0F17]/90 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                    <span className="font-bold uppercase tracking-wider text-amber-300">
                      Aposta Master (6 Portões)
                    </span>
                    <span className="text-slate-300">
                      Acerto:{' '}
                      <strong className="text-emerald-300">
                        {statistics.masterMetrics.winRatePct.toFixed(1)}%
                      </strong>{' '}
                      ({statistics.masterMetrics.g0Hits +
                        statistics.masterMetrics.g1Hits +
                        statistics.masterMetrics.g2Hits}
                      /{statistics.masterMetrics.totalSignals})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={`inline-flex items-center rounded-lg border px-3.5 py-1.5 font-display text-base sm:text-lg font-bold tracking-wide ${betStyle.badge}`}
                    >
                      {strategies.recommendedLabel}
                    </span>
                    <div className="font-mono text-xs tabular-nums space-y-0.5">
                      <div className="text-slate-100 font-semibold flex flex-wrap items-center gap-1.5">
                        <span>
                          Prob.:{' '}
                          <strong className="text-emerald-300">
                            {strategies.realisticProbPct.toFixed(1)}% ± {strategies.uncertaintyPct}%
                          </strong>
                        </span>
                        <span className="text-slate-500">·</span>
                        <span
                          className={
                            strategies.statusLabel === 'BLOQUEADO (SURF 6+)'
                              ? 'text-red-400'
                              : strategies.statusLabel === 'PODES APOSTAR'
                              ? 'text-emerald-300'
                              : 'text-amber-300'
                          }
                        >
                          {strategies.statusLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Estratégias: {strategies.agreeingCount}/{strategies.totalStrategies} · Corte ≥{' '}
                        {strategies.corteMinimoPct}%
                        {strategies.bestStrategyName ? ` · Líder: ${strategies.bestStrategyName}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="font-mono text-[11px] text-emerald-300 tabular-nums">
                    Stake ({bankrollPlan.galeStep === 0 ? 'G0' : `G${bankrollPlan.galeStep}`}):{' '}
                    {bankrollPlan.stakeCor.toFixed(2)} + Emp. ({bankrollConfig.tieProtectionPct}%):{' '}
                    {bankrollPlan.stakeEmpate.toFixed(2)} = {bankrollPlan.totalRisco.toFixed(2)}
                    {!strategies.sampleSufficient && (
                      <span className="ml-2 text-amber-300">(Amostra &lt;12)</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Probabilidades Calibradas do Modelo */}
              <div className="grid grid-cols-3 gap-2.5 text-center font-mono tabular-nums shrink-0">
                <div className="rounded-lg border border-blue-500/35 bg-[#0B0F17]/90 px-3 py-2">
                  <div className="text-[10px] text-blue-300">AZUL (44.4%)</div>
                  <div className="text-base font-bold text-blue-400">
                    {probabilities.modelEstimate.player.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-lg border border-amber-500/35 bg-[#0B0F17]/90 px-3 py-2">
                  <div className="text-[10px] text-amber-300">AMARELO (11.3%)</div>
                  <div className="text-base font-bold text-amber-300">
                    {probabilities.modelEstimate.tie.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-lg border border-red-500/35 bg-[#0B0F17]/90 px-3 py-2">
                  <div className="text-[10px] text-red-300">VERMELHO (44.4%)</div>
                  <div className="text-base font-bold text-red-400">
                    {probabilities.modelEstimate.banker.toFixed(1)}%
                  </div>
                </div>
              </div>
            </div>

            {/* Avaliação Transparente de Aposta Dupla (quando PT ou BT recomendado) */}
            {strategies.dualBetRisk && (
              <div className="rounded-lg border border-amber-500/40 bg-[#0B0F17]/90 p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-amber-300">
                    Aposta Dupla Ativa: {strategies.dualBetRisk.primaryLabel} + Empate (Risco Transparente)
                  </span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    Cobertura Total: <strong>{strategies.dualBetRisk.winProbPct.toFixed(1)}%</strong> ({strategies.dualBetRisk.primaryColorProbPct.toFixed(1)}% cor + {strategies.dualBetRisk.tieCoverProbPct.toFixed(1)}% empate)
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px] tabular-nums">
                  <div className="rounded border border-slate-800 bg-[#131924] px-2.5 py-1.5">
                    <div className="text-slate-400">Vitória da Cor</div>
                    <div className="text-emerald-400 font-bold">
                      +{strategies.dualBetRisk.netOnColorWin.toFixed(2)} u
                    </div>
                  </div>
                  <div className="rounded border border-slate-800 bg-[#131924] px-2.5 py-1.5">
                    <div className="text-slate-400">Empate (4×..88×)</div>
                    <div className="text-amber-300 font-bold">
                      +{strategies.dualBetRisk.netOnTieCoverMin.toFixed(2)} a +{strategies.dualBetRisk.netOnTieCoverMax.toFixed(2)} u
                    </div>
                  </div>
                  <div className="rounded border border-slate-800 bg-[#131924] px-2.5 py-1.5">
                    <div className="text-slate-400">Risco Perda ({strategies.dualBetRisk.lossProbPct.toFixed(1)}%)</div>
                    <div className="text-red-400 font-bold">
                      {strategies.dualBetRisk.netOnLoss.toFixed(2)} u
                    </div>
                  </div>
                  <div className="rounded border border-slate-800 bg-[#131924] px-2.5 py-1.5">
                    <div className="text-slate-400">EV Estimado</div>
                    <div className="text-slate-200 font-bold">
                      {strategies.dualBetRisk.expectedValuePct >= 0 ? '+' : ''}
                      {strategies.dualBetRisk.expectedValuePct.toFixed(2)}%
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400">{strategies.dualBetRisk.riskSummary}</p>
              </div>
            )}

            {/* Leitura Sequencial [Número, Cor] */}
            {strategies.numberColorSequenceInsight && (
              <div className="rounded-lg border border-blue-500/35 bg-blue-500/10 px-4 py-2 text-xs text-blue-200">
                <strong>Leitura [Número, Cor]:</strong> {strategies.numberColorSequenceInsight}
              </div>
            )}

            {strategies.flipHandAlert && (
              <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
                <span>{strategies.flipHandAlert}</span>
              </div>
            )}

            {/* Checklist dos 6 Critérios de Aprovação + Estradas Derivadas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px]">
              {strategies.entryGateChecks.map((gate) => (
                <div
                  key={gate.id}
                  className={`rounded-lg border px-3 py-2 flex items-start gap-2 ${
                    gate.passed
                      ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-200'
                      : 'border-slate-800 bg-[#0B0F17] text-slate-300'
                  }`}
                >
                  {gate.passed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-red-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-100 truncate">{gate.label}</div>
                    <div className="font-mono text-[10px] text-slate-400 truncate">
                      {gate.detail}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums">
                <span className="font-sans font-semibold text-slate-200">Estradas Derivadas:</span>
                <span
                  className={
                    derivedRoads.lastBigEye === 'ESTAVEL'
                      ? 'text-red-300'
                      : derivedRoads.lastBigEye === 'CAOTICO'
                      ? 'text-blue-300'
                      : 'text-slate-500'
                  }
                >
                  Olho Grande: {derivedRoads.lastBigEye ?? '—'}
                </span>
                <span
                  className={
                    derivedRoads.lastSmallRoad === 'ESTAVEL'
                      ? 'text-red-300'
                      : derivedRoads.lastSmallRoad === 'CAOTICO'
                      ? 'text-blue-300'
                      : 'text-slate-500'
                  }
                >
                  Estrada Peq.: {derivedRoads.lastSmallRoad ?? '—'}
                </span>
                <span
                  className={
                    derivedRoads.lastCockroach === 'ESTAVEL'
                      ? 'text-red-300'
                      : derivedRoads.lastCockroach === 'CAOTICO'
                      ? 'text-blue-300'
                      : 'text-slate-500'
                  }
                >
                  Barata: {derivedRoads.lastCockroach ?? '—'}
                </span>
                <span className="text-slate-400">
                  Estabilidade {derivedRoads.stabilityPct.toFixed(0)}% · Caos{' '}
                  {(derivedRoads.choppyIndex * 100).toFixed(0)}%
                </span>
              </div>
              {derivedRoads.mirrorInsight && (
                <span className="text-[11px] text-amber-300 font-medium">
                  {derivedRoads.mirrorInsight}
                </span>
              )}
            </div>

            {strategies.blockedReason && (
              <div className="rounded-lg border border-red-500/45 bg-red-500/10 px-4 py-2.5 text-xs text-red-200 flex items-center gap-2">
                <Ban className="h-4 w-4 shrink-0 text-red-400" />
                <span>
                  <strong>Filtro de Segurança:</strong> {strategies.blockedReason}
                </span>
              </div>
            )}

            {/* ALERTA DE SURF (MESMA COR SEGUIDA) */}
            <div
              className={`rounded-lg border px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                streaks.surf.status === 'BLOQUEADO_6_MAIS'
                  ? 'border-red-500/50 bg-red-500/15 text-red-200'
                  : streaks.surf.status === 'PAUSA_EMPATE'
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                  : streaks.surf.status === 'SURF_ATIVO'
                  ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-200'
                  : streaks.surf.status === 'INICIO_SURF'
                  ? 'border-blue-500/45 bg-blue-500/10 text-blue-200'
                  : streaks.surf.status === 'RISCO_QUEBRA'
                  ? 'border-amber-500/45 bg-amber-500/10 text-amber-200'
                  : 'border-slate-800 bg-[#0B0F17] text-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                <Flame className="h-4 w-4 shrink-0 text-amber-300" />
                <span>
                  <strong className="uppercase">
                    {streaks.surf.status === 'BLOQUEADO_6_MAIS'
                      ? 'Surf Bloqueado (6+)'
                      : streaks.surf.status === 'PAUSA_EMPATE'
                      ? 'Pausa Obrigatória (Empate)'
                      : streaks.surf.status === 'SURF_ATIVO'
                      ? 'Surf Ativo'
                      : streaks.surf.status === 'INICIO_SURF'
                      ? 'Possível Início de Surf'
                      : streaks.surf.status === 'RISCO_QUEBRA'
                      ? 'Risco de Quebra de Surf'
                      : 'Monitor de Surf'}
                    :
                  </strong>{' '}
                  {streaks.surf.summary}
                </span>
              </div>
              {streaks.surf.sampleCount > 0 && (
                <div className="font-mono tabular-nums text-[11px] shrink-0">
                  Cont: {streaks.surf.continuationProbPct.toFixed(0)}% · Quebra:{' '}
                  {streaks.surf.breakProbPct.toFixed(0)}% (n={streaks.surf.sampleCount})
                </div>
              )}
            </div>

            {/* Raciocínio Estratégico Tipo Xadrez (Avaliação Multi-Cenário) */}
            {strategies.chessScenarios.length > 0 && (
              <div className="space-y-2 border-t border-slate-800/80 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-200">
                    Avaliação Multi-Cenário (Estilo Xadrez — Risco vs Retorno)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Comparação realista de todas as ações possíveis sem assumir certeza
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px] font-mono tabular-nums">
                  {strategies.chessScenarios.map((sc) => {
                    const isBest = sc.action === strategies.recommendedBet;
                    return (
                      <div
                        key={sc.action}
                        className={`rounded-lg border p-2.5 space-y-1 ${
                          isBest
                            ? 'border-emerald-500/60 bg-emerald-950/25'
                            : 'border-slate-800 bg-[#0B0F17]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 font-sans font-bold text-slate-100">
                          <span className="truncate">{sc.actionLabel}</span>
                          <span
                            className={
                              sc.lookaheadScore >= 0 ? 'text-emerald-400' : 'text-red-400'
                            }
                          >
                            {sc.lookaheadScore >= 0 ? '+' : ''}
                            {sc.lookaheadScore.toFixed(0)}
                          </span>
                        </div>
                        <div className="text-slate-300">
                          Cob: {sc.winCoverProbPct.toFixed(1)}% · EV:{' '}
                          {sc.expectedValuePct >= 0 ? '+' : ''}
                          {sc.expectedValuePct.toFixed(1)}%
                        </div>
                        <div className="font-sans text-[10px] text-slate-400 line-clamp-2">
                          {sc.note}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Motivos e Nota Matemática */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs border-t border-slate-800/80 pt-3">
              <div className="space-y-1">
                <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  <span>Por que esta aposta foi escolhida</span>
                </div>
                <ul className="space-y-0.5 text-slate-300 list-disc pl-4">
                  {strategies.reasons.map((r, idx) => (
                    <li key={idx}>{r}</li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-col justify-between gap-2 text-slate-400">
                <div>
                  Padrão atual na cauda:{' '}
                  <strong className="text-slate-200">{patterns.activePatternSummary}</strong> ·
                  Último Amarelo (Empate):{' '}
                  <strong className="font-mono text-amber-300 tabular-nums">
                    {ties.totalTies > 0 ? `há ${ties.roundsSinceLastTie} jogadas` : 'nenhum'}
                  </strong>
                </div>
                <div className="text-[11px] text-slate-500">
                  Importante: os lançamentos de dados do Bac Bo são independentes; identificação de padrões organiza a gestão de risco, não garante probabilidade maior na jogada seguinte.
                </div>
              </div>
            </div>
          </section>

          {/* PAINEL COMPACTO DE GESTÃO DE BANCA, GALE, CURVA DA SESSÃO & PROTEÇÃO 10% */}
          <section className="rounded-xl border border-slate-800 bg-[#131924] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-sans font-semibold text-slate-100">
                  <Wallet className="h-4 w-4 text-emerald-400" />
                  <span>Banca &amp; Proteção:</span>
                </span>
                <span className="text-slate-300">
                  Atual:{' '}
                  <strong className="text-slate-100">{bankrollConfig.bancaAtual.toFixed(2)}</strong>
                </span>
                <span
                  className={
                    bankrollPlan.lucroSessao >= 0 ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'
                  }
                >
                  Sessão: {bankrollPlan.lucroSessao >= 0 ? '+' : ''}
                  {bankrollPlan.lucroSessao.toFixed(2)} ({bankrollPlan.lucroSessaoPct.toFixed(1)}%)
                </span>
                <span
                  className={
                    bankrollPlan.galeStep > 0 ? 'text-amber-300 font-bold' : 'text-slate-300'
                  }
                >
                  Gale: G{bankrollPlan.galeStep} ({bankrollPlan.galeMultiplier}×)
                </span>
                <span className="text-amber-300">
                  Stop Green: {bankrollConfig.stopGreenPct}% ({bankrollPlan.metaStopGreenValor.toFixed(0)})
                </span>
                <span
                  className={
                    bankrollPlan.status === 'STOP_LOSS'
                      ? 'text-red-400 font-bold'
                      : bankrollPlan.status === 'MODO_GORDURA'
                      ? 'text-amber-300 font-bold'
                      : bankrollPlan.status === 'STOP_GREEN_META'
                      ? 'text-emerald-400 font-bold'
                      : 'text-slate-300'
                  }
                >
                  Estado:{' '}
                  {bankrollPlan.status === 'STOP_GREEN_META'
                    ? 'META BATIDA'
                    : bankrollPlan.status === 'MODO_GORDURA'
                    ? 'MODO GORDURA (50%)'
                    : bankrollPlan.status === 'STOP_LOSS'
                    ? 'STOP LOSS ATINGIDO'
                    : 'OPERANDO'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {bankrollPlan.galeStep > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeBankrollConfig({
                        ...bankrollConfig,
                        galeStep: 0,
                      })
                    }
                    className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                  >
                    Voltar p/ G0
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onChangeBankrollConfig({
                      ...bankrollConfig,
                      operandoGordura: !bankrollConfig.operandoGordura,
                    })
                  }
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    bankrollConfig.operandoGordura
                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-[#0B0F17] text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {bankrollConfig.operandoGordura ? 'Gordura ON (50%)' : 'Modo Gordura'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowBankrollPanel((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <span>Configurar Banca &amp; Corte</span>
                  {showBankrollPanel ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            {equityCurvePoints.length >= 2 && (() => {
              const vals = [...equityCurvePoints, bankrollPlan.metaStopGreenValor, bankrollPlan.limiteStopLossValor];
              const minVal = Math.min(...vals) * 0.995;
              const maxVal = Math.max(...vals) * 1.005;
              const span = Math.max(1, maxVal - minVal);
              const w = 640;
              const h = 64;
              const toY = (v: number) => h - 6 - ((v - minVal) / span) * (h - 12);
              const coords = equityCurvePoints.map((v, i) => {
                const x = (i / Math.max(1, equityCurvePoints.length - 1)) * (w - 16) + 8;
                const y = toY(v);
                return `${x.toFixed(1)},${y.toFixed(1)}`;
              });
              const greenY = toY(bankrollPlan.metaStopGreenValor);
              const lossY = toY(bankrollPlan.limiteStopLossValor);
              const positive = bankrollConfig.bancaAtual >= bankrollConfig.bancaInicial;
              return (
                <div className="border-t border-slate-800/80 pt-2.5">
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-1">
                    <span>Curva da Banca na Sessão ({equityCurvePoints.length - 1} movimentação/ões)</span>
                    <span className="tabular-nums">
                      Stop Loss: {bankrollPlan.limiteStopLossValor.toFixed(0)} · Stop Green:{' '}
                      {bankrollPlan.metaStopGreenValor.toFixed(0)}
                    </span>
                  </div>
                  <svg
                    viewBox={`0 0 ${w} ${h}`}
                    className="w-full h-14 rounded-md bg-[#0B0F17] border border-slate-800/80"
                    preserveAspectRatio="none"
                  >
                    <line
                      x1="0"
                      y1={greenY}
                      x2={w}
                      y2={greenY}
                      stroke="#10B981"
                      strokeOpacity="0.35"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    <line
                      x1="0"
                      y1={lossY}
                      x2={w}
                      y2={lossY}
                      stroke="#EF4444"
                      strokeOpacity="0.35"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    <polyline
                      fill="none"
                      stroke={positive ? '#10B981' : '#EF4444'}
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={coords.join(' ')}
                    />
                  </svg>
                </div>
              );
            })()}

            {showBankrollPanel && (
              <div className="border-t border-slate-800 pt-3 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Banca Inicial</label>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      value={bankrollConfig.bancaInicial}
                      onChange={(e) => {
                        const v = Math.max(1, Number(e.target.value) || 1);
                        onChangeBankrollConfig({ ...bankrollConfig, bancaInicial: v });
                      }}
                      className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1.5 font-mono text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Banca Atual</label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={bankrollConfig.bancaAtual}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0);
                        onChangeBankrollConfig({ ...bankrollConfig, bancaAtual: v });
                      }}
                      className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1.5 font-mono text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Stake Cor (1–5%)</label>
                    <input
                      type="number"
                      min={0.5}
                      max={10}
                      step={0.5}
                      value={bankrollConfig.stakePct}
                      onChange={(e) =>
                        onChangeBankrollConfig({
                          ...bankrollConfig,
                          stakePct: Math.min(10, Math.max(0.5, Number(e.target.value) || 1)),
                        })
                      }
                      className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1.5 font-mono text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Empate (% Cor)</label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      step={1}
                      value={bankrollConfig.tieProtectionPct}
                      onChange={(e) =>
                        onChangeBankrollConfig({
                          ...bankrollConfig,
                          tieProtectionPct: Math.min(30, Math.max(0, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1.5 font-mono text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Corte Mín. (%)</label>
                    <input
                      type="number"
                      min={45}
                      max={85}
                      step={1}
                      value={bankrollConfig.corteMinimoPct}
                      onChange={(e) =>
                        onChangeBankrollConfig({
                          ...bankrollConfig,
                          corteMinimoPct: Math.min(85, Math.max(45, Number(e.target.value) || 58)),
                        })
                      }
                      className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1.5 font-mono text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Stop Green (%)</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      step={0.5}
                      value={bankrollConfig.stopGreenPct}
                      onChange={(e) =>
                        onChangeBankrollConfig({
                          ...bankrollConfig,
                          stopGreenPct: Math.min(30, Math.max(1, Number(e.target.value) || 5)),
                        })
                      }
                      className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1.5 font-mono text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Stop Loss (%)</label>
                    <input
                      type="number"
                      min={5}
                      max={50}
                      step={1}
                      value={bankrollConfig.stopLossPct}
                      onChange={(e) =>
                        onChangeBankrollConfig({
                          ...bankrollConfig,
                          stopLossPct: Math.min(50, Math.max(5, Number(e.target.value) || 15)),
                        })
                      }
                      className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1.5 font-mono text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Gale Máx.</label>
                    <select
                      value={bankrollConfig.maxGale}
                      onChange={(e) =>
                        onChangeBankrollConfig({
                          ...bankrollConfig,
                          maxGale: Number(e.target.value) as 0 | 1 | 2,
                        })
                      }
                      className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1.5 font-mono text-slate-100"
                    >
                      <option value={0}>G0 (Tiro Seco)</option>
                      <option value={1}>G1 (Máx 1 Gale)</option>
                      <option value={2}>G2 (Máx 2 Gales)</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                  <span>
                    Multiplicadores Empate: 6/7/8 → 4× · 5/9 → 6× · 4/10 → 10× · 3/11 → 25× · 2/12 → 88× (+90% devolução na cor)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeBankrollConfig({
                        ...bankrollConfig,
                        bancaInicial: bankrollConfig.bancaAtual,
                        operandoGordura: false,
                      })
                    }
                    className="text-amber-300 underline cursor-pointer"
                  >
                    Fixar Banca Atual como Nova Inicial
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* BARRA DAS 5 ÚLTIMAS PARTIDAS (CERTO / ERRADO) */}
          <section className="rounded-xl border border-slate-800 bg-[#131924] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Últimas 5 Jogadas (Aposta Recorrente) — Certo / Errado
                </h2>
                <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                  Recorrente: <strong className="text-sky-300">{statistics.recurrentMetrics.winRatePct.toFixed(1)}%</strong> · Master:{' '}
                  <strong className="text-emerald-300">{statistics.masterMetrics.winRatePct.toFixed(1)}%</strong>
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {statistics.last5Evaluations.filter((e) => e.hit).length}/
                {statistics.last5Evaluations.length} certas nas últimas 5 avaliadas
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {last5Slots.map((ev, idx) => {
                if (!ev) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="rounded-lg border border-dashed border-slate-800 bg-[#0B0F17] p-3 text-center text-xs text-slate-500 flex flex-col justify-center min-h-[76px]"
                    >
                      <span>Partida {idx + 1}</span>
                      <span className="text-[11px] mt-0.5">Aguardando entrada</span>
                    </div>
                  );
                }
                return (
                  <div
                    key={`${ev.roundNumber}-${idx}`}
                    className={`rounded-lg border p-3 flex flex-col justify-between gap-1.5 min-h-[76px] ${
                      ev.hit
                        ? 'border-emerald-500/45 bg-emerald-950/20'
                        : 'border-red-500/45 bg-red-950/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums">
                      <span className="text-slate-400">#{ev.roundNumber}</span>
                      <span
                        className={`inline-flex items-center gap-1 font-bold ${
                          ev.hit ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {ev.hit ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        <span>{ev.hit ? 'CERTO' : 'ERRADO'}</span>
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      Prev: {ev.predictedLabel}
                    </div>
                    <div className="text-[11px] text-slate-300 font-mono">
                      Saiu: <strong>{ev.actualLabel}</strong>
                      {ev.tieCovered ? ' (Coberto)' : ''}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* PERCENTUAIS DE ACERTO E ERRO POR COR + DUPLAS */}
          <section className="rounded-xl border border-slate-800 bg-[#131924] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-100">
                Percentuais de Acerto e Erro por Cor
              </h2>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                Frequência na mesa — Azul {probabilities.observed.player.toFixed(1)}% · Vermelho{' '}
                {probabilities.observed.banker.toFixed(1)}% · Amarelo{' '}
                {probabilities.observed.tie.toFixed(1)}%
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                {
                  key: 'P',
                  title: 'Azul (Jogador)',
                  stat: statistics.byOption.P,
                  border: 'border-blue-500/35',
                  accent: 'text-blue-400',
                  bar: 'bg-blue-500',
                },
                {
                  key: 'B',
                  title: 'Vermelho (Banca)',
                  stat: statistics.byOption.B,
                  border: 'border-red-500/35',
                  accent: 'text-red-400',
                  bar: 'bg-red-500',
                },
                {
                  key: 'T',
                  title: 'Amarelo (Empate)',
                  stat: statistics.byOption.T,
                  border: 'border-amber-500/35',
                  accent: 'text-amber-300',
                  bar: 'bg-amber-400',
                },
                {
                  key: 'PT',
                  title: 'Dupla: Azul + Amarelo',
                  stat: statistics.byBetOption.PT,
                  border: 'border-blue-400/30',
                  accent: 'text-blue-300',
                  bar: 'bg-blue-400',
                },
                {
                  key: 'BT',
                  title: 'Dupla: Vermelho + Amarelo',
                  stat: statistics.byBetOption.BT,
                  border: 'border-red-400/30',
                  accent: 'text-red-300',
                  bar: 'bg-red-400',
                },
              ].map((card) => (
                <div
                  key={card.key}
                  className={`rounded-lg border ${card.border} bg-[#0B0F17] p-3.5 space-y-2`}
                >
                  <div className={`text-xs font-bold ${card.accent}`}>{card.title}</div>
                  <div className="flex items-baseline justify-between font-mono tabular-nums text-xs">
                    <span className="text-emerald-400 font-bold">
                      Acerto: {card.stat.hitRatePct.toFixed(1)}%
                    </span>
                    <span className="text-red-400 font-bold">
                      Erro: {card.stat.errorRatePct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full ${card.bar}`}
                      style={{ width: `${Math.min(100, card.stat.hitRatePct)}%` }}
                    />
                  </div>
                  <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {card.stat.hits} certas · {card.stat.misses} erradas ({card.stat.suggestions}{' '}
                    entradas)
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* MARCAÇÃO RÁPIDA DE JOGADAS + GRELHA BEAD PLATE */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#131924] p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Registar Resultado [NÚMERO 2–12] → [COR]
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    1º marque a soma (2 a 12) · 2º toque na cor para alimentar a grelha numérica e a memória global.
                  </p>
                </div>
                <span
                  className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
                    roundCycle.phase === 'BETTING_WINDOW'
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : roundCycle.phase === 'ROLLING'
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                      : 'border-slate-700 bg-[#0B0F17] text-slate-300'
                  }`}
                >
                  {roundCycle.label}
                </span>
              </div>

              {/* PASSO 1: SELETOR NUMÉRICO 2 A 12 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span>1. Número da Rodada (2–12):</span>
                  {selectedWinningNum !== null ? (
                    <button
                      type="button"
                      onClick={() => setSelectedWinningNum(null)}
                      className="text-amber-300 underline cursor-pointer"
                    >
                      Selecionado: {selectedWinningNum} (limpar)
                    </button>
                  ) : (
                    <span>Opcional — toque para incluir</span>
                  )}
                </div>
                <div className="grid grid-cols-6 sm:grid-cols-11 gap-1.5">
                  {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => {
                    const active = selectedWinningNum === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setSelectedWinningNum(active ? null : n)}
                        className={`rounded-md border py-2 font-mono text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'border-amber-400 bg-amber-400 text-slate-950'
                            : 'border-slate-700 bg-[#0B0F17] text-slate-200 hover:border-slate-500 hover:bg-slate-800'
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* PASSO 2: COR DA RODADA + CONTROLO DE APOSTA REAL */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono text-slate-400">2. Cor Vencedora:</span>
                  <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={countAsPlacedBet && strategies.recommendedBet !== 'NONE'}
                      disabled={strategies.recommendedBet === 'NONE'}
                      onChange={(e) => setCountAsPlacedBet(e.target.checked)}
                      className="accent-emerald-500 h-3.5 w-3.5"
                    />
                    <span>
                      {strategies.recommendedBet === 'NONE'
                        ? 'Sem entrada sugerida (só registo)'
                        : 'Contar como aposta efetiva nesta rodada'}
                    </span>
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleQuickOutcome('P')}
                    className="rounded-lg border border-blue-400/60 bg-blue-600 py-3.5 text-xs sm:text-sm font-bold text-white hover:bg-blue-500 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>+ AZUL{selectedWinningNum !== null ? ` (${selectedWinningNum})` : ''}</span>
                    <kbd className="hidden sm:inline rounded bg-blue-900/60 px-1.5 py-0.5 font-mono text-[10px] text-blue-100">
                      1
                    </kbd>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickOutcome('T')}
                    className="rounded-lg border border-amber-400/60 bg-amber-600 py-3.5 text-xs sm:text-sm font-bold text-white hover:bg-amber-500 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>+ AMARELO{selectedWinningNum !== null ? ` (${selectedWinningNum})` : ''}</span>
                    <kbd className="hidden sm:inline rounded bg-amber-900/60 px-1.5 py-0.5 font-mono text-[10px] text-amber-100">
                      2
                    </kbd>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickOutcome('B')}
                    className="rounded-lg border border-red-400/60 bg-[#B91C1C] py-3.5 text-xs sm:text-sm font-bold text-white hover:bg-red-600 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>+ VERMELHO{selectedWinningNum !== null ? ` (${selectedWinningNum})` : ''}</span>
                    <kbd className="hidden sm:inline rounded bg-red-950/60 px-1.5 py-0.5 font-mono text-[10px] text-red-100">
                      3
                    </kbd>
                  </button>
                </div>
              </div>

              {/* COMANDO RÁPIDO TEXTO EX: "8 AZUL" */}
              <form onSubmit={handleQuickCommandSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={quickCommandInput}
                  onChange={(e) => setQuickCommandInput(e.target.value)}
                  placeholder='Comando rápido: "8 AZUL", "10 VERMELHO", "7 EMPATE"'
                  className="flex-1 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700 cursor-pointer shrink-0"
                >
                  Registar
                </button>
              </form>
              {inputError && <p className="text-xs text-red-400">{inputError}</p>}

              {onChangeBacBoScanMode && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3 text-xs">
                  <span className="text-slate-400">Leitura OCR APK:</span>
                  <div className="inline-flex rounded-lg border border-slate-800 bg-[#0B0F17] p-0.5">
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'blocks', label: 'Dados' },
                        { id: 'bead_plate', label: 'Grelha' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onChangeBacBoScanMode(m.id)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                          bacboScanMode === m.id
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowTotalsForm((v) => !v)}
                className="w-full flex items-center justify-between rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-300 hover:text-slate-100 cursor-pointer"
              >
                <span>Informar totais / valores dos dados (opcional)</span>
                {showTotalsForm ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showTotalsForm && (
                <form onSubmit={handleTotalsSubmit} className="space-y-3 border-t border-slate-800 pt-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-blue-300 mb-1">
                        Total Azul (2–12)
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={12}
                        value={pTotalInput}
                        onChange={(e) => setPTotalInput(e.target.value)}
                        placeholder="Ex: 9"
                        className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-red-300 mb-1">
                        Total Vermelho (2–12)
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={12}
                        value={bTotalInput}
                        onChange={(e) => setBTotalInput(e.target.value)}
                        placeholder="Ex: 7"
                        className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-red-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400 shrink-0">Dados Azul:</span>
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={pDice1}
                        onChange={(e) => setPDice1(e.target.value)}
                        placeholder="D1"
                        className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
                      />
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={pDice2}
                        onChange={(e) => setPDice2(e.target.value)}
                        placeholder="D2"
                        className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400 shrink-0">Dados Verm:</span>
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={bDice1}
                        onChange={(e) => setBDice1(e.target.value)}
                        placeholder="D1"
                        className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
                      />
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={bDice2}
                        onChange={(e) => setBDice2(e.target.value)}
                        placeholder="D2"
                        className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
                      />
                    </div>
                  </div>
                  {inputError && <p className="text-xs text-red-400">{inputError}</p>}
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Registar com Totais</span>
                  </button>
                </form>
              )}
            </div>

            <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#131924] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-base font-semibold text-slate-100">
                    Grelha da Mesa
                  </h2>
                  <div className="inline-flex rounded-lg border border-slate-800 bg-[#0B0F17] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setGridViewMode('bead')}
                      className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                        gridViewMode === 'bead'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Bead Plate (6L)
                    </button>
                    <button
                      type="button"
                      onClick={() => setGridViewMode('roads')}
                      className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                        gridViewMode === 'roads'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Big Road + Derivadas
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                  <span className="text-emerald-400">✓ {statistics.overall.hits}</span>
                  <span className="text-red-400">✕ {statistics.overall.misses}</span>
                  <span className="text-slate-400">({rounds.length} jogadas)</span>
                </div>
              </div>

              {rounds.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400 space-y-3">
                  <p>
                    Mesa vazia. Carregue o print dos resultados anteriores para iniciar com o histórico lido ou registe o primeiro resultado.
                  </p>
                  <button
                    type="button"
                    onClick={() => onTogglePreloadPanel(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Carregar Print dos Resultados</span>
                  </button>
                </div>
              ) : gridViewMode === 'roads' ? (
                <RoadScoreboard derivedRoads={derivedRoads} compact />
              ) : (
                <div className="overflow-x-auto pb-1">
                  <div className="inline-flex gap-1.5">
                    {beadColumns.map((colCells, colIdx) => (
                      <div key={colIdx} className="grid grid-rows-6 gap-1.5">
                        {Array.from({ length: BEAD_PLATE_ROWS }, (_, rowIdx) => {
                          const cell = colCells?.[rowIdx];
                          if (!cell) {
                            return (
                              <span
                                key={rowIdx}
                                className="h-7 w-7 rounded-full border border-slate-800/70 bg-[#0B0F17]"
                              />
                            );
                          }
                          const st = outcomeStyle(cell.outcome);
                          const rec = roundById.get(cell.recordId);
                          const pred = rec?.predictionBefore;
                          const predBet = pred?.recommendedBet ?? pred?.suggestion ?? 'NONE';
                          const evaluated = predBet !== 'NONE';
                          const isHit = evaluated
                            ? predBet === 'PT'
                              ? cell.outcome === 'P' || cell.outcome === 'T'
                              : predBet === 'BT'
                              ? cell.outcome === 'B' || cell.outcome === 'T'
                              : predBet === cell.outcome
                            : null;
                          const scoreTxt =
                            rec && rec.playerTotal !== null && rec.bankerTotal !== null
                              ? ` ${rec.playerTotal}×${rec.bankerTotal}`
                              : cell.winningTotal
                              ? ` (${cell.winningTotal})`
                              : '';
                          return (
                            <span
                              key={cell.recordId}
                              title={`#${cell.roundNumber} · ${formatOutcomeShort(cell.outcome)}${scoreTxt}${
                                isHit !== null
                                  ? ` · Sugerido: ${formatBetOptionShort(predBet)} (${
                                      isHit ? 'CERTO' : 'ERRADO'
                                    })`
                                  : ''
                              }`}
                              className={`relative inline-flex h-7 w-7 items-center justify-center rounded-full border font-mono text-[11px] font-bold text-white tabular-nums ${st.bg}`}
                            >
                              {cell.winningTotal ?? cell.outcome}
                              {isHit !== null && (
                                <span
                                  className={`absolute -top-1 -right-1 inline-flex h-3 w-3 items-center justify-center rounded-full text-[8px] font-black leading-none ring-1 ring-[#131924] ${
                                    isHit
                                      ? 'bg-emerald-400 text-slate-950'
                                      : 'bg-slate-950 text-red-400 border border-red-400'
                                  }`}
                                >
                                  {isHit ? '✓' : '✕'}
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2.5 text-[11px] font-mono text-slate-400 tabular-nums">
                <div>
                  Últimos:{' '}
                  {rounds.length > 0
                    ? rounds
                        .slice(-10)
                        .reverse()
                        .map((r) => `${formatOutcomeShort(r.outcome)}${r.winningTotal ? `(${r.winningTotal})` : ''}`)
                        .join(' · ')
                    : 'Nenhum'}
                </div>
                <div>
                  Atalhos: 1 Az · 2 Am · 3 Vm · OCR: {scanDebug.lastReadTime}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECÇÃO 2: PADRÕES, ESTRADAS DERIVADAS, SURF E EMPATES */}
      {activeTab === 'patterns' && (
        <div className="space-y-5">
          {/* Big Road & Estradas Derivadas (Olho Grande, Estrada Pequena, Barata & Espelho) */}
          <section className="rounded-xl border border-slate-800 bg-[#131924] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                <Layers className="h-4 w-4 text-amber-300" />
                <span>Big Road &amp; Estradas Derivadas (Olho Grande, Pequena, Barata &amp; Espelho)</span>
              </h2>
              <span className="font-mono text-xs text-slate-300 tabular-nums">
                {derivedRoads.bigRoadColumns.length} colunas · Estabilidade{' '}
                {derivedRoads.stabilityPct.toFixed(0)}% · Caos{' '}
                {(derivedRoads.choppyIndex * 100).toFixed(0)}%
              </span>
            </div>

            <p className="text-xs text-slate-300">{derivedRoads.summary}</p>

            {derivedRoads.bigRoadColumns.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 p-5 text-center text-xs text-slate-400">
                Registe ou carregue jogadas na Mesa ao Vivo para visualizar a Big Road e as 3 Estradas Derivadas.
              </div>
            ) : (
              <RoadScoreboard derivedRoads={derivedRoads} />
            )}
          </section>

          {/* Distribuição Numérica 2-12 & Multiplicadores Empate (4x..88x) */}
          <section className="rounded-xl border border-slate-800 bg-[#131924] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-blue-400" />
                <span>Distribuição de Somas (2–12) &amp; Multiplicadores de Empate</span>
              </h2>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {statistics.totalsDistribution.reduce((a, b) => a + b.count, 0)} jogadas com soma registada
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-6 lg:grid-cols-11 gap-2 font-mono text-xs tabular-nums">
              {statistics.totalsDistribution.map((row) => (
                <div
                  key={row.total}
                  className="rounded-lg border border-slate-800 bg-[#0B0F17] p-2.5 flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-100">{row.total}</span>
                    <span className="text-[10px] font-bold text-amber-300">
                      {row.tieMultiplier}×
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-500"
                      style={{ width: `${Math.min(100, row.observedPct * 3.5)}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-slate-300">
                    {row.count}× ({row.observedPct.toFixed(1)}%)
                  </div>
                  <div className="text-[9px] text-slate-500">
                    Az:{row.winsP} Vm:{row.winsB} Am:{row.ties}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Surf e Corridas */}
          <section className="rounded-xl border border-slate-800 bg-[#131924] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-400" />
                <span>Detector de Surf (Mesma Cor Seguida) e Corridas</span>
              </h2>
              <span className="font-mono text-xs text-amber-300">
                {streaks.surf.summary}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(['P', 'B', 'T'] as BacBoOutcome[]).map((side) => {
                const s = streaks.bySide[side];
                const st = outcomeStyle(side);
                return (
                  <div
                    key={side}
                    className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-sm font-bold ${st.text}`}>{s.label}</span>
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        Máx: {s.maxHistoricalStreak}x · Atual: {s.currentStreak}x
                      </span>
                    </div>
                    <div className="divide-y divide-slate-800/70 text-xs">
                      {s.byLength.map((b) => (
                        <div
                          key={b.label}
                          className="py-1.5 flex items-center justify-between gap-2"
                        >
                          <span className="font-mono text-slate-300">{b.label}</span>
                          <span className="font-mono text-slate-400 tabular-nums">
                            {b.occurrences}x ({b.endedCount} fim)
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            Az:{b.followedBy.P} Vm:{b.followedBy.B} Am:{b.followedBy.T}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Padrões de Repetição & Blocos Descobertos */}
          <section className="rounded-xl border border-slate-800 bg-[#131924] p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Layers className="h-4 w-4 text-blue-400" />
              <span>Padrões de Repetição, Ping-Pong e Blocos Descobertos</span>
            </h2>
            {patterns.discoveredPatterns.length === 0 ? (
              <p className="text-xs text-slate-400">
                Carregue ou registe pelo menos 4 jogadas para identificar repetições e blocos.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3 font-medium">Padrão</th>
                      <th className="py-2 px-3 font-medium">Sequência</th>
                      <th className="py-2 px-3 font-medium text-right">Vezes</th>
                      <th className="py-2 px-3 font-medium text-right">% Freq.</th>
                      <th className="py-2 px-3 font-medium">Próximo Mais Frequente</th>
                      <th className="py-2 pl-3 font-medium text-right">Confiança</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {patterns.discoveredPatterns.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 pr-3 font-medium text-slate-200">{p.name}</td>
                        <td className="py-2 px-3 font-mono text-amber-300">{p.sequence}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {p.occurrences}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {p.repeatRatePct.toFixed(1)}%
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-300">
                          {p.sampleSufficient && p.mostFrequentNext
                            ? `${formatOutcomeShort(p.mostFrequentNext)} (Az:${p.nextCounts.P} Vm:${p.nextCounts.B} Am:${p.nextCounts.T})`
                            : 'Amostra em recolha'}
                        </td>
                        <td className="py-2 pl-3 text-right font-mono text-slate-300">
                          {p.confidenceLabel}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Módulo de Empates (Amarelo) */}
          <section className="rounded-xl border border-slate-800 bg-[#131924] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                <Activity className="h-4 w-4 text-amber-300" />
                <span>Análise de Empate — Amarelo (Geral e Cobertura Dupla)</span>
              </h2>
              <span className="font-mono text-xs text-amber-300 tabular-nums">
                Referência teórica (2d6 vs 2d6): {ties.theoreticalTieRatePct.toFixed(2)}%
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400">Sem Amarelo há</div>
                <div className="mt-1 font-mono text-lg font-bold text-amber-300 tabular-nums">
                  {ties.roundsSinceLastTie} jog.
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400">Taxa Observada</div>
                <div className="mt-1 font-mono text-lg font-bold text-slate-100 tabular-nums">
                  {ties.observedTieRatePct.toFixed(1)}% ({ties.totalTies}/{ties.totalRounds})
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400">Intervalo Médio / Máx</div>
                <div className="mt-1 font-mono text-lg font-bold text-slate-100 tabular-nums">
                  {ties.meanInterval !== null ? ties.meanInterval.toFixed(1) : '—'} / {ties.maxInterval}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400">Últimas 50 / 100</div>
                <div className="mt-1 font-mono text-sm font-bold text-slate-100 tabular-nums">
                  {ties.last50TiePct.toFixed(1)}% / {ties.last100TiePct.toFixed(1)}%
                </div>
              </div>
            </div>

            {ties.alerts.length > 0 && (
              <div className="space-y-2">
                {ties.alerts.map((a) => (
                  <div
                    key={a.code}
                    className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 flex items-start gap-2"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
                    <div>
                      <div className="font-bold">{a.title}</div>
                      <div className="text-amber-100/80">{a.description}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SECÇÃO 3: ESTRATÉGIAS ADAPTATIVAS, APRENDIZAGEM E HISTÓRICO */}
      {activeTab === 'learning' && (
        <div className="space-y-5">
          {/* MEMÓRIA CONTÍNUA GLOBAL & EXPORTAÇÃO 1 MENSAGEM IA */}
          <section className="rounded-xl border border-blue-500/35 bg-[#131924] p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Memória Contínua Entre Sessões &amp; Exportação IA (1 Mensagem)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Mesmo ao clicar em Zerar Sessão (0%), todas as frequências e transições [Número, Cor] ficam guardadas para calibrar as próximas sessões.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyOneMessageIa}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer shrink-0"
                >
                  {copiedPromptMsg ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedPromptMsg ? 'Resumo IA Copiado!' : 'Copiar Resumo IA (1 Mensagem)'}
                  </span>
                </button>

                {!confirmClearMemory ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearMemory(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs font-medium text-slate-300 hover:border-red-500/50 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Limpar Memória Global</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onClearPersistentMemory();
                        setConfirmClearMemory(false);
                      }}
                      className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer"
                    >
                      Confirmar Apagar Memória
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearMemory(false)}
                      className="rounded-lg border border-slate-700 px-2.5 py-2 text-xs text-slate-300 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400 font-sans">Jogadas Aprendidas</div>
                <div className="mt-1 text-lg font-bold text-slate-100">
                  {persistentMemory.totalLearnedRounds}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400 font-sans">Sessões Acumuladas</div>
                <div className="mt-1 text-lg font-bold text-blue-300">
                  {persistentMemory.sessionsCount}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400 font-sans">Histórico Global (Az/Vm)</div>
                <div className="mt-1 text-sm font-bold text-slate-100">
                  <span className="text-blue-400">{persistentMemory.outcomeCounts.P}</span> /{' '}
                  <span className="text-red-400">{persistentMemory.outcomeCounts.B}</span>
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400 font-sans">Empates Globais</div>
                <div className="mt-1 text-lg font-bold text-amber-300">
                  {persistentMemory.outcomeCounts.T}
                </div>
              </div>
            </div>

            {topLearnedTransitions.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300">
                  Transições [Número, Cor] Mais Frequentes na Memória Global:
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono tabular-nums">
                  {topLearnedTransitions.map((tr) => (
                    <div
                      key={tr.key}
                      className="rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-slate-200 font-bold">{tr.label}</span>
                      <span className="text-emerald-300">
                        → {formatOutcomeShort(tr.bestOutcome)} ({tr.bestPct}% · n={tr.total})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Ranking Online de Estratégias (Aprende a cada jogada) */}
          <section className="rounded-xl border border-slate-800 bg-[#131924] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Estratégias com Aprendizagem Online (Peso Atualizado a Cada Jogada)
                </h2>
                <p className="text-xs text-slate-400">
                  Estratégias que estão a acertar nesta mesa ganham peso até 2.20× automaticamente; as que falham descem até 0.25×.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunLogicTests}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 transition-colors cursor-pointer shrink-0"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span>TESTAR LÓGICA</span>
              </button>
            </div>

            {testReport && (
              <div className="rounded-lg border border-slate-700 bg-[#0B0F17] p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-100">
                    Testes Automáticos ({testReport.executedAt}):{' '}
                    <span className="text-emerald-400">{testReport.passed}</span>/{testReport.total}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTestReport(null)}
                    className="text-slate-400 underline cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                  {testReport.cases.map((tc) => (
                    <div
                      key={tc.name}
                      className={`rounded border p-2.5 ${
                        tc.passed
                          ? 'border-emerald-500/30 bg-emerald-500/5'
                          : 'border-red-500/40 bg-red-500/10'
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold text-slate-100">
                        <span>{tc.name}</span>
                        <span className={tc.passed ? 'text-emerald-400' : 'text-red-400'}>
                          {tc.passed ? 'OK' : 'FALHOU'}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-400 text-[11px]">{tc.details}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {[...strategies.strategies]
                .sort((a, b) => b.adaptiveWeight - a.adaptiveWeight || b.hitRatePct - a.hitRatePct)
                .map((s) => {
                  const sigStyle = outcomeStyle(s.currentSignal.suggestion);
                  return (
                    <div
                      key={s.id}
                      className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-slate-100">{s.name}</div>
                        <span
                          className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded border shrink-0 ${sigStyle.soft}`}
                        >
                          {s.currentSignal.active
                            ? formatOutcomeShort(s.currentSignal.suggestion)
                            : 'INATIVA'}
                        </span>
                      </div>
                      <p className="text-slate-400 text-[11px]">{s.description}</p>
                      <div className="text-[11px] text-slate-300">{s.currentSignal.reason}</div>
                      <div className="space-y-1.5 border-t border-slate-800 pt-2 font-mono tabular-nums">
                        <div className="flex items-center justify-between">
                          <span className="text-amber-300 font-bold">
                            Peso: {s.adaptiveWeight.toFixed(2)}×
                          </span>
                          <span className="text-slate-400">
                            Últ.25: {s.recent25HitRatePct.toFixed(0)}% ({s.recent25Samples})
                          </span>
                          <span
                            className={
                              s.suggestionsCount === 0
                                ? 'text-slate-500'
                                : s.hitRatePct >= 48
                                ? 'text-emerald-400 font-bold'
                                : 'text-slate-200 font-bold'
                            }
                          >
                            {s.hitRatePct.toFixed(1)}% ({s.hits}/{s.suggestionsCount})
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            V/D/E: {s.hits}/{s.losses}/{s.ties}
                          </span>
                          <span
                            className={
                              s.totalNetRoi > 0
                                ? 'text-emerald-400 font-bold'
                                : s.totalNetRoi < 0
                                ? 'text-red-400 font-bold'
                                : 'text-slate-400'
                            }
                          >
                            ROI: {s.totalNetRoi >= 0 ? '+' : ''}
                            {s.totalNetRoi.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </section>

          {/* Auditoria de Erros, Calibração Brier & Separação Real vs Backtest */}
          <section className="rounded-xl border border-slate-800 bg-[#131924] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Auditoria de Erros, Calibração Brier &amp; Desempenho Real
                </h2>
                <p className="text-xs text-slate-400">
                  Apostas reais e previsões ao vivo são mantidas separadas da simulação sobre o histórico importado da mesa.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                Processamento: {analysis.analysisDurationMs.toFixed(1)} ms
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400">Apostas Realizadas</div>
                <div className="mt-1 font-mono text-base font-bold text-emerald-400 tabular-nums">
                  {statistics.placedBets.hits}/{statistics.placedBets.suggestions} (
                  {statistics.placedBets.hitRatePct.toFixed(1)}%)
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400">Backtest Histórico (Separado)</div>
                <div className="mt-1 font-mono text-base font-bold text-blue-300 tabular-nums">
                  {statistics.historicalBacktest.hits}/{statistics.historicalBacktest.suggestions} (
                  {statistics.historicalBacktest.hitRatePct.toFixed(1)}%)
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400">Brier Score (Calibração)</div>
                <div className="mt-1 font-mono text-base font-bold text-slate-100 tabular-nums">
                  {learning.brierScore !== null ? learning.brierScore.toFixed(4) : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400">Fator Autocorreção</div>
                <div className="mt-1 font-mono text-base font-bold text-amber-300 tabular-nums">
                  {learning.calibrationDampingFactor.toFixed(2)}×
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs font-mono tabular-nums">
              <div className="rounded-lg border border-sky-500/35 bg-[#0B0F17] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-sans font-semibold text-sky-300">
                    Aposta Recorrente (Frequente · Gale &amp; ROI Líquido)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Sinais: {statistics.recurrentMetrics.totalSignals} · Acerto:{' '}
                    <strong className="text-slate-100">
                      {statistics.recurrentMetrics.winRatePct.toFixed(1)}%
                    </strong>{' '}
                    · G0: <strong className="text-emerald-400">{statistics.recurrentMetrics.g0Hits}</strong>{' '}
                    · G1: <strong className="text-emerald-300">{statistics.recurrentMetrics.g1Hits}</strong>{' '}
                    · G2: <strong className="text-amber-300">{statistics.recurrentMetrics.g2Hits}</strong>{' '}
                    · Derrotas: <strong className="text-red-400">{statistics.recurrentMetrics.losses}</strong>{' '}
                    · Empates: <strong className="text-amber-200">{statistics.recurrentMetrics.ties}</strong>
                  </div>
                </div>
                <div
                  className={`text-sm font-bold ${
                    statistics.recurrentMetrics.totalNetRoi >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  ROI Recorrente: {statistics.recurrentMetrics.totalNetRoi >= 0 ? '+' : ''}
                  {statistics.recurrentMetrics.totalNetRoi.toFixed(2)}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-sans font-semibold text-slate-200">
                    Aposta Master (Desempenho por Gale &amp; ROI Líquido Real)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Sinais: {statistics.masterMetrics.totalSignals} · Acerto:{' '}
                    <strong className="text-slate-100">
                      {statistics.masterMetrics.winRatePct.toFixed(1)}%
                    </strong>{' '}
                    · G0: <strong className="text-emerald-400">{statistics.masterMetrics.g0Hits}</strong>{' '}
                    · G1: <strong className="text-emerald-300">{statistics.masterMetrics.g1Hits}</strong>{' '}
                    · G2: <strong className="text-amber-300">{statistics.masterMetrics.g2Hits}</strong>{' '}
                    · Derrotas: <strong className="text-red-400">{statistics.masterMetrics.losses}</strong>{' '}
                    · Empates: <strong className="text-amber-200">{statistics.masterMetrics.ties}</strong>
                  </div>
                </div>
                <div
                  className={`text-sm font-bold ${
                    statistics.masterMetrics.totalNetRoi >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  ROI Master: {statistics.masterMetrics.totalNetRoi >= 0 ? '+' : ''}
                  {statistics.masterMetrics.totalNetRoi.toFixed(2)}
                </div>
              </div>
            </div>

            {statistics.cutSensitivity.length > 0 && (
              <div className="space-y-2 border-t border-slate-800/80 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-200">
                    Simulador de Corte Mínimo na Mesa Atual (Seletividade vs Acerto)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Toque num nível para aplicar como corte ativo
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-mono tabular-nums">
                  {statistics.cutSensitivity.map((cs) => {
                    const isCurrent = bankrollConfig.corteMinimoPct === cs.thresholdPct;
                    return (
                      <button
                        key={cs.thresholdPct}
                        type="button"
                        onClick={() =>
                          onChangeBankrollConfig({
                            ...bankrollConfig,
                            corteMinimoPct: cs.thresholdPct,
                          })
                        }
                        className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                          isCurrent
                            ? 'border-amber-400/60 bg-amber-500/10'
                            : 'border-slate-800 bg-[#0B0F17] hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-100">
                            Corte ≥ {cs.thresholdPct}% {cs.thresholdPct === 64 ? '(Padrão)' : ''}
                          </span>
                          <span className="text-emerald-400 font-bold">
                            {cs.entries > 0 ? `${cs.hitRatePct.toFixed(1)}%` : '—'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">
                          {cs.hits}/{cs.entries} certas · Seletividade {cs.selectivityPct.toFixed(1)}%
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {learning.topFailureCauses.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-300">
                  Principais Causas de Erro Identificadas:
                </div>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  {learning.topFailureCauses.map((fc) => (
                    <span
                      key={fc.cause}
                      className="rounded border border-red-500/35 bg-red-950/20 px-2.5 py-1 text-red-200"
                    >
                      {fc.cause} ({fc.count}×)
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="overflow-x-auto">
                <div className="text-xs font-semibold text-slate-300 mb-2">
                  Faixas de Calibração (Previsto vs Real Ao Vivo)
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-1.5 pr-2 font-medium">Faixa</th>
                      <th className="py-1.5 px-2 font-medium text-right">Qtd</th>
                      <th className="py-1.5 px-2 font-medium text-right">Prev. Média</th>
                      <th className="py-1.5 px-2 font-medium text-right">Acerto Real</th>
                      <th className="py-1.5 pl-2 font-medium text-right">Desvio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                    {learning.calibrationBuckets.map((b) => (
                      <tr key={b.band}>
                        <td className="py-1.5 pr-2 text-slate-200">{b.band}</td>
                        <td className="py-1.5 px-2 text-right text-slate-400">{b.samples}</td>
                        <td className="py-1.5 px-2 text-right text-slate-300">
                          {b.samples > 0 ? `${b.predictedAvgPct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="py-1.5 px-2 text-right text-emerald-400">
                          {b.samples > 0 ? `${b.actualHitRatePct.toFixed(1)}%` : '—'}
                        </td>
                        <td
                          className={`py-1.5 pl-2 text-right ${
                            b.samples === 0
                              ? 'text-slate-500'
                              : b.calibrationGapPct >= 0
                              ? 'text-emerald-400'
                              : 'text-red-400'
                          }`}
                        >
                          {b.samples > 0
                            ? `${b.calibrationGapPct >= 0 ? '+' : ''}${b.calibrationGapPct.toFixed(1)}pp`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto">
                <div className="text-xs font-semibold text-slate-300 mb-2">
                  Registo de Auditoria das Últimas Previsões
                </div>
                {learning.recentAuditLog.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Ainda sem previsões ao vivo avaliadas nesta sessão.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-1.5 pr-2 font-medium">#</th>
                        <th className="py-1.5 px-2 font-medium">Aposta</th>
                        <th className="py-1.5 px-2 font-medium text-right">Prob.</th>
                        <th className="py-1.5 px-2 font-medium">Saiu</th>
                        <th className="py-1.5 pl-2 font-medium text-right">Brier</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                      {learning.recentAuditLog.slice(0, 8).map((entry) => (
                        <tr key={`audit-${entry.roundNumber}`}>
                          <td className="py-1.5 pr-2 text-slate-400">#{entry.roundNumber}</td>
                          <td className="py-1.5 px-2 text-slate-200">{entry.predictedLabel}</td>
                          <td className="py-1.5 px-2 text-right text-slate-300">
                            {entry.assignedProbPct.toFixed(1)}%
                          </td>
                          <td
                            className={`py-1.5 px-2 font-bold ${
                              entry.hit ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {formatOutcomeShort(entry.actualOutcome)}
                            {entry.actualWinningTotal ? ` (${entry.actualWinningTotal})` : ''}
                          </td>
                          <td className="py-1.5 pl-2 text-right text-slate-400">
                            {entry.brierError.toFixed(3)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </section>

          {/* Validação Fora da Amostra e Modelos Dinâmicos */}
          <section className="rounded-xl border border-slate-800 bg-[#131924] p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-100">
              Aprendizagem Contínua e Validação Fora da Amostra
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400">Janela Móvel (Últimas 50)</div>
                <div className="mt-1 font-mono text-lg font-bold text-emerald-400 tabular-nums">
                  {learning.rolling50HitRatePct.toFixed(1)}% ({learning.rolling50Samples} am.)
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400">Geral Walk-Forward</div>
                <div className="mt-1 font-mono text-lg font-bold text-slate-100 tabular-nums">
                  {learning.overallHitRatePct.toFixed(1)}% ({learning.overallSamples} am.)
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                <div className="text-slate-400">Validação Recente (30% OOS)</div>
                <div className="mt-1 font-mono text-lg font-bold text-amber-300 tabular-nums">
                  {learning.outOfSampleHitRatePct.toFixed(1)}% ({learning.outOfSampleSamples} am.)
                </div>
              </div>
            </div>

            {learning.overfitWarning && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
                {learning.overfitWarning}
              </div>
            )}

            {learning.dynamicModels.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3 font-medium">Micro-Padrão Aprendido</th>
                      <th className="py-2 px-3 font-medium">Próximo Previsto</th>
                      <th className="py-2 px-3 font-medium text-right">Treino</th>
                      <th className="py-2 px-3 font-medium text-right">Validação</th>
                      <th className="py-2 pl-3 font-medium text-right">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {learning.dynamicModels.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2 pr-3 font-mono text-slate-200">{m.pattern}</td>
                        <td className="py-2 px-3 font-semibold text-amber-300">
                          {formatOutcomeShort(m.predictedNext)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {m.trainHitRatePct.toFixed(1)}% (n={m.trainSupport})
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {m.validationHitRatePct.toFixed(1)}% (n={m.validationSupport})
                        </td>
                        <td className="py-2 pl-3 text-right font-mono">
                          {m.beatsBaseline ? 'VALIDADA' : 'EM TESTE'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Histórico Completo + Backup/CSV */}
          <section className="rounded-xl border border-slate-800 bg-[#131924] p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Histórico da Mesa e Cópia de Segurança
                </h2>
                <p className="text-xs text-slate-400">
                  Armazenamento local offline automático (IndexedDB + localStorage).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadBackupJson}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Backup JSON</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <Database className="h-3.5 w-3.5" />
                  <span>Exportar CSV</span>
                </button>
                <input
                  ref={backupInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleRestoreBackup}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => backupInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Restaurar</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Data inicial"
                className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-slate-200"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Data final"
                className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-slate-200"
              />
              <select
                value={outcomeFilter}
                onChange={(e) => setOutcomeFilter(e.target.value as BacBoOutcome | 'ALL')}
                className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-slate-200"
              >
                <option value="ALL">Todas as Cores</option>
                <option value="P">Azul (Jogador)</option>
                <option value="B">Vermelho (Banca)</option>
                <option value="T">Amarelo (Empate)</option>
              </select>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={patternQuery}
                  onChange={(e) => setPatternQuery(e.target.value)}
                  placeholder="Pesquisar sequência (ex: B-P-B)"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] pl-8 pr-3 py-1.5 text-slate-200"
                />
              </div>
            </div>

            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#131924]">
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3 font-medium">#</th>
                    <th className="py-2 px-3 font-medium">Saiu</th>
                    <th className="py-2 px-3 font-medium">Aposta Sugerida</th>
                    <th className="py-2 px-3 font-medium">Resultado</th>
                    <th className="py-2 pl-3 font-medium">Origem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredHistory.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500">
                        Nenhum registo encontrado.
                      </td>
                    </tr>
                  ) : (
                    filteredHistory.slice(0, 200).map((r) => {
                      const bet =
                        r.predictionBefore?.recommendedBet ??
                        r.predictionBefore?.suggestion ??
                        'NONE';
                      const isHit =
                        bet !== 'NONE' &&
                        (bet === 'PT'
                          ? r.outcome === 'P' || r.outcome === 'T'
                          : bet === 'BT'
                          ? r.outcome === 'B' || r.outcome === 'T'
                          : bet === r.outcome);
                      const st = outcomeStyle(r.outcome);
                      return (
                        <tr key={r.id}>
                          <td className="py-2 pr-3 font-mono tabular-nums text-slate-400">
                            {r.roundNumber}
                          </td>
                          <td className="py-2 px-3 font-bold">
                            <span className={st.text}>
                              {formatOutcomeShort(r.outcome)}
                              {r.winningTotal ? ` (${r.winningTotal})` : ''}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-300">
                            {formatBetOptionLabel(bet)}
                          </td>
                          <td className="py-2 px-3 font-mono">
                            {bet === 'NONE' ? (
                              <span className="text-slate-500">—</span>
                            ) : isHit ? (
                              <span className="text-emerald-400 font-bold">CERTO</span>
                            ) : (
                              <span className="text-red-400 font-bold">ERRADO</span>
                            )}
                          </td>
                          <td className="py-2 pl-3 uppercase text-[10px] text-slate-400">
                            {r.source}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
