import React, { useMemo, useState } from 'react';
import { Upload, X, ArrowLeftRight, CheckCircle2, AlertCircle, Play } from 'lucide-react';
import { getRouletteColor } from '../utils/rouletteEngine';
import { analyzeRouletteScreenshot } from '../utils/localScreenshotOcr';

interface StartBetModalProps {
  open: boolean;
  onClose: () => void;
  currentBankrollAoa: number;
  existingBaseCount: number;
  onConfirmSession: (
    numbersNewestFirst: number[],
    detectedBalanceAoa: number | null
  ) => void;
}

function parseRouletteNumbers(raw: string): number[] {
  const tokens = raw.split(/[\s,;|\n\r]+/).filter(Boolean);
  const out: number[] = [];
  for (const token of tokens) {
    if (!/^\d+$/.test(token)) continue;
    const n = Number(token);
    if (Number.isInteger(n) && n >= 0 && n <= 36) {
      out.push(n);
    }
  }
  return out.slice(0, 250);
}

export const StartBetModal: React.FC<StartBetModalProps> = ({
  open,
  onClose,
  currentBankrollAoa,
  existingBaseCount,
  onConfirmSession,
}) => {
  const [rawNumbersText, setRawNumbersText] = useState<string>('');
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [balanceInput, setBalanceInput] = useState<string>(String(currentBankrollAoa));
  const [providerNotes, setProviderNotes] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const parsedNumbers = useMemo(() => parseRouletteNumbers(rawNumbersText), [rawNumbersText]);

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setProviderNotes(null);
    const mime = file.type || 'image/jpeg';

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      setPreviewDataUrl(dataUrl);
      setIsAnalyzing(true);
      try {
        const data = await analyzeRouletteScreenshot(dataUrl, mime);
        const extracted = data.numbersNewestFirst;

        if (extracted.length === 0) {
          setErrorMsg(
            data.notes ||
              'Não foram detetados números de roleta (0–36) nesta captura. Tente recortar só a grelha de histórico, cole os números manualmente ou inicie direto na mesa.'
          );
        } else {
          setRawNumbersText(extracted.join(', '));
          setProviderNotes(
            `${extracted.length} jogadas extraídas (${data.providerLabel || 'Roleta'}). ${data.notes || ''}`
          );
          if (typeof data.balanceAoa === 'number' && data.balanceAoa > 0) {
            setBalanceInput(String(data.balanceAoa));
          }
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Erro ao analisar captura da mesa. Pode colar os números ou iniciar direto na mesa.'
        );
      } finally {
        setIsAnalyzing(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleReverseOrder = () => {
    if (parsedNumbers.length < 2) return;
    setRawNumbersText([...parsedNumbers].reverse().join(', '));
  };

  const handleConfirm = () => {
    if (parsedNumbers.length === 0) {
      setErrorMsg('Carregue um print, cole os números ou clique em "Começar sem print" para marcar na mesa.');
      return;
    }
    const parsedBal = Number(balanceInput);
    const nextBal = !Number.isNaN(parsedBal) && parsedBal > 0 ? parsedBal : null;
    onConfirmSession(parsedNumbers, nextBal);
    onClose();
  };

  const handleStartEmpty = () => {
    const parsedBal = Number(balanceInput);
    const nextBal = !Number.isNaN(parsedBal) && parsedBal > 0 ? parsedBal : null;
    onConfirmSession([], nextBal);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="start-bet-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl border border-slate-700 bg-[#131924] p-4 sm:p-6 text-slate-100 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 id="start-bet-modal-title" className="text-base sm:text-lg font-bold text-slate-100">
              Iniciar Aposta — Carregar Histórico da Mesa (100–200 jogadas)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Envie o print da tabela/histórico da mesa atual. Depois disso, basta marcar na mesa cada novo número que sair.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
          {/* Upload de Print */}
          <div className="sm:col-span-5 space-y-2.5">
            <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-emerald-500/50 bg-[#0B0F17] p-4 text-center cursor-pointer hover:border-emerald-400 transition-colors">
              <Upload className="h-6 w-6 text-emerald-400" />
              <span className="text-xs font-semibold text-slate-100">
                {isAnalyzing ? 'A ler números do print...' : 'Selecionar Print da Mesa'}
              </span>
              <span className="text-[11px] text-slate-400">
                Painel com 50, 100 ou 200+ jogadas anteriores
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                disabled={isAnalyzing}
                className="hidden"
              />
            </label>

            {previewDataUrl && (
              <div className="overflow-hidden rounded-lg border border-slate-800 bg-black">
                <img
                  src={previewDataUrl}
                  alt="Pré-visualização do print da mesa"
                  className="max-h-40 w-full object-contain"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Banca da Sessão (AOA)
              </label>
              <input
                type="number"
                step="0.01"
                min={1}
                value={balanceInput}
                onChange={(e) => setBalanceInput(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Lista de Números Extraídos / Editáveis */}
          <div className="sm:col-span-7 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200 font-mono tabular-nums">
                {parsedNumbers.length} jogadas carregadas
                {existingBaseCount > 0 && parsedNumbers.length === 0
                  ? ` (atual: ${existingBaseCount})`
                  : ''}
              </span>
              <button
                type="button"
                onClick={handleReverseOrder}
                disabled={parsedNumbers.length < 2}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeftRight className="h-3 w-3" />
                <span>Inverter Ordem</span>
              </button>
            </div>

            <textarea
              rows={4}
              value={rawNumbersText}
              onChange={(e) => setRawNumbersText(e.target.value)}
              placeholder="Os números lidos do print aparecerão aqui (ou cole manualmente: 27, 34, 16, 0, 12...)"
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] p-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />

            {parsedNumbers.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                  <span>
                    Mais recente (1º):{' '}
                    <strong className="text-amber-300">{parsedNumbers[0]}</strong>
                  </span>
                  <span>
                    Mais antigo:{' '}
                    <strong className="text-slate-200">
                      {parsedNumbers[parsedNumbers.length - 1]}
                    </strong>
                  </span>
                </div>
                <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto rounded-lg border border-slate-800 bg-[#0B0F17] p-2">
                  {parsedNumbers.slice(0, 60).map((num, idx) => {
                    const col = getRouletteColor(num);
                    const cls =
                      col === 'green'
                        ? 'bg-emerald-700 border-emerald-500'
                        : col === 'red'
                        ? 'bg-[#A61B26] border-red-800'
                        : 'bg-[#181C24] border-slate-700';
                    return (
                      <span
                        key={`${num}-${idx}`}
                        className={`inline-flex h-6 min-w-[24px] px-1 items-center justify-center rounded border font-mono text-[10px] font-bold text-white tabular-nums ${cls} ${
                          idx === 0 ? 'ring-1 ring-amber-400' : ''
                        }`}
                      >
                        {num}
                      </span>
                    );
                  })}
                  {parsedNumbers.length > 60 && (
                    <span className="self-center px-1.5 font-mono text-[10px] text-slate-400">
                      +{parsedNumbers.length - 60} mais antigos
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {providerNotes && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-800/60 bg-emerald-950/30 p-2.5 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{providerNotes}</span>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-lg border border-red-900/60 bg-red-950/40 p-2.5 text-xs text-red-200">
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={handleStartEmpty}
            disabled={isAnalyzing}
            className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer"
          >
            Começar sem print (marcar na mesa)
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isAnalyzing || parsedNumbers.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Confirmar Mesa e Iniciar Sessão (0% limpo)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
