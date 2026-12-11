import { advanceBankrollAfterRound, computeBankrollPlan } from './bankroll';
import { analyzeBacBoEngine } from './engine';
import { analyzeDerivedRoads } from './roads';
import { buildPreSessionBacBoRounds, parseBacBoBatchSequence, validateAndBuildBacBoRound } from './roundUtils';
import { DEFAULT_BANKROLL_CONFIG } from './storage';
import { BacBoTestReport } from './types';

export function runAllBacBoTests(): BacBoTestReport {
  const cases: { name: string; passed: boolean; details: string }[] = [];

  // Test 1: Batch sequence parser
  const parsed = parseBacBoBatchSequence('8 AZUL, 10 VERMELHO, P9, B7, T6');
  const t1Ok =
    parsed.items.length === 5 &&
    parsed.items[0].outcome === 'P' &&
    parsed.items[0].total === 8 &&
    parsed.items[1].outcome === 'B' &&
    parsed.items[4].outcome === 'T';
  cases.push({
    name: 'Parser Lote & Números',
    passed: t1Ok,
    details: `${parsed.items.length}/5 itens interpretados corretamente.`,
  });

  // Test 2: Surf 6+ Blocker
  const surfRounds = buildPreSessionBacBoRounds(
    Array.from({ length: 14 }, (_, i) => ({
      outcome: i < 8 ? (i % 2 === 0 ? 'P' : 'B') : 'P',
      total: 9,
    })),
    [],
    'replace'
  );
  const surfAnalysis = analyzeBacBoEngine(surfRounds, null, { corteMinimoPct: 58 });
  const t2Ok =
    surfAnalysis.streaks.surf.status === 'BLOQUEADO_6_MAIS' &&
    surfAnalysis.strategies.entryDecision === 'NAO_APOSTAR';
  cases.push({
    name: 'Bloqueio Surf 6+ Casas',
    passed: t2Ok,
    details: `Estado: ${surfAnalysis.streaks.surf.status} · Decisão: ${surfAnalysis.strategies.entryDecision}`,
  });

  // Test 3: Tie 90% refund & multiplier payout
  const tieRes = advanceBankrollAfterRound(
    { ...DEFAULT_BANKROLL_CONFIG, bancaInicial: 1000, bancaAtual: 1000, stakePct: 2, tieProtectionPct: 10 },
    'PT',
    'T',
    12,
    true
  );
  const planCheck = computeBankrollPlan(DEFAULT_BANKROLL_CONFIG, 'PT');
  const t3Ok = planCheck.stakeCor === 20 && planCheck.stakeEmpate === 2 && tieRes.nextConfig.bancaAtual > 1000;
  cases.push({
    name: 'Banca + Proteção Empate 88×',
    passed: t3Ok,
    details: `Stake ${planCheck.stakeCor}+${planCheck.stakeEmpate} → Banca após empate(12): ${tieRes.nextConfig.bancaAtual}`,
  });

  // Test 4: Big Road & Derived Roads generation
  const roadRes = analyzeDerivedRoads(surfRounds);
  const t4Ok = roadRes.bigRoadColumns.length >= 8 && roadRes.bigEyeBoy.length > 0;
  cases.push({
    name: 'Big Road & Estradas Derivadas',
    passed: t4Ok,
    details: `${roadRes.bigRoadColumns.length} colunas · Olho Grande: ${roadRes.bigEyeBoy.length} marcas.`,
  });

  // Test 5: Dice validation bounds
  const badDice = validateAndBuildBacBoRound(
    { playerDice: [7, 1], bankerDice: [3, 4], source: 'manual' },
    [],
    null
  );
  cases.push({
    name: 'Validação Dados (1–6)',
    passed: !badDice.valid,
    details: badDice.reason ?? 'Rejeitou dado fora de 1–6.',
  });

  return {
    executedAt: new Date().toLocaleTimeString('pt-PT'),
    passed: cases.filter((c) => c.passed).length,
    total: cases.length,
    cases,
  };
}
