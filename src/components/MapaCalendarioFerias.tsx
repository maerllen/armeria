import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { EquipeUnidade, FeriasTipo, User, UsuarioFerias } from '../types';
import {
  HolidayLocationContext,
  calculateFeriasPremioReturnDate,
  calculateReturnDateFromBusinessDays,
  detectFeriasTeamConflicts,
  findSuggestedGreenVacationStarts,
  formatDateBr,
  getHolidayName,
  isBusinessDay
} from '../utils/plantaoSchedule';

interface MapaCalendarioFeriasProps {
  targetUser: { id: string; name: string; masp?: string };
  tipo: FeriasTipo;
  durationDays: number; // 10, 15 ou 25 dias úteis (REGULAMENTAR) ou dias corridos (PREMIO)
  anoReferencia: number;
  selectedStart: string;
  selectedReturn: string;
  ownFeriasList: UsuarioFerias[];
  unitEquipes: EquipeUnidade[];
  unitFeriasList: UsuarioFerias[];
  allUsersById: Map<string, User>;
  location?: HolidayLocationContext;
  excludeFeriasId?: string;
  disabled?: boolean;
  hasActiveConflict?: boolean;
  onSelectStartDate: (isoDate: string) => void;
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

const WEEKDAYS_SHORT_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function toIsoDate(year: number, month1To12: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month1To12).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const MapaCalendarioFerias: React.FC<MapaCalendarioFeriasProps> = ({
  targetUser,
  tipo,
  durationDays,
  anoReferencia,
  selectedStart,
  selectedReturn,
  ownFeriasList,
  unitEquipes,
  unitFeriasList,
  allUsersById,
  location,
  excludeFeriasId,
  disabled = false,
  hasActiveConflict = false,
  onSelectStartDate
}) => {
  const initialMonth = useMemo(() => {
    const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(selectedStart || '');
    if (m && Number(m[1]) === anoReferencia) return Number(m[2]);
    const now = new Date();
    if (now.getFullYear() === anoReferencia) return now.getMonth() + 1;
    return 1;
  }, [selectedStart, anoReferencia]);

  const [viewYear, setViewYear] = useState<number>(anoReferencia);
  const [viewMonth, setViewMonth] = useState<number>(initialMonth);

  useEffect(() => {
    const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(selectedStart || '');
    if (m) {
      setViewYear(Number(m[1]));
      setViewMonth(Number(m[2]));
    } else {
      setViewYear(anoReferencia);
    }
  }, [selectedStart, anoReferencia]);

  // Colegas da mesma equipe do usuário alvo
  const teammateIds = useMemo(() => {
    const set = new Set<string>();
    for (const eq of unitEquipes || []) {
      const belongs = (eq.membros || []).some((m) => String(m.userId) === String(targetUser.id));
      if (!belongs) continue;
      for (const m of eq.membros || []) {
        if (String(m.userId) !== String(targetUser.id)) {
          set.add(String(m.userId));
        }
      }
    }
    return set;
  }, [unitEquipes, targetUser.id]);

  const ownOtherFerias = useMemo(
    () => (ownFeriasList || []).filter((f) => f.id !== excludeFeriasId),
    [ownFeriasList, excludeFeriasId]
  );

  const teammateFerias = useMemo(
    () =>
      (unitFeriasList || []).filter(
        (f) => f.id !== excludeFeriasId && teammateIds.has(String(f.userId))
      ),
    [unitFeriasList, teammateIds, excludeFeriasId]
  );

  const suggestions = useMemo(() => {
    if (disabled || durationDays <= 0) return [];
    return findSuggestedGreenVacationStarts({
      targetUser,
      tipo,
      durationDays,
      anoReferencia,
      preferredStartDate: selectedStart,
      ownFeriasList,
      unitEquipes,
      unitFeriasList,
      allUsersById,
      location,
      excludeFeriasId,
      maxSuggestions: 4
    });
  }, [
    disabled,
    durationDays,
    targetUser,
    tipo,
    anoReferencia,
    selectedStart,
    ownFeriasList,
    unitEquipes,
    unitFeriasList,
    allUsersById,
    location,
    excludeFeriasId
  ]);

  const calendarCells = useMemo(() => {
    const firstDayUtc = new Date(Date.UTC(viewYear, viewMonth - 1, 1));
    const startWeekday = firstDayUtc.getUTCDay(); // 0=Dom..6=Sab
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();

    const cells: Array<{
      iso: string | null;
      day: number | null;
      status:
        | 'EMPTY'
        | 'GREEN_POSSIBLE'
        | 'OWN_EXISTING'
        | 'TEAMMATE_DAY'
        | 'WOULD_CONFLICT'
        | 'NON_BUSINESS';
      isSelectedStart: boolean;
      isSelectedRange: boolean;
      isSelectedReturn: boolean;
      holidayName: string | null;
      tooltip: string;
    }> = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({
        iso: null,
        day: null,
        status: 'EMPTY',
        isSelectedStart: false,
        isSelectedRange: false,
        isSelectedReturn: false,
        holidayName: null,
        tooltip: ''
      });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = toIsoDate(viewYear, viewMonth, day);
      const holidayName = getHolidayName(iso, location);
      const business = isBusinessDay(iso, location);

      const isSelectedStart = Boolean(selectedStart && iso === selectedStart);
      const isSelectedReturn = Boolean(selectedReturn && iso === selectedReturn);
      const isSelectedRange = Boolean(
        selectedStart && selectedReturn && iso >= selectedStart && iso < selectedReturn
      );

      const ownOnDay = ownOtherFerias.find((f) => iso >= f.dataInicio && iso < f.dataRetorno);
      const teammatesOnDay = teammateFerias.filter((f) => iso >= f.dataInicio && iso < f.dataRetorno);

      let status:
        | 'GREEN_POSSIBLE'
        | 'OWN_EXISTING'
        | 'TEAMMATE_DAY'
        | 'WOULD_CONFLICT'
        | 'NON_BUSINESS' = 'NON_BUSINESS';
      let tooltip = `${formatDateBr(iso)}`;

      if (ownOnDay) {
        status = 'OWN_EXISTING';
        tooltip = `${formatDateBr(iso)} — Já consta em seu pedido de férias (${formatDateBr(ownOnDay.dataInicio)} a ${formatDateBr(ownOnDay.dataRetorno)})`;
      } else if (teammatesOnDay.length > 0) {
        status = 'TEAMMATE_DAY';
        const names = teammatesOnDay
          .map((t) => allUsersById.get(String(t.userId))?.name || t.userName || 'Colega')
          .join(', ');
        tooltip = `${formatDateBr(iso)} — Colega da equipe em férias: ${names}`;
      } else if (tipo === 'REGULAMENTAR' && !business) {
        status = 'NON_BUSINESS';
        tooltip = holidayName
          ? `${formatDateBr(iso)} — Feriado bancário: ${holidayName}`
          : `${formatDateBr(iso)} — Fim de semana (dia não útil)`;
      } else if (disabled || durationDays <= 0) {
        status = 'NON_BUSINESS';
        tooltip = `${formatDateBr(iso)} — Pedido anual completo`;
      } else {
        // Verifica se iniciar o período de durationDays nesta data é totalmente livre
        const candReturn =
          tipo === 'PREMIO'
            ? calculateFeriasPremioReturnDate(iso, durationDays, location).dataRetorno
            : calculateReturnDateFromBusinessDays(iso, durationDays, location);

        const overlapsOwn = ownOtherFerias.some(
          (f) => f.dataInicio < candReturn && f.dataRetorno > iso
        );
        const conflict = detectFeriasTeamConflicts({
          targetUser,
          equipes: unitEquipes,
          feriasList: unitFeriasList,
          allUsersById,
          candidateStart: iso,
          candidateReturn: candReturn,
          excludeFeriasId
        });

        if (overlapsOwn) {
          status = 'WOULD_CONFLICT';
          tooltip = `${formatDateBr(iso)} — Retorno em ${formatDateBr(candReturn)} sobrepõe outro período seu já lançado`;
        } else if (conflict.hasConflict) {
          status = 'WOULD_CONFLICT';
          tooltip = `${formatDateBr(iso)} — Iniciar aqui (${formatDateBr(iso)} → ${formatDateBr(candReturn)}) gera conflito na equipe`;
        } else {
          status = 'GREEN_POSSIBLE';
          tooltip = `${formatDateBr(iso)} — Data disponível! Clique para sair neste dia (${durationDays} ${tipo === 'PREMIO' ? 'corridos' : 'úteis'}, retorno em ${formatDateBr(candReturn)})`;
        }
      }

      cells.push({
        iso,
        day,
        status,
        isSelectedStart,
        isSelectedRange,
        isSelectedReturn,
        holidayName,
        tooltip
      });
    }

    return cells;
  }, [
    viewYear,
    viewMonth,
    location,
    selectedStart,
    selectedReturn,
    ownOtherFerias,
    teammateFerias,
    allUsersById,
    tipo,
    disabled,
    durationDays,
    targetUser,
    unitEquipes,
    unitFeriasList,
    excludeFeriasId
  ]);

  const greenCountInMonth = useMemo(
    () => calendarCells.filter((c) => c.status === 'GREEN_POSSIBLE').length,
    [calendarCells]
  );

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-bold text-slate-100">
            Mapa de Datas Possíveis ({durationDays > 0 ? `${durationDays} ${tipo === 'PREMIO' ? 'dias corridos' : 'dias úteis'}` : 'Completo'})
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrevMonth}
            className="p-1 rounded-lg bg-slate-950 border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 transition"
            title="Mês anterior"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <select
            value={viewMonth}
            onChange={(e) => setViewMonth(Number(e.target.value))}
            className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-100 focus:outline-none focus:border-emerald-500"
          >
            {MONTH_NAMES_PT.map((label, idx) => (
              <option key={label} value={idx + 1}>
                {label}
              </option>
            ))}
          </select>
          <span className="text-xs font-mono font-bold text-amber-300 px-1">{viewYear}</span>
          <button
            type="button"
            onClick={handleNextMonth}
            className="p-1 rounded-lg bg-slate-950 border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 transition"
            title="Próximo mês"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Sugestões automáticas de datas verdes sem conflito */}
      {!disabled && suggestions.length > 0 && (
        <div
          className={`rounded-xl px-3 py-2 border space-y-1.5 ${
            hasActiveConflict
              ? 'bg-emerald-500/15 border-emerald-500/50'
              : 'bg-emerald-950/30 border-emerald-500/30'
          }`}
        >
          <div className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>
              {hasActiveConflict
                ? 'Sugestão de mudança (datas disponíveis em verde sem conflito na equipe):'
                : `Sugestões de saída livre em ${anoReferencia} (${greenCountInMonth} dia(s) verde(s) neste mês):`}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((sug) => {
              const isCurrent = sug.dataInicio === selectedStart;
              return (
                <button
                  key={sug.dataInicio}
                  type="button"
                  onClick={() => {
                    onSelectStartDate(sug.dataInicio);
                    const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(sug.dataInicio);
                    if (m) {
                      setViewYear(Number(m[1]));
                      setViewMonth(Number(m[2]));
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border transition ${
                    isCurrent
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow'
                      : 'bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-200 border-emerald-500/40'
                  }`}
                >
                  {formatDateBr(sug.dataInicio)} &rarr; {formatDateBr(sug.dataRetorno)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Cabeçalho dos dias da semana */}
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS_SHORT_PT.map((wd) => (
          <div key={wd} className="text-[10px] font-bold uppercase text-slate-500 py-1">
            {wd}
          </div>
        ))}

        {calendarCells.map((cell, idx) => {
          if (!cell.iso || cell.day === null) {
            return <div key={`empty-${idx}`} className="h-9" />;
          }

          let cellClasses =
            'bg-slate-950/60 border-slate-800/80 text-slate-500 cursor-not-allowed';

          if (cell.status === 'GREEN_POSSIBLE') {
            cellClasses =
              'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-500/60 text-emerald-200 font-bold cursor-pointer';
          } else if (cell.status === 'OWN_EXISTING') {
            cellClasses =
              'bg-sky-500/20 border-sky-500/50 text-sky-200 font-semibold cursor-not-allowed';
          } else if (cell.status === 'TEAMMATE_DAY') {
            cellClasses =
              'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/40 text-rose-300 cursor-pointer';
          } else if (cell.status === 'WOULD_CONFLICT') {
            cellClasses =
              'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-200 cursor-pointer';
          }

          if (cell.isSelectedRange) {
            cellClasses = hasActiveConflict
              ? 'bg-amber-500/35 border-amber-400 text-white font-bold cursor-pointer'
              : 'bg-emerald-500/45 border-emerald-300 text-white font-bold cursor-pointer';
          }
          if (cell.isSelectedStart) {
            cellClasses = hasActiveConflict
              ? 'bg-amber-500 border-amber-200 text-slate-950 font-black ring-2 ring-amber-300/70 cursor-pointer'
              : 'bg-emerald-400 border-emerald-100 text-slate-950 font-black ring-2 ring-emerald-300/70 cursor-pointer';
          }

          const canClick =
            !disabled &&
            durationDays > 0 &&
            cell.status !== 'OWN_EXISTING' &&
            (tipo === 'PREMIO' || cell.status !== 'NON_BUSINESS');

          return (
            <button
              key={cell.iso}
              type="button"
              disabled={!canClick}
              title={cell.tooltip}
              onClick={() => {
                if (canClick && cell.iso) onSelectStartDate(cell.iso);
              }}
              className={`h-9 rounded-lg border text-[11px] font-mono flex flex-col items-center justify-center leading-none transition relative ${cellClasses}`}
            >
              <span>{cell.day}</span>
              {cell.isSelectedStart && (
                <span className="text-[7px] uppercase font-black tracking-tight mt-0.5">Saída</span>
              )}
              {!cell.isSelectedStart && cell.isSelectedReturn && (
                <span className="text-[7px] uppercase font-black tracking-tight mt-0.5 text-cyan-300">
                  Ret.
                </span>
              )}
              {!cell.isSelectedStart && !cell.isSelectedReturn && cell.holidayName && (
                <span className="text-[7px] uppercase font-bold text-rose-400 mt-0.5">Fer.</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Legenda */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-400 pt-1 border-t border-slate-800/80">
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded bg-emerald-500/35 border border-emerald-400" />
          Data possível (livre)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded bg-emerald-400 border border-emerald-100" />
          Saída selecionada
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded bg-amber-500/25 border border-amber-400" />
          Início com conflito
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded bg-rose-500/25 border border-rose-400" />
          Colega em férias
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded bg-sky-500/25 border border-sky-400" />
          Seu período salvo
        </span>
      </div>
    </div>
  );
};
