import React from 'react';
import { FieldSuggestions, getRouletteColor } from '../utils/rouletteEngine';

interface CreedroomzBoardProps {
  lastNumber: number | null;
  suggestedChips: number[];
  fieldSuggestions: FieldSuggestions;
  onRegisterSpin: (num: number) => void;
  compact?: boolean;
}

export const CreedroomzBoard: React.FC<CreedroomzBoardProps> = ({
  lastNumber,
  suggestedChips,
  fieldSuggestions,
  onRegisterSpin,
  compact = false,
}) => {
  const suggestedSet = new Set(suggestedChips);

  // Layout horizontal exato da mesa Creedroomz / Inferno Roulette:
  // Linha superior (Coluna 3): 3, 6, 9, ..., 36
  // Linha do meio (Coluna 2): 2, 5, 8, ..., 35
  // Linha inferior (Coluna 1): 1, 4, 7, ..., 34
  const numberRows: Array<{ colIndex: 1 | 2 | 3; numbers: number[] }> = [
    {
      colIndex: 3,
      numbers: Array.from({ length: 12 }, (_, c) => (c + 1) * 3),
    },
    {
      colIndex: 2,
      numbers: Array.from({ length: 12 }, (_, c) => c * 3 + 2),
    },
    {
      colIndex: 1,
      numbers: Array.from({ length: 12 }, (_, c) => c * 3 + 1),
    },
  ];

  const outsideFields = [
    {
      key: '1-18',
      label: '1 - 18',
      isSuggested: fieldSuggestions.half.startsWith('1–18'),
      type: 'text' as const,
    },
    {
      key: 'even',
      label: 'Par',
      isSuggested: fieldSuggestions.parity === 'Par',
      type: 'text' as const,
    },
    {
      key: 'red',
      label: 'Vermelho',
      isSuggested: fieldSuggestions.color === 'Vermelho',
      type: 'diamond-red' as const,
    },
    {
      key: 'black',
      label: 'Preto',
      isSuggested: fieldSuggestions.color === 'Preto',
      type: 'diamond-black' as const,
    },
    {
      key: 'odd',
      label: 'Ímpar',
      isSuggested: fieldSuggestions.parity === 'Ímpar',
      type: 'text' as const,
    },
    {
      key: '19-36',
      label: '19 - 36',
      isSuggested: fieldSuggestions.half.startsWith('19–36'),
      type: 'text' as const,
    },
  ];

  const cellHeight = compact ? 'h-9' : 'h-11 sm:h-12';
  const gridGap = compact ? 'gap-[2px]' : 'gap-1';

  return (
    <div className="w-full select-none">
      {/* Grade principal horizontal: [0] | [12 colunas x 3 linhas] | [2to1] */}
      <div
        className={`grid ${gridGap} font-mono ${
          compact
            ? 'grid-cols-[24px_1fr_28px]'
            : 'grid-cols-[36px_1fr_40px] sm:grid-cols-[44px_1fr_48px]'
        }`}
      >
        {/* Zero verde à esquerda ocupando as 3 linhas */}
        <button
          type="button"
          onClick={() => onRegisterSpin(0)}
          className={`row-span-3 relative flex items-center justify-center rounded-l-md border font-bold text-white transition-transform active:scale-95 cursor-pointer ${
            compact ? 'text-xs' : 'text-sm sm:text-base'
          } ${
            lastNumber === 0
              ? 'border-amber-300 bg-emerald-600 ring-2 ring-amber-400 z-10'
              : suggestedSet.has(0)
              ? 'border-emerald-300 bg-[#15803D] hover:bg-emerald-600'
              : 'border-emerald-700/70 bg-[#166534] hover:bg-[#15803D]'
          }`}
        >
          0
          {suggestedSet.has(0) && (
            <span
              title="Ficha sugerida"
              className="absolute top-1 right-1 h-2 w-2 rounded-full bg-emerald-300"
            />
          )}
        </button>

        {/* 3 linhas de números (12 colunas) + coluna 2to1 à direita */}
        {numberRows.map((row) => {
          const isColSuggested = fieldSuggestions.columnIndex === row.colIndex;
          return (
            <React.Fragment key={row.colIndex}>
              <div className={`grid grid-cols-12 ${gridGap}`}>
                {row.numbers.map((num) => {
                  const color = getRouletteColor(num);
                  const isSuggested = suggestedSet.has(num);
                  const isLast = lastNumber === num;
                  const bgClass =
                    color === 'red'
                      ? 'bg-[#A61B26] hover:bg-[#BE222E]'
                      : 'bg-[#121722] hover:bg-[#1D2434]';

                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => onRegisterSpin(num)}
                      className={`relative flex ${cellHeight} items-center justify-center rounded-[3px] border font-semibold text-white transition-transform active:scale-95 cursor-pointer tabular-nums ${
                        compact ? 'text-[11px]' : 'text-xs sm:text-sm'
                      } ${bgClass} ${
                        isLast
                          ? 'border-amber-300 ring-2 ring-amber-400 z-10'
                          : isSuggested
                          ? 'border-emerald-400'
                          : 'border-slate-800/90'
                      }`}
                    >
                      {num}
                      {isSuggested && (
                        <span
                          title="Ficha sugerida"
                          className={`absolute rounded-full bg-emerald-400 ${
                            compact
                              ? 'top-0.5 right-0.5 h-1.5 w-1.5'
                              : '-top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center text-[8px] font-bold text-slate-950'
                          }`}
                        >
                          {compact ? '' : '+'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Botão indicador 2to1 da linha */}
              <div
                title={`Coluna ${row.colIndex}`}
                className={`flex ${cellHeight} items-center justify-center rounded-r-[3px] border font-medium ${
                  compact ? 'text-[9px]' : 'text-[11px]'
                } ${
                  isColSuggested
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/70'
                    : 'border-slate-800 bg-[#141A26] text-slate-400'
                }`}
              >
                2to1
              </div>
            </React.Fragment>
          );
        })}

        {/* Espaço vazio sob o Zero + Linha das 3 Dúzias alinhadas com as 12 colunas */}
        <div aria-hidden="true" />
        <div className={`grid grid-cols-3 ${gridGap}`}>
          {[
            { idx: 1, label: '1st 12' },
            { idx: 2, label: '2nd 12' },
            { idx: 3, label: '3rd 12' },
          ].map((dz) => {
            const highlighted = fieldSuggestions.dozenIndex === dz.idx;
            return (
              <div
                key={dz.label}
                className={`flex items-center justify-center rounded-[3px] border font-medium ${
                  compact ? 'h-7 text-[10px]' : 'h-9 text-xs'
                } ${
                  highlighted
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/70'
                    : 'border-slate-800 bg-[#141A26] text-slate-300'
                }`}
              >
                {dz.label}
              </div>
            );
          })}
        </div>
        <div aria-hidden="true" />

        {/* Espaço vazio sob o Zero + Linha externa inferior (1-18, Par, Vermelho, Preto, Ímpar, 19-36) */}
        <div aria-hidden="true" />
        <div className={`grid grid-cols-6 ${gridGap}`}>
          {outsideFields.map((item) => (
            <div
              key={item.key}
              title={item.label}
              className={`relative flex items-center justify-center rounded-[3px] border font-medium ${
                compact ? 'h-7 text-[9px]' : 'h-9 text-[11px] sm:text-xs'
              } ${
                item.isSuggested
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/70'
                  : 'border-slate-800 bg-[#141A26] text-slate-300'
              }`}
            >
              {item.type === 'diamond-red' ? (
                <span
                  aria-label="Vermelho"
                  className={`inline-block rotate-45 bg-[#C81E2B] border border-red-400 ${
                    compact ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'
                  }`}
                />
              ) : item.type === 'diamond-black' ? (
                <span
                  aria-label="Preto"
                  className={`inline-block rotate-45 bg-[#0B0F17] border border-slate-500 ${
                    compact ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'
                  }`}
                />
              ) : (
                <span>{item.label}</span>
              )}
            </div>
          ))}
        </div>
        <div aria-hidden="true" />
      </div>

      {!compact && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm border border-amber-400 bg-amber-500/20" />
              Campos externos sugeridos (2to1, Dúzias, Cor, Par/Ímpar, 1-18/19-36)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-400" />
              Números diretos sugeridos
            </span>
          </div>
          <span className="text-slate-500">Toque em qualquer número (0–36) para marcar o resultado</span>
        </div>
      )}
    </div>
  );
};
