import React, { useState } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  UserCheck
} from 'lucide-react';
import {
  getCftpAnnualHourLimit,
  getCftpMonthlyHourLimit,
  GlobalConflictSubstituteOption,
  GlobalProfessorConflictLessonSide,
  GlobalProfessorScheduleConflict
} from '../utils/cftpEquipeScheduler';
import { formatCftpTurmaDisplay } from '../utils/cftpTurmaDisplay';

const formatSideTurma = (side: GlobalProfessorConflictLessonSide): string =>
  side.sourceType === 'CFTP' ? formatCftpTurmaDisplay(side.turma, side.cursoId) : side.turma;

interface GlobalProfessorConflictsBannerProps {
  conflicts: GlobalProfessorScheduleConflict[];
  title?: string;
  subtitle?: string;
  compact?: boolean;
  defaultExpanded?: boolean;
  applyingConflictId?: string | null;
  applyingAll?: boolean;
  onApplySuggestion?: (
    conflict: GlobalProfessorScheduleConflict,
    overrideSub?: GlobalConflictSubstituteOption
  ) => void;
  onApplyAllSuggestions?: (conflicts: GlobalProfessorScheduleConflict[]) => void;
}

const formatBrDate = (iso?: string): string => {
  if (!iso) return '—';
  const clean = iso.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const formatWeekdayShort = (iso?: string): string => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  if (isNaN(d.getTime())) return '';
  const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  return days[d.getUTCDay()] || '';
};

const getScopeBadgeClass = (scopeType: GlobalProfessorScheduleConflict['scopeType']): string => {
  if (scopeType === 'ENTRE_CFTPS') {
    return 'bg-rose-600 text-white border-rose-400';
  }
  if (scopeType === 'MESMO_CFTP_OUTRA_MATERIA') {
    return 'bg-fuchsia-600 text-white border-fuchsia-400';
  }
  if (scopeType === 'CFTP_E_CCT') {
    return 'bg-purple-600 text-white border-purple-400';
  }
  return 'bg-amber-600 text-slate-950 border-amber-400';
};

const renderLessonSideBox = (
  side: GlobalProfessorConflictLessonSide,
  role: 'ALTERADA' | 'MANTIDA',
  label: string
) => {
  const isAltered = role === 'ALTERADA';
  return (
    <div
      className={`rounded-xl p-3 border space-y-1.5 ${
        isAltered
          ? 'bg-rose-950/60 border-rose-500/70 shadow-inner'
          : 'bg-slate-900/90 border-emerald-500/40'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
          {label}
          {side.isDraft ? ' (Em edição)' : ''}
        </span>
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wide border ${
            isAltered
              ? 'bg-rose-600 text-white border-rose-400'
              : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
          }`}
        >
          {isAltered ? 'Turma a ser alterada' : 'Turma mantida'}
        </span>
      </div>

      <div className="text-xs font-black text-white leading-snug">{side.cursoNome}</div>

      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-200 font-mono font-black">
          Turma {formatSideTurma(side)}
        </span>
        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-cyan-300 font-mono font-bold">
          {side.materia}
        </span>
        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200 font-mono font-bold">
          {side.posto === 'CCT' ? 'CCT' : `Posto P${side.posto}`}
        </span>
        {side.equipeApelido && (
          <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700 text-slate-300 font-semibold">
            Equipe {side.equipeApelido}
          </span>
        )}
      </div>

      <div className="text-[11px] text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
        <span className="inline-flex items-center gap-1 font-mono">
          <Calendar className="w-3 h-3 text-rose-400" />
          {formatBrDate(side.data)} ({formatWeekdayShort(side.data)})
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-amber-300 font-bold">
          <Clock className="w-3 h-3 text-amber-400" />
          {side.ordinalLabel ? `${side.ordinalLabel} • ` : ''}
          {side.horario}
        </span>
        {side.sala && (
          <span className="inline-flex items-center gap-1 text-slate-400">
            <MapPin className="w-3 h-3 text-slate-400" />
            Sala {side.sala}
          </span>
        )}
      </div>

      {side.disciplina && side.disciplina.toUpperCase() !== side.materia.toUpperCase() && (
        <div className="text-[10px] text-slate-400 truncate" title={side.disciplina}>
          Disciplina: <span className="text-slate-200 font-semibold">{side.disciplina}</span>
        </div>
      )}
    </div>
  );
};

export const GlobalProfessorConflictsBanner: React.FC<GlobalProfessorConflictsBannerProps> = ({
  conflicts,
  title = 'ALERTA CRÍTICO — Conflito de Horário do Mesmo Professor em Turmas Diferentes',
  subtitle = 'O mesmo docente foi escalado no mesmo dia e horário em aulas distintas (mesmo CFTP, outra matéria, outro CFTP ou CCT). Confira abaixo os dados exatos das aulas, qual turma será alterada e o docente substituto indicado.',
  compact = false,
  defaultExpanded = true,
  applyingConflictId = null,
  applyingAll = false,
  onApplySuggestion,
  onApplyAllSuggestions
}) => {
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);
  const [showAllItems, setShowAllItems] = useState<boolean>(false);

  if (!conflicts || conflicts.length === 0) return null;

  const autoApplicableConflicts = conflicts.filter((c) => c.suggestion.canAutoApply);
  const crossCftpCount = conflicts.filter((c) => c.scopeType === 'ENTRE_CFTPS').length;
  const crossSubjectCount = conflicts.filter((c) => c.scopeType === 'MESMO_CFTP_OUTRA_MATERIA').length;
  const cctCount = conflicts.filter((c) => c.scopeType === 'CFTP_E_CCT').length;
  const sameCftpCount = conflicts.filter((c) => c.scopeType === 'MESMO_CFTP_MESMA_MATERIA').length;

  const maxVisibleInitial = compact ? 3 : 6;
  const visibleList = showAllItems ? conflicts : conflicts.slice(0, maxVisibleInitial);

  return (
    <div className="bg-rose-950/75 border-2 border-rose-500 rounded-2xl overflow-hidden shadow-xl shadow-rose-950/50">
      {/* Cabeçalho Incisivo */}
      <div className="px-4 py-3.5 bg-gradient-to-r from-rose-900/90 via-rose-950/95 to-slate-950/95 border-b border-rose-500/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-lg shadow-rose-600/40 animate-pulse">
            <AlertOctagon className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-black text-white uppercase tracking-wide">{title}</h3>
              <span className="px-2.5 py-0.5 rounded-md bg-rose-600 text-white font-mono text-xs font-black border border-rose-400">
                {conflicts.length} CONFLITO{conflicts.length > 1 ? 'S' : ''}
              </span>
            </div>
            <p className="text-[11px] text-rose-100/90 leading-relaxed max-w-4xl">{subtitle}</p>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px] font-bold">
              {crossCftpCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-rose-600/90 text-white border border-rose-400">
                  {crossCftpCount} entre CFTPs diferentes
                </span>
              )}
              {crossSubjectCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-fuchsia-600/90 text-white border border-fuchsia-400">
                  {crossSubjectCount} entre matérias diferentes
                </span>
              )}
              {cctCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-purple-600/90 text-white border border-purple-400">
                  {cctCount} com Calendário CCT
                </span>
              )}
              {sameCftpCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-amber-500/90 text-slate-950 border border-amber-300">
                  {sameCftpCount} no mesmo CFTP (turmas distintas)
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onApplyAllSuggestions && autoApplicableConflicts.length > 0 && (
            <button
              type="button"
              disabled={applyingAll || Boolean(applyingConflictId)}
              onClick={() => onApplyAllSuggestions(autoApplicableConflicts)}
              className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs shadow-lg flex items-center gap-1.5 transition whitespace-nowrap"
            >
              {applyingAll ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {applyingAll
                  ? 'Aplicando substituições...'
                  : `Aplicar Todas as Substituições (${autoApplicableConflicts.length})`}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-rose-500/50 text-rose-100 text-xs font-bold flex items-center gap-1.5 transition"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            <span>{expanded ? 'Recolher detalhes' : 'Ver detalhes e sugestões'}</span>
          </button>
        </div>
      </div>

      {/* Lista detalhada dos conflitos + alterações sugeridas */}
      {expanded && (
        <div className="p-4 space-y-4">
          {visibleList.map((conflict, idx) => {
            const { suggestion } = conflict;
            const sub = suggestion.substituto;
            const isApplyingThis = applyingConflictId === conflict.id;

            return (
              <div
                key={conflict.id}
                className="bg-slate-950/95 border border-rose-500/60 rounded-xl p-4 space-y-3.5 shadow-md"
              >
                {/* Faixa superior do conflito: Professor + Data/Hora + Escopo */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-rose-500/30">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-mono text-[10px] font-black">
                      #{idx + 1}
                    </span>
                    <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                    <span className="text-xs font-black text-white">
                      {conflict.professorNome}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 font-mono text-[10px] font-black text-amber-300">
                      [{conflict.professorSigla}]
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[10px] text-slate-300">
                      Prof {conflict.professorNivel}
                    </span>
                    {conflict.professorLotacao && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300">
                        {conflict.professorLotacao}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded bg-slate-900 border border-rose-500/40 font-mono text-[11px] font-black text-rose-200">
                      {formatBrDate(conflict.data)} ({formatWeekdayShort(conflict.data)}) • {conflict.horario}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${getScopeBadgeClass(
                        conflict.scopeType
                      )}`}
                    >
                      {conflict.scopeLabel}
                    </span>
                  </div>
                </div>

                {/* Comparativo exato das duas aulas em conflito */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {renderLessonSideBox(
                    conflict.aulaA,
                    suggestion.targetSide === 'A' ? 'ALTERADA' : 'MANTIDA',
                    'Aula em Conflito 1'
                  )}
                  {renderLessonSideBox(
                    conflict.aulaB,
                    suggestion.targetSide === 'B' ? 'ALTERADA' : 'MANTIDA',
                    'Aula em Conflito 2'
                  )}
                </div>

                {/* Bloco de Alteração Sugerida entre os Docentes */}
                <div
                  className={`rounded-xl p-3.5 border space-y-2.5 ${
                    sub
                      ? 'bg-emerald-950/40 border-emerald-500/50'
                      : 'bg-amber-950/50 border-amber-500/60'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers
                        className={`w-4 h-4 shrink-0 ${sub ? 'text-emerald-400' : 'text-amber-400'}`}
                      />
                      <span
                        className={`text-xs font-black uppercase tracking-wide ${
                          sub ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {sub
                          ? 'Alteração Sugerida entre os Docentes'
                          : 'Ação Manual Necessária — Sem Substituto Automático Livre'}
                      </span>
                    </div>

                    {sub && onApplySuggestion && suggestion.canAutoApply && (
                      <button
                        type="button"
                        disabled={isApplyingThis || applyingAll}
                        onClick={() => onApplySuggestion(conflict)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-[11px] flex items-center gap-1.5 shadow transition whitespace-nowrap"
                      >
                        {isApplyingThis ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isApplyingThis
                            ? 'Aplicando...'
                            : `Aplicar Substituição na Turma ${formatSideTurma(suggestion.turmaAlterada)}`}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Resumo cirúrgico: Qual turma será alterada + Quem sai + Quem entra */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
                    <div className="bg-slate-950/80 border border-rose-500/40 rounded-lg p-2.5 space-y-0.5">
                      <div className="text-[10px] font-bold uppercase text-rose-300">
                        Turma que será alterada
                      </div>
                      <div className="font-black text-white">
                        Turma {formatSideTurma(suggestion.turmaAlterada)}{' '}
                        <span className="font-mono text-amber-300">
                          ({suggestion.turmaAlterada.materia} • P{suggestion.turmaAlterada.posto})
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-300">
                        {suggestion.turmaAlterada.cursoNome}
                        {suggestion.turmaAlterada.equipeApelido
                          ? ` • Equipe ${suggestion.turmaAlterada.equipeApelido}`
                          : ''}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {formatBrDate(suggestion.turmaAlterada.data)} • {suggestion.turmaAlterada.horario}
                        {suggestion.turmaAlterada.sala ? ` • Sala ${suggestion.turmaAlterada.sala}` : ''}
                      </div>
                    </div>

                    <div className="bg-slate-950/80 border border-slate-700 rounded-lg p-2.5 space-y-0.5">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Docente mantido na outra turma
                      </div>
                      <div className="font-black text-slate-100">
                        {conflict.professorNome}{' '}
                        <span className="font-mono text-amber-300">[{conflict.professorSigla}]</span>
                      </div>
                      <div className="text-[10px] text-emerald-300">
                        Permanece na <strong>Turma {formatSideTurma(suggestion.turmaMantida)}</strong> (
                        {suggestion.turmaMantida.cursoNome} • {suggestion.turmaMantida.materia}
                        {suggestion.turmaMantida.posto !== 'CCT'
                          ? ` • P${suggestion.turmaMantida.posto}`
                          : ' • CCT'}
                        )
                      </div>
                    </div>

                    <div
                      className={`rounded-lg p-2.5 space-y-0.5 border ${
                        sub
                          ? 'bg-emerald-950/60 border-emerald-500/50'
                          : 'bg-amber-950/60 border-amber-500/50'
                      }`}
                    >
                      <div
                        className={`text-[10px] font-bold uppercase ${
                          sub ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        Professor que irá substituir
                      </div>
                      {sub ? (
                        <>
                          <div className="font-black text-white flex flex-wrap items-center gap-1">
                            <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>{sub.professorNome}</span>
                            <span className="font-mono text-emerald-300">[{sub.professorSigla}]</span>
                          </div>
                          <div className="text-[10px] text-slate-200 font-mono">
                            Prof {sub.nivel} • {sub.lotacao || 'RMBH'} • Mês: {sub.horasMesAntes}h{' '}
                            <ArrowRight className="w-2.5 h-2.5 inline text-emerald-400" />{' '}
                            <strong
                              className={
                                sub.excedeMensal ? 'text-amber-300' : 'text-emerald-300'
                              }
                            >
                              {sub.horasMesDepois}h/{sub.limiteMensal || getCftpMonthlyHourLimit(conflict.data)}h
                            </strong>{' '}
                            • Ano: {sub.horasAnoDepois}h/{sub.limiteAnual || getCftpAnnualHourLimit(conflict.data)}h
                          </div>
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {sub.naPortaria && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-[9px] font-bold text-emerald-200">
                                Portaria
                              </span>
                            )}
                            {sub.interiorDisponivel && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-700 text-[9px] font-bold text-white">
                                Interior disponível
                              </span>
                            )}
                            {sub.excedeMensal && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-[9px] font-bold text-amber-200">
                                Autorizou exceder {sub.limiteMensal || getCftpMonthlyHourLimit(conflict.data)}h/mês
                              </span>
                            )}
                            {sub.horarioIndisponivel && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-[9px] font-bold text-rose-200">
                                Horário marcado como indisponível
                              </span>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="text-[11px] font-bold text-amber-200">
                          Nenhum docente substituto elegível livre encontrado neste horário.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Justificativa completa segundo todas as regras */}
                  <p className="text-[11px] text-slate-200/95 leading-relaxed bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                    <strong className="text-slate-100">Critério aplicado:</strong>{' '}
                    {suggestion.justificativaTecnica}
                  </p>

                  {/* Opções alternativas de substituto (caso existam) */}
                  {suggestion.alternativas.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-300 pt-0.5">
                      <span className="font-bold text-slate-400">Outras opções elegíveis:</span>
                      {suggestion.alternativas.map((alt) => (
                        <span
                          key={alt.professorId}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700"
                        >
                          <span className="font-mono font-bold text-amber-300">
                            [{alt.professorSigla}]
                          </span>
                          <span className="font-semibold text-slate-200">{alt.professorNome}</span>
                          <span className="font-mono text-slate-400">
                            ({alt.horasMesDepois}h/mês)
                          </span>
                          {onApplySuggestion && suggestion.canAutoApply && (
                            <button
                              type="button"
                              disabled={isApplyingThis || applyingAll}
                              onClick={() => onApplySuggestion(conflict, alt)}
                              className="ml-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-emerald-600 text-emerald-300 hover:text-white font-bold transition"
                              title={`Substituir por ${alt.professorNome} na Turma ${formatSideTurma(suggestion.turmaAlterada)}`}
                            >
                              Usar
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {conflicts.length > maxVisibleInitial && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setShowAllItems((prev) => !prev)}
                className="px-4 py-1.5 rounded-xl bg-rose-900/60 hover:bg-rose-800/80 border border-rose-500/50 text-rose-100 text-xs font-bold transition"
              >
                {showAllItems
                  ? 'Mostrar menos conflitos'
                  : `Exibir todos os ${conflicts.length} conflitos (+${conflicts.length - maxVisibleInitial})`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
