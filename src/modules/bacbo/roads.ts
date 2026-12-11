import {
  BacBoRoundRecord,
  BigRoadColumn,
  BigRoadGridCell,
  DerivedRoadGridCell,
  DerivedRoadMark,
  DerivedRoadsReport,
} from './types';

/**
 * Constrói colunas da Big Road (agrupa Azul/Vermelho e anexa Empate à célula anterior).
 */
export function buildBigRoadColumns(rounds: BacBoRoundRecord[]): BigRoadColumn[] {
  const columns: BigRoadColumn[] = [];
  for (const r of rounds) {
    if (r.outcome === 'T') {
      const lastCol = columns[columns.length - 1];
      if (lastCol && lastCol.entries.length > 0) {
        lastCol.entries[lastCol.entries.length - 1].tieCount += 1;
      }
      continue;
    }
    const lastCol = columns[columns.length - 1];
    if (!lastCol || lastCol.side !== r.outcome) {
      columns.push({
        colIndex: columns.length,
        side: r.outcome,
        entries: [{ roundNumber: r.roundNumber, tieCount: 0 }],
      });
    } else {
      lastCol.entries.push({ roundNumber: r.roundNumber, tieCount: 0 });
    }
  }
  return columns;
}

/**
 * Converte colunas lógicas da Big Road em células de grade (com dobra em dragão no fundo).
 */
export function buildBigRoadGridCells(
  columns: BigRoadColumn[],
  maxRows = 6
): { cells: BigRoadGridCell[]; totalCols: number } {
  const occupied = new Set<string>();
  const cells: BigRoadGridCell[] = [];
  let maxUsedCol = 0;

  for (let cIdx = 0; cIdx < columns.length; cIdx++) {
    const column = columns[cIdx];
    let col = cIdx;
    let row = 0;

    // Encontra coluna inicial livre na linha 0
    while (occupied.has(`${col},0`)) {
      col += 1;
    }

    for (let eIdx = 0; eIdx < column.entries.length; eIdx++) {
      const entry = column.entries[eIdx];
      if (eIdx > 0) {
        const canGoDown = row + 1 < maxRows && !occupied.has(`${col},${row + 1}`);
        if (canGoDown) {
          row += 1;
        } else {
          col += 1;
        }
      }
      occupied.add(`${col},${row}`);
      if (col > maxUsedCol) maxUsedCol = col;
      cells.push({
        col,
        row,
        colIndex: column.colIndex,
        side: column.side,
        tieCount: entry.tieCount,
      });
    }
  }

  return {
    cells,
    totalCols: columns.length > 0 ? maxUsedCol + 1 : 0,
  };
}

/**
 * Constrói células de matriz para Estradas Derivadas (Olho Grande, Estrada Pequena, Barata).
 */
export function buildDerivedRoadGridCells(
  marks: DerivedRoadMark[],
  maxRows = 6
): { cells: DerivedRoadGridCell[]; totalCols: number } {
  const occupied = new Set<string>();
  const cells: DerivedRoadGridCell[] = [];
  let maxUsedCol = 0;
  let logicalCol = -1;
  let prevMark: DerivedRoadMark | null = null;
  let col = 0;
  let row = 0;

  for (const mark of marks) {
    if (prevMark === null || mark !== prevMark) {
      logicalCol += 1;
      col = logicalCol;
      row = 0;
      while (occupied.has(`${col},0`)) {
        col += 1;
      }
    } else {
      if (row + 1 < maxRows && !occupied.has(`${col},${row + 1}`)) {
        row += 1;
      } else {
        col += 1;
      }
    }
    occupied.add(`${col},${row}`);
    if (col > maxUsedCol) maxUsedCol = col;
    cells.push({ col, row, mark });
    prevMark = mark;
  }

  return {
    cells,
    totalCols: marks.length > 0 ? maxUsedCol + 1 : 0,
  };
}

/**
 * Calcula Olho Grande (k=1), Estrada Pequena (k=2) e Barata (k=3) sobre a Big Road.
 */
function computeDerivedMarks(columns: BigRoadColumn[], k: 1 | 2 | 3): DerivedRoadMark[] {
  const marks: DerivedRoadMark[] = [];
  for (let c = k; c < columns.length; c++) {
    const entries = columns[c].entries;
    for (let r = 0; r < entries.length; r++) {
      // Pula a primeira entrada inicial quando ainda não existe referência anterior completa
      if (c === k && r === 0) continue;

      if (r === 0) {
        const lenA = columns[c - 1]?.entries.length ?? 0;
        const lenB = columns[c - 1 - k]?.entries.length ?? 0;
        marks.push(lenA === lenB ? 'ESTAVEL' : 'CAOTICO');
      } else {
        const refCol = columns[c - k];
        if (!refCol) continue;
        const hasAtRow = r < refCol.entries.length;
        const hasAtPrevRow = r - 1 < refCol.entries.length;
        marks.push(hasAtRow === hasAtPrevRow ? 'ESTAVEL' : 'CAOTICO');
      }
    }
  }
  return marks;
}

export function analyzeDerivedRoads(rounds: BacBoRoundRecord[]): DerivedRoadsReport {
  const bigRoadColumns = buildBigRoadColumns(rounds);
  const bigEyeBoy = computeDerivedMarks(bigRoadColumns, 1);
  const smallRoad = computeDerivedMarks(bigRoadColumns, 2);
  const cockroachPig = computeDerivedMarks(bigRoadColumns, 3);

  const lastBigEye = bigEyeBoy.length > 0 ? bigEyeBoy[bigEyeBoy.length - 1] : null;
  const lastSmallRoad = smallRoad.length > 0 ? smallRoad[smallRoad.length - 1] : null;
  const lastCockroach = cockroachPig.length > 0 ? cockroachPig[cockroachPig.length - 1] : null;

  const recentMarks = [
    ...bigEyeBoy.slice(-8),
    ...smallRoad.slice(-8),
    ...cockroachPig.slice(-8),
  ];
  const stableCount = recentMarks.filter((m) => m === 'ESTAVEL').length;
  const stabilityPct =
    recentMarks.length > 0 ? (stableCount / recentMarks.length) * 100 : 50;

  // Choppy index: proporção de colunas unitárias (1x1 ping-pong) recentes na Big Road
  const recentCols = bigRoadColumns.slice(-12);
  const singletons = recentCols.filter((c) => c.entries.length === 1).length;
  const choppyIndex =
    recentCols.length >= 4 ? singletons / recentCols.length : 0.4;

  let mirrorInsight: string | null = null;
  if (bigRoadColumns.length >= 4) {
    const lens = bigRoadColumns.slice(-4).map((c) => c.entries.length);
    if (lens[0] === lens[3] && lens[1] === lens[2]) {
      mirrorInsight = `Simetria em espelho (${lens.join('-')}) na Big Road.`;
    } else if (lens[1] === lens[2] && lens[2] === lens[3] && lens[3] >= 2) {
      mirrorInsight = `Blocos regulares (${lens[3]}×) alinhados em série.`;
    } else if (choppyIndex >= 0.72 && recentCols.length >= 6) {
      mirrorInsight = 'Mesa em contra-ritmo (ping-pong curto 1×1).';
    }
  }

  let summary = 'Aguardando colunas na Big Road para calcular simetria.';
  if (bigRoadColumns.length >= 3) {
    if (stabilityPct >= 62) {
      summary = `Padrão estável (${stabilityPct.toFixed(0)}% simetria nas estradas derivadas).`;
    } else if (choppyIndex >= 0.68) {
      summary = `Mesa picotada (${(choppyIndex * 100).toFixed(0)}% alternância curta).`;
    } else {
      summary = `Regime misto (${stabilityPct.toFixed(0)}% estabilidade · ${bigRoadColumns.length} colunas).`;
    }
  }

  return {
    bigRoadColumns,
    bigEyeBoy,
    smallRoad,
    cockroachPig,
    lastBigEye,
    lastSmallRoad,
    lastCockroach,
    stabilityPct,
    choppyIndex,
    summary,
    mirrorInsight,
  };
}
