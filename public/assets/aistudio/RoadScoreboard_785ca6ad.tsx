import React, { useMemo } from 'react';
import {
  buildBigRoadGridCells,
  buildDerivedRoadGridCells,
  DerivedRoadMark,
  DerivedRoadsReport,
} from '../modules/bacbo';

interface RoadScoreboardProps {
  derivedRoads: DerivedRoadsReport;
  compact?: boolean;
}

const MAX_ROWS = 6;

function MiniDerivedMatrix({
  title,
  marks,
  variant,
  compact,
}: {
  title: string;
  marks: DerivedRoadMark[];
  variant: 'hollow' | 'solid' | 'slash';
  compact?: boolean;
}) {
  const { cells, totalCols } = useMemo(
    () => buildDerivedRoadGridCells(marks, MAX_ROWS),
    [marks]
  );

  const visibleCols = Math.max(compact ? 10 : 14, totalCols);
  const offsetCol = Math.max(0, totalCols - visibleCols);
  const cellMap = useMemo(() => {
    const map = new Map<string, DerivedRoadMark>();
    for (const c of cells) {
      if (c.col >= offsetCol) {
        map.set(`${c.col - offsetCol},${c.row}`, c.mark);
      }
    }
    return map;
  }, [cells, offsetCol]);

  const lastMark = marks.length > 0 ? marks[marks.length - 1] : null;
  const estCount = marks.filter((m) => m === 'ESTAVEL').length;
  const caoCount = marks.length - estCount;

  return (
    <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-slate-200 truncate">{title}</span>
        <span className="font-mono tabular-nums text-[10px] shrink-0">
          {lastMark ? (
            <span className={lastMark === 'ESTAVEL' ? 'text-red-400' : 'text-blue-400'}>
              {lastMark === 'ESTAVEL' ? 'Estável' : 'Caótico'} · E:{estCount} C:{caoCount}
            </span>
          ) : (
            <span className="text-slate-500">Aguardando</span>
          )}
        </span>
      </div>

      <div className="overflow-x-auto">
        <div
          className="inline-grid gap-px bg-slate-800/70 p-px rounded border border-slate-800"
          style={{
            gridTemplateColumns: `repeat(${visibleCols}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: MAX_ROWS }, (_, row) =>
            Array.from({ length: visibleCols }, (_, col) => {
              const mark = cellMap.get(`${col},${row}`);
              return (
                <div
                  key={`${col}-${row}`}
                  className={`${
                    compact ? 'h-3.5 w-3.5' : 'h-4 w-4'
                  } bg-[#0B0F17] flex items-center justify-center`}
                >
                  {mark && variant === 'hollow' && (
                    <span
                      className={`h-2.5 w-2.5 rounded-full border-[1.75px] ${
                        mark === 'ESTAVEL' ? 'border-red-500' : 'border-blue-400'
                      }`}
                    />
                  )}
                  {mark && variant === 'solid' && (
                    <span
                      className={`h-2 w-2 rounded-full ${
                        mark === 'ESTAVEL' ? 'bg-red-500' : 'bg-blue-400'
                      }`}
                    />
                  )}
                  {mark && variant === 'slash' && (
                    <span
                      className={`font-mono text-[10px] font-black leading-none select-none ${
                        mark === 'ESTAVEL' ? 'text-red-500' : 'text-blue-400'
                      }`}
                    >
                      /
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export const RoadScoreboard: React.FC<RoadScoreboardProps> = ({
  derivedRoads,
  compact = false,
}) => {
  const { cells, totalCols } = useMemo(
    () => buildBigRoadGridCells(derivedRoads.bigRoadColumns, MAX_ROWS),
    [derivedRoads.bigRoadColumns]
  );

  const visibleCols = Math.max(compact ? 16 : 22, totalCols);
  const offsetCol = Math.max(0, totalCols - visibleCols);

  const cellMap = useMemo(() => {
    const map = new Map<string, (typeof cells)[number]>();
    for (const c of cells) {
      if (c.col >= offsetCol) {
        map.set(`${c.col - offsetCol},${c.row}`, c);
      }
    }
    return map;
  }, [cells, offsetCol]);

  return (
    <div className="space-y-3">
      {/* Big Road Matrix (6 linhas × N colunas com dobra em dragão e traço de Empate) */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-mono text-slate-400">
            Big Road (Anéis Az/Vm · Traço Amarelo = Empate)
          </span>
          <span className="font-mono tabular-nums text-slate-300">
            {derivedRoads.bigRoadColumns.length} col · Estab. {derivedRoads.stabilityPct.toFixed(0)}% · Caos{' '}
            {(derivedRoads.choppyIndex * 100).toFixed(0)}%
          </span>
        </div>

        <div className="overflow-x-auto pb-1">
          <div
            className="inline-grid gap-px bg-slate-800/80 p-px rounded-md border border-slate-800"
            style={{
              gridTemplateColumns: `repeat(${visibleCols}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: MAX_ROWS }, (_, row) =>
              Array.from({ length: visibleCols }, (_, col) => {
                const cell = cellMap.get(`${col},${row}`);
                return (
                  <div
                    key={`br-${col}-${row}`}
                    title={
                      cell
                        ? `Coluna ${cell.colIndex + 1} · ${
                            cell.side === 'P' ? 'Azul' : 'Vermelho'
                          }${cell.tieCount > 0 ? ` (+${cell.tieCount} Empate)` : ''}`
                        : undefined
                    }
                    className={`${
                      compact ? 'h-5 w-5' : 'h-6 w-6'
                    } bg-[#0B0F17] relative flex items-center justify-center`}
                  >
                    {cell && (
                      <>
                        <span
                          className={`${
                            compact ? 'h-3.5 w-3.5 border-[2px]' : 'h-4 w-4 border-[2.5px]'
                          } rounded-full ${
                            cell.side === 'P' ? 'border-blue-400' : 'border-red-500'
                          }`}
                        />
                        {cell.tieCount > 0 && (
                          <span
                            className="absolute inset-0 flex items-center justify-center pointer-events-none"
                            aria-label={`${cell.tieCount} empate(s)`}
                          >
                            <span className="h-[2px] w-3.5 rotate-[-45deg] bg-amber-400 rounded-full" />
                            {cell.tieCount > 1 && (
                              <span className="absolute -bottom-0.5 -right-0.5 font-mono text-[8px] font-black text-amber-300 leading-none">
                                {cell.tieCount}
                              </span>
                            )}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* 3 Estradas Derivadas Visuais */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <MiniDerivedMatrix
          title="Olho Grande (k=1)"
          marks={derivedRoads.bigEyeBoy}
          variant="hollow"
          compact={compact}
        />
        <MiniDerivedMatrix
          title="Estrada Pequena (k=2)"
          marks={derivedRoads.smallRoad}
          variant="solid"
          compact={compact}
        />
        <MiniDerivedMatrix
          title="Barata (k=3)"
          marks={derivedRoads.cockroachPig}
          variant="slash"
          compact={compact}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>
          Legenda Derivadas: <strong className="text-red-400">Vermelho = Estável (Simetria)</strong> ·{' '}
          <strong className="text-blue-400">Azul = Caótico (Contra-ritmo)</strong>
        </span>
        {derivedRoads.mirrorInsight && (
          <span className="text-amber-300 font-medium">{derivedRoads.mirrorInsight}</span>
        )}
      </div>
    </div>
  );
};
