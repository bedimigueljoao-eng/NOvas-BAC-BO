import {
  BacBoBankrollConfig,
  BacBoBankrollPlan,
  BacBoBankrollSnapshot,
  BacBoBetOption,
  BacBoOutcome,
} from './types';

export function getTiePayoutMultiplier(total: number | null): number {
  if (total === 2 || total === 12) return 88;
  if (total === 3 || total === 11) return 25;
  if (total === 4 || total === 10) return 10;
  if (total === 5 || total === 9) return 6;
  return 4; // 6, 7, 8 or unknown default
}

export function computeBankrollPlan(
  cfg: BacBoBankrollConfig,
  recommendedBet: BacBoBetOption
): BacBoBankrollPlan {
  const base = Math.max(1, cfg.bancaInicial);
  const current = Math.max(0, cfg.bancaAtual);
  const lucroSessao = Number((current - base).toFixed(2));
  const lucroSessaoPct = Number(((lucroSessao / base) * 100).toFixed(2));
  const metaStopGreenValor = Number((base * (1 + cfg.stopGreenPct / 100)).toFixed(2));
  const limiteStopLossValor = Number((base * (1 - cfg.stopLossPct / 100)).toFixed(2));

  let status: BacBoBankrollPlan['status'] = 'OPERATING';
  if (current <= limiteStopLossValor) {
    status = 'STOP_LOSS';
  } else if (cfg.operandoGordura) {
    status = 'MODO_GORDURA';
  } else if (current >= metaStopGreenValor) {
    status = 'STOP_GREEN_META';
  }

  const effectiveGale = Math.min(cfg.maxGale, Math.max(0, cfg.galeStep));
  const galeMultiplier = effectiveGale === 0 ? 1 : effectiveGale === 1 ? 2 : 4;
  const gorduraFactor = cfg.operandoGordura ? 0.5 : 1;

  const baseUnit = current * (cfg.stakePct / 100) * gorduraFactor * galeMultiplier;
  const stakeCor =
    recommendedBet === 'T' ? 0 : Number(Math.max(0, baseUnit).toFixed(2));
  const hasTieHedge =
    recommendedBet === 'PT' ||
    recommendedBet === 'BT' ||
    recommendedBet === 'T' ||
    (cfg.tieProtectionPct > 0 && recommendedBet !== 'NONE');

  const stakeEmpate =
    recommendedBet === 'T'
      ? Number(Math.max(0, baseUnit).toFixed(2))
      : hasTieHedge
      ? Number(Math.max(0, stakeCor * (cfg.tieProtectionPct / 100)).toFixed(2))
      : 0;

  const totalRisco = Number((stakeCor + stakeEmpate).toFixed(2));
  const devolucaoCorEmpate = Number((stakeCor * 0.9).toFixed(2));

  return {
    status,
    lucroSessao,
    lucroSessaoPct,
    metaStopGreenValor,
    limiteStopLossValor,
    galeStep: effectiveGale,
    galeMultiplier,
    stakeCor,
    stakeEmpate,
    totalRisco,
    devolucaoCorEmpate,
  };
}

export function advanceBankrollAfterRound(
  cfg: BacBoBankrollConfig,
  recommendedBet: BacBoBetOption,
  outcome: BacBoOutcome,
  winningTotal: number | null,
  betPlaced: boolean
): { nextConfig: BacBoBankrollConfig; snapshotBefore: BacBoBankrollSnapshot } {
  const plan = computeBankrollPlan(cfg, recommendedBet);
  const snapshotBefore: BacBoBankrollSnapshot = {
    bancaAtual: cfg.bancaAtual,
    operandoGordura: cfg.operandoGordura,
    galeStep: cfg.galeStep,
    stakeCor: plan.stakeCor,
    stakeEmpate: plan.stakeEmpate,
    deltaApplied: 0,
  };

  if (!betPlaced || recommendedBet === 'NONE' || plan.totalRisco <= 0) {
    return { nextConfig: cfg, snapshotBefore };
  }

  let delta = 0;
  let wonMain = false;

  const primaryColor: 'P' | 'B' | null =
    recommendedBet === 'P' || recommendedBet === 'PT'
      ? 'P'
      : recommendedBet === 'B' || recommendedBet === 'BT'
      ? 'B'
      : null;

  if (recommendedBet === 'T') {
    if (outcome === 'T') {
      const mult = getTiePayoutMultiplier(winningTotal);
      delta = plan.stakeEmpate * mult;
      wonMain = true;
    } else {
      delta = -plan.stakeEmpate;
    }
  } else if (primaryColor) {
    if (outcome === primaryColor) {
      // Cor paga 1:1, proteção empate perde
      delta = plan.stakeCor - plan.stakeEmpate;
      wonMain = true;
    } else if (outcome === 'T') {
      // No Bac Bo, empate devolve 90% da aposta principal (-10%) + paga empate se coberto
      const colorLossOnTie = -(plan.stakeCor * 0.1);
      const mult = getTiePayoutMultiplier(winningTotal);
      const tieNet = plan.stakeEmpate > 0 ? plan.stakeEmpate * mult : 0;
      delta = colorLossOnTie + tieNet;
      wonMain = delta >= 0;
    } else {
      delta = -plan.totalRisco;
    }
  }

  const roundedDelta = Number(delta.toFixed(2));
  const nextBalance = Number(Math.max(0, cfg.bancaAtual + roundedDelta).toFixed(2));
  const nextGale = wonMain
    ? 0
    : cfg.galeStep < cfg.maxGale
    ? cfg.galeStep + 1
    : 0;

  snapshotBefore.deltaApplied = roundedDelta;

  return {
    nextConfig: {
      ...cfg,
      bancaAtual: nextBalance,
      galeStep: nextGale,
    },
    snapshotBefore,
  };
}
