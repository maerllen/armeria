import React, { useEffect, useMemo, useState } from 'react';
import { Calendar as CalendarIcon, CheckCircle2, FileText, Layers, Printer, X } from 'lucide-react';

export interface PrintEscalaOptions {
  startYear: number;
  startMonth: number; // 1..12
  endYear: number;
  endMonth: number; // 1..12
  incluirComponentes: boolean;
}

interface ModalImprimirEscalaProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (options: PrintEscalaOptions) => void;
  currentViewYear: number;
  currentViewMonth: number; // 1..12
  scaleTitle: string;
  filterLabel?: string;
}

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
];

export function enumerateYearMonths(
  startYear: number,
  startMonth: number,
  endYear: number,
  endMonth: number
): Array<{ year: number; month: number }> {
  const result: Array<{ year: number; month: number }> = [];
  let y = startYear;
  let m = startMonth;
  let guard = 0;
  while ((y < endYear || (y === endYear && m <= endMonth)) && guard < 36) {
    result.push({ year: y, month: m });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return result;
}

export const ModalImprimirEscala: React.FC<ModalImprimirEscalaProps> = ({
  isOpen,
  onClose,
  onConfirm,
  currentViewYear,
  currentViewMonth,
  scaleTitle,
  filterLabel
}) => {
  const today = useMemo(() => new Date(), []);
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth() + 1;

  const [periodMode, setPeriodMode] = useState<'MES_ATUAL' | 'PERIODO'>('MES_ATUAL');
  const [singleTarget, setSingleTarget] = useState<'EXIBIDO' | 'VIGENTE'>('EXIBIDO');
  const [startMonth, setStartMonth] = useState<number>(currentViewMonth);
  const [startYear, setStartYear] = useState<number>(currentViewYear);
  const [endMonth, setEndMonth] = useState<number>(currentViewMonth);
  const [endYear, setEndYear] = useState<number>(currentViewYear);
  const [incluirComponentes, setIncluirComponentes] = useState<boolean>(true);

  useEffect(() => {
    if (!isOpen) return;
    setPeriodMode('MES_ATUAL');
    setSingleTarget('EXIBIDO');
    setStartMonth(currentViewMonth);
    setStartYear(currentViewYear);
    setEndMonth(currentViewMonth);
    setEndYear(currentViewYear);
    setIncluirComponentes(true);
  }, [isOpen, currentViewMonth, currentViewYear]);

  const yearOptions = useMemo(() => {
    const baseMin = Math.min(todayYear, currentViewYear, startYear, endYear) - 2;
    const baseMax = Math.max(todayYear, currentViewYear, startYear, endYear) + 5;
    const list: number[] = [];
    for (let y = baseMin; y <= baseMax; y += 1) list.push(y);
    return list;
  }, [todayYear, currentViewYear, startYear, endYear]);

  const isViewingDifferentFromToday =
    currentViewYear !== todayYear || currentViewMonth !== todayMonth;

  const effectiveRange = useMemo(() => {
    if (periodMode === 'MES_ATUAL') {
      const y = singleTarget === 'VIGENTE' ? todayYear : currentViewYear;
      const m = singleTarget === 'VIGENTE' ? todayMonth : currentViewMonth;
      return { startYear: y, startMonth: m, endYear: y, endMonth: m };
    }
    return { startYear, startMonth, endYear, endMonth };
  }, [
    periodMode,
    singleTarget,
    todayYear,
    todayMonth,
    currentViewYear,
    currentViewMonth,
    startYear,
    startMonth,
    endYear,
    endMonth
  ]);

  const monthCount = useMemo(() => {
    const startTotal = effectiveRange.startYear * 12 + (effectiveRange.startMonth - 1);
    const endTotal = effectiveRange.endYear * 12 + (effectiveRange.endMonth - 1);
    if (endTotal < startTotal) return 0;
    return endTotal - startTotal + 1;
  }, [effectiveRange]);

  const validationError = useMemo(() => {
    if (monthCount <= 0) {
      return 'O mês/ano final deve ser igual ou posterior ao mês/ano de início.';
    }
    if (monthCount > 24) {
      return 'Selecione um intervalo de no máximo 24 meses por impressão.';
    }
    return null;
  }, [monthCount]);

  if (!isOpen) return null;

  const applyQuickDuration = (monthsToAdd: number) => {
    const startTotal = startYear * 12 + (startMonth - 1);
    const endTotal = startTotal + monthsToAdd - 1;
    setEndYear(Math.floor(endTotal / 12));
    setEndMonth((endTotal % 12) + 1);
  };

  const formatMonthYear = (m: number, y: number) => `${MONTH_NAMES_PT[m - 1] || m} / ${y}`;

  const totalPagesEstimate = monthCount * (incluirComponentes ? 2 : 1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validationError) return;
    onConfirm({
      startYear: effectiveRange.startYear,
      startMonth: effectiveRange.startMonth,
      endYear: effectiveRange.endYear,
      endMonth: effectiveRange.endMonth,
      incluirComponentes
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-imprimir-escala-title"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h2 id="modal-imprimir-escala-title" className="text-base font-bold text-slate-100">
                Opções de Impressão da Escala
              </h2>
              <p className="text-xs text-slate-400 truncate max-w-sm">{scaleTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* 1. Período */}
          <div className="space-y-2.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <CalendarIcon className="w-3.5 h-3.5 text-amber-400" />
              <span>1. Período de Impressão</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPeriodMode('MES_ATUAL')}
                className={`text-left p-3 rounded-xl border transition ${
                  periodMode === 'MES_ATUAL'
                    ? 'bg-amber-500/15 border-amber-500/60 text-slate-100 ring-1 ring-amber-500/40'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">Mês Atual</span>
                  {periodMode === 'MES_ATUAL' && (
                    <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Imprimir somente{' '}
                  <strong className="text-slate-200">
                    {singleTarget === 'VIGENTE'
                      ? formatMonthYear(todayMonth, todayYear)
                      : formatMonthYear(currentViewMonth, currentViewYear)}
                  </strong>
                </p>
              </button>

              <button
                type="button"
                onClick={() => setPeriodMode('PERIODO')}
                className={`text-left p-3 rounded-xl border transition ${
                  periodMode === 'PERIODO'
                    ? 'bg-amber-500/15 border-amber-500/60 text-slate-100 ring-1 ring-amber-500/40'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">Vários Meses (Período)</span>
                  {periodMode === 'PERIODO' && (
                    <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Escolher mês/ano de início e mês/ano final
                </p>
              </button>
            </div>

            {periodMode === 'MES_ATUAL' && isViewingDifferentFromToday && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                <span className="text-slate-400">Qual mês imprimir:</span>
                <button
                  type="button"
                  onClick={() => setSingleTarget('EXIBIDO')}
                  className={`px-2.5 py-1 rounded-lg border font-semibold transition ${
                    singleTarget === 'EXIBIDO'
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Em exibição ({formatMonthYear(currentViewMonth, currentViewYear)})
                </button>
                <button
                  type="button"
                  onClick={() => setSingleTarget('VIGENTE')}
                  className={`px-2.5 py-1 rounded-lg border font-semibold transition ${
                    singleTarget === 'VIGENTE'
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Mês vigente ({formatMonthYear(todayMonth, todayYear)})
                </button>
              </div>
            )}

            {periodMode === 'PERIODO' && (
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Início */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold uppercase text-slate-400">
                      Mês e Ano de Início
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      <select
                        value={startMonth}
                        onChange={(e) => setStartMonth(Number(e.target.value))}
                        className="col-span-2 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                      >
                        {MONTH_NAMES_PT.map((name, idx) => (
                          <option key={name} value={idx + 1}>
                            {name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={startYear}
                        onChange={(e) => setStartYear(Number(e.target.value))}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-500"
                      >
                        {yearOptions.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Fim */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold uppercase text-slate-400">
                      Mês e Ano Final
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      <select
                        value={endMonth}
                        onChange={(e) => setEndMonth(Number(e.target.value))}
                        className="col-span-2 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                      >
                        {MONTH_NAMES_PT.map((name, idx) => (
                          <option key={name} value={idx + 1}>
                            {name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={endYear}
                        onChange={(e) => setEndYear(Number(e.target.value))}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-500"
                      >
                        {yearOptions.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Atalhos rápidos */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/80">
                  <span className="text-[10px] text-slate-400 mr-1">Atalhos a partir do início:</span>
                  {[
                    { label: '2 meses', count: 2 },
                    { label: '3 meses', count: 3 },
                    { label: '6 meses', count: 6 },
                    { label: '12 meses', count: 12 }
                  ].map((preset) => (
                    <button
                      key={preset.count}
                      type="button"
                      onClick={() => applyQuickDuration(preset.count)}
                      className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-semibold text-slate-300 transition"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {validationError && (
                  <p className="text-xs text-rose-400 font-semibold">{validationError}</p>
                )}
              </div>
            )}
          </div>

          {/* 2. Conteúdo */}
          <div className="space-y-2.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              <span>2. Conteúdo a Imprimir</span>
            </label>

            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => setIncluirComponentes(true)}
                className={`text-left p-3.5 rounded-xl border transition ${
                  incluirComponentes
                    ? 'bg-cyan-500/15 border-cyan-500/60 text-slate-100 ring-1 ring-cyan-500/35'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-cyan-400" />
                    <span>Escala (Calendário) e Componentes / Integrantes</span>
                  </span>
                  {incluirComponentes && (
                    <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Imprime em <strong>páginas separadas</strong>: uma página exclusiva com o calendário e outra página com as equipes/plantonistas, integrantes e informações de férias/afastamentos do mês em cada equipe.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setIncluirComponentes(false)}
                className={`text-left p-3.5 rounded-xl border transition ${
                  !incluirComponentes
                    ? 'bg-cyan-500/15 border-cyan-500/60 text-slate-100 ring-1 ring-cyan-500/35'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <CalendarIcon className="w-4 h-4 text-amber-400" />
                    <span>Somente o Calendário</span>
                  </span>
                  {!incluirComponentes && (
                    <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Imprime apenas o(s) calendário(s) mensal(is) da escala (1 mês por página), sem a página de relação de integrantes.
                </p>
              </button>
            </div>
          </div>

          {/* Resumo */}
          {!validationError && (
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-300 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-slate-100">
                    {monthCount === 1
                      ? formatMonthYear(effectiveRange.startMonth, effectiveRange.startYear)
                      : `${formatMonthYear(effectiveRange.startMonth, effectiveRange.startYear)} até ${formatMonthYear(effectiveRange.endMonth, effectiveRange.endYear)}`}
                  </strong>{' '}
                  ({monthCount} {monthCount === 1 ? 'mês' : 'meses'})
                </span>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 font-mono font-bold text-[11px]">
                  {totalPagesEstimate} {totalPagesEstimate === 1 ? 'página' : 'páginas'}
                </span>
              </div>
              {filterLabel && (
                <div className="text-[11px] text-emerald-300">
                  Filtro ativo mantido na impressão: <strong>{filterLabel}</strong>
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={Boolean(validationError)}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-bold transition shadow"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir Escala</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
