import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  Edit3,
  Eye,
  History,
  ListOrdered,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X
} from 'lucide-react';
import type {
  CftpAdequacaoDetalhesResponse,
  CftpAdequacaoResumo,
  CftpAdequacaoStatus,
  CftpModuleScheduleRow
} from '../types';
import { storage } from '../services/storage';
import { showTopAlert } from './TopLayerAlert';
import { formatCftpTurmaDisplay } from '../utils/cftpTurmaDisplay';

interface ModalAdequacaoEstandeCftpProps {
  courseId: string;
  courseLabel?: string;
  initialTab?: 'resumo' | 'grade' | 'historico' | 'prioridades';
  initialResumo?: CftpAdequacaoResumo | null;
  highlightCreationBanner?: boolean;
  onClose: () => void;
  onUpdated?: () => void;
}

export const ADEQUACAO_STATUS_META: Record<
  CftpAdequacaoStatus,
  {
    label: string;
    shortTag: string;
    badgeClass: string;
    calendarTagClass: string;
    dotColor: string;
  }
> = {
  MANTIDA: {
    label: 'Mantida na programação original',
    shortTag: 'ORIG',
    badgeClass: 'bg-slate-800 text-slate-200 border-slate-700',
    calendarTagClass: 'bg-slate-200 text-slate-800 border-slate-400',
    dotColor: '#64748b'
  },
  ANTECIPADA: {
    label: 'Aula antecipada (Manejo)',
    shortTag: 'ANT',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    calendarTagClass: 'bg-cyan-600 text-white border-cyan-700',
    dotColor: '#06b6d4'
  },
  ADIADA: {
    label: 'Aula adiada',
    shortTag: 'ADI',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    calendarTagClass: 'bg-amber-500 text-slate-950 border-amber-600',
    dotColor: '#f59e0b'
  },
  REPROGRAMADA: {
    label: 'Aula reprogramada (Tiro compensado)',
    shortTag: 'REP',
    badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    calendarTagClass: 'bg-indigo-600 text-white border-indigo-700',
    dotColor: '#6366f1'
  },
  ALTERADA_MANUALMENTE: {
    label: 'Alterada manualmente',
    shortTag: 'MAN',
    badgeClass: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40',
    calendarTagClass: 'bg-fuchsia-600 text-white border-fuchsia-700',
    dotColor: '#d946ef'
  },
  CONFLITO_PENDENTE: {
    label: 'Conflito pendente (análise admin)',
    shortTag: 'CONF',
    badgeClass: 'bg-red-500/20 text-red-300 border-red-500/50',
    calendarTagClass: 'bg-red-600 text-white border-red-800',
    dotColor: '#dc2626'
  }
};

const ADJUSTED_GRADE_STATUSES: CftpAdequacaoStatus[] = [
  'ANTECIPADA',
  'ADIADA',
  'REPROGRAMADA',
  'ALTERADA_MANUALMENTE',
  'CONFLITO_PENDENTE'
];

function normTurmaKeyLocal(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

function formatDateTimePt(iso?: string | null): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return String(iso);
  }
}

export const ModalAdequacaoEstandeCftp: React.FC<ModalAdequacaoEstandeCftpProps> = ({
  courseId,
  courseLabel,
  initialTab = 'resumo',
  initialResumo = null,
  highlightCreationBanner = false,
  onClose,
  onUpdated
}) => {
  const [activeTab, setActiveTab] = useState<'resumo' | 'grade' | 'historico' | 'prioridades'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [details, setDetails] = useState<CftpAdequacaoDetalhesResponse | null>(null);

  // Filtros da aba Grade
  const [gradeMode, setGradeMode] = useState<'comparativo' | 'ajustada' | 'original'>('comparativo');
  const [filterTurma, setFilterTurma] = useState<string>('TODAS');
  const [filterStatus, setFilterStatus] = useState<string>('TODOS');

  // Filtros da aba Histórico
  const [histFilterTurma, setHistFilterTurma] = useState<string>('TODAS');
  const [histFilterTipo, setHistFilterTipo] = useState<string>('TODOS');

  // Prioridades & Otimização IA
  const [priorityDraft, setPriorityDraft] = useState<string[]>([]);
  const [preserveManual, setPreserveManual] = useState<boolean>(true);
  const [prioJustificativa, setPrioJustificativa] = useState<string>('');
  const [aiBusy, setAiBusy] = useState<boolean>(false);
  const [aiIncludeRelated, setAiIncludeRelated] = useState<boolean>(true);
  const [aiInstructions, setAiInstructions] = useState<string>('');

  // Modal interno de ação administrativa (Alterar Manual / Reverter / Rejeitar / Aprovar)
  const [actionModal, setActionModal] = useState<
    | null
    | {
        kind: 'manual' | 'reverter-slot' | 'reverter-turma' | 'reverter-curso' | 'aprovar' | 'rejeitar';
        row?: CftpModuleScheduleRow;
        turma?: string;
        novaAulaNum?: number;
        justificativa: string;
        conflictWarning?: string;
        forceConflict?: boolean;
      }
  >(null);

  const loadDetails = async () => {
    setLoading(true);
    setErrorMsg('');
    const res = await storage.getCftpAdequacaoDetalhes(courseId);
    if (!res.success || !res.data) {
      setErrorMsg(res.error || 'Erro ao carregar dados de adequação do estande.');
      setLoading(false);
      return;
    }
    setDetails(res.data);
    setPriorityDraft(res.data.prioridadeTurmas || []);
    setLoading(false);
  };

  useEffect(() => {
    loadDetails();
  }, [courseId]);

  const resumo = details?.resumo || initialResumo;
  const canManage = Boolean(details?.canManageMeafAdmin);

  const turmaLabelByKey = useMemo(() => {
    const m = new Map<string, string>();
    (details?.turmasDisponiveis || []).forEach(t => m.set(normTurmaKeyLocal(t), t));
    return m;
  }, [details]);

  const adjustedStatusByRowKey = useMemo(() => {
    const map = new Map<string, CftpAdequacaoStatus>();
    (details?.programacaoAjustada || []).forEach((r, idx) => {
      const st = (r.statusAdequacao || 'MANTIDA') as CftpAdequacaoStatus;
      if (r.id) map.set(`id:${r.id}`, st);
      map.set(`pos:${normTurmaKeyLocal(r.turma)}|${r.data}|${r.horario}|${idx}`, st);
      map.set(`slot:${normTurmaKeyLocal(r.turma)}|${r.data}|${r.horario}`, st);
    });
    return map;
  }, [details]);

  const filteredGradeRows = useMemo(() => {
    const source =
      gradeMode === 'original' ? details?.programacaoOriginal || [] : details?.programacaoAjustada || [];
    return source.filter((r, idx) => {
      const effectiveStatus: CftpAdequacaoStatus =
        gradeMode === 'original'
          ? (r.id ? adjustedStatusByRowKey.get(`id:${r.id}`) : undefined) ||
            adjustedStatusByRowKey.get(`pos:${normTurmaKeyLocal(r.turma)}|${r.data}|${r.horario}|${idx}`) ||
            adjustedStatusByRowKey.get(`slot:${normTurmaKeyLocal(r.turma)}|${r.data}|${r.horario}`) ||
            'MANTIDA'
          : ((r.statusAdequacao || 'MANTIDA') as CftpAdequacaoStatus);

      if (!ADJUSTED_GRADE_STATUSES.includes(effectiveStatus)) return false;
      if (filterTurma !== 'TODAS' && normTurmaKeyLocal(r.turma) !== normTurmaKeyLocal(filterTurma)) return false;
      if (filterStatus !== 'TODOS' && effectiveStatus !== filterStatus) return false;
      return true;
    });
  }, [details, gradeMode, filterTurma, filterStatus, adjustedStatusByRowKey]);

  const filteredHistory = useMemo(() => {
    return (details?.historico || []).filter(h => {
      if (histFilterTurma !== 'TODAS' && normTurmaKeyLocal(h.turma) !== normTurmaKeyLocal(histFilterTurma)) {
        return false;
      }
      if (histFilterTipo !== 'TODOS' && h.tipoOperacao !== histFilterTipo) return false;
      return true;
    });
  }, [details, histFilterTurma, histFilterTipo]);

  // Opções de aula disponíveis na mesma turma para troca manual (sempre preservando 100% da grade)
  const manualSwapOptions = useMemo(() => {
    if (!actionModal || actionModal.kind !== 'manual' || !actionModal.row || !details) return [];
    const tKey = normTurmaKeyLocal(actionModal.row.turma);
    return details.programacaoAjustada
      .filter(r => normTurmaKeyLocal(r.turma) === tKey && r.id !== actionModal.row?.id)
      .map(r => ({
        aulaNum: Number(r.aulaEfetivaNum || r.aulaOriginalNum || 0),
        atividade: r.atividadeEfetiva || r.atividadeOriginal || `Aula ${r.aulaEfetivaNum}`,
        modalidade: r.modalidadeEfetiva || r.modalidadeOriginal || 'MANEJO',
        data: r.data,
        horario: r.horario
      }))
      .filter(o => o.aulaNum > 0)
      .sort((a, b) => a.aulaNum - b.aulaNum);
  }, [actionModal, details]);

  const movePriority = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= priorityDraft.length) return;
    const copy = [...priorityDraft];
    const tmp = copy[index];
    copy[index] = copy[nextIdx];
    copy[nextIdx] = tmp;
    setPriorityDraft(copy);
  };

  const handleSavePriorities = async (reprocessar: boolean) => {
    if (priorityDraft.length === 0) return;
    setBusy(true);
    const res = await storage.salvarPrioridadesCftpAdequacao(courseId, {
      prioridadeTurmas: priorityDraft,
      reprocessar,
      preserveManualOverrides: preserveManual,
      justificativa: prioJustificativa.trim() || undefined
    });
    setBusy(false);
    if (!res.success) {
      showTopAlert(res.error || 'Erro ao salvar prioridades.', 'error');
      return;
    }
    setPrioJustificativa('');
    showTopAlert(
      reprocessar
        ? 'Prioridades salvas e grade do estande reprocessada com sucesso!'
        : 'Ordem de prioridade das turmas salva com sucesso!',
      'success'
    );
    await loadDetails();
    onUpdated?.();
  };

  const handleReprocessNow = async (usarIA = false) => {
    setBusy(true);
    if (usarIA) setAiBusy(true);
    const res = await storage.reprocessarCftpAdequacao(courseId, {
      turmaPriorityOrder: priorityDraft.length > 0 ? priorityDraft : undefined,
      preserveManualOverrides: preserveManual,
      justificativa: prioJustificativa.trim() || undefined,
      usarIA,
      instrucoesIA: aiInstructions.trim() || undefined
    });
    setBusy(false);
    setAiBusy(false);
    if (!res.success) {
      showTopAlert(res.error || 'Erro ao reprocessar adequação.', 'error');
      return;
    }
    setPrioJustificativa('');
    showTopAlert(
      usarIA
        ? 'Adequação reprocessada com reforço de Inteligência Artificial!'
        : 'Adequação automática reprocessada com sucesso!',
      'success'
    );
    await loadDetails();
    onUpdated?.();
  };

  const handleOptimizeWithAi = async () => {
    setBusy(true);
    setAiBusy(true);
    const res = await storage.otimizarCftpAdequacaoComIA(courseId, {
      turmaPriorityOrder: priorityDraft.length > 0 ? priorityDraft : undefined,
      preserveManualOverrides: preserveManual,
      incluirOutrosCursosFuturos: aiIncludeRelated,
      instrucoesIA: aiInstructions.trim() || prioJustificativa.trim() || undefined
    });
    setBusy(false);
    setAiBusy(false);
    if (!res.success) {
      showTopAlert(res.error || 'Erro ao executar a otimização com Inteligência Artificial.', 'error');
      return;
    }
    const ia = res.otimizacaoIA;
    if (ia && ia.conflitosDepois === 0 && ia.conflitosAntes > 0) {
      showTopAlert(
        `Inteligência Artificial eliminou todos os ${ia.conflitosAntes} conflito(s) no estande de tiro!`,
        'success'
      );
    } else if (ia && ia.conflitosEliminados > 0) {
      showTopAlert(
        `Inteligência Artificial reduziu os conflitos de tiro de ${ia.conflitosAntes} para ${ia.conflitosDepois}!`,
        'success'
      );
    } else if (ia && ia.conflitosDepois === 0) {
      showTopAlert('Grade validada pela Inteligência Artificial sem conflitos no estande de tiro!', 'success');
    } else {
      showTopAlert(
        `Análise por IA concluída (${ia?.conflitosDepois ?? 0} conflito(s) residual(is)). Veja o diagnóstico detalhado no resumo.`,
        'warning'
      );
    }
    await loadDetails();
    onUpdated?.();
  };

  const handleExecuteActionModal = async () => {
    if (!actionModal) return;
    setBusy(true);
    try {
      if (actionModal.kind === 'manual') {
        if (!actionModal.row?.id || !actionModal.novaAulaNum) {
          showTopAlert('Selecione a aula desejada para troca.', 'warning');
          setBusy(false);
          return;
        }
        const res = await storage.aplicarAlteracaoManualCftpAdequacao(courseId, {
          slotRowId: actionModal.row.id,
          novaAulaNum: actionModal.novaAulaNum,
          justificativa: actionModal.justificativa.trim(),
          forceConflict: Boolean(actionModal.forceConflict)
        });
        if (!res.success) {
          if (res.code === 'CONFLITO_ESTANDE_MANUAL') {
            setActionModal(prev =>
              prev
                ? {
                    ...prev,
                    conflictWarning:
                      res.error ||
                      'Esta troca cria um conflito simultâneo no estande de tiro. Marque a confirmação abaixo apenas se desejar prosseguir mesmo com o alerta.'
                  }
                : null
            );
            setBusy(false);
            return;
          }
          showTopAlert(res.error || 'Erro ao aplicar alteração manual.', 'error');
          setBusy(false);
          return;
        }
        showTopAlert('Alteração manual registrada no histórico e aplicada ao calendário!', 'success');
      } else if (actionModal.kind === 'reverter-slot') {
        const res = await storage.reverterCftpAdequacao(courseId, {
          slotRowId: actionModal.row?.id,
          justificativa: actionModal.justificativa.trim()
        });
        if (!res.success) {
          showTopAlert(res.error || 'Erro ao reverter aula.', 'error');
          setBusy(false);
          return;
        }
        showTopAlert('Aula revertida para a programação original e registrada no histórico.', 'success');
      } else if (actionModal.kind === 'reverter-turma') {
        const res = await storage.reverterCftpAdequacao(courseId, {
          turma: actionModal.turma,
          justificativa: actionModal.justificativa.trim()
        });
        if (!res.success) {
          showTopAlert(res.error || 'Erro ao reverter turma.', 'error');
          setBusy(false);
          return;
        }
        showTopAlert(`Turma ${actionModal.turma} revertida para a programação original.`, 'success');
      } else if (actionModal.kind === 'reverter-curso') {
        const res = await storage.reverterCftpAdequacao(courseId, {
          reverterCursoTodo: true,
          justificativa: actionModal.justificativa.trim()
        });
        if (!res.success) {
          showTopAlert(res.error || 'Erro ao reverter curso.', 'error');
          setBusy(false);
          return;
        }
        showTopAlert('Programação original restaurada para todas as turmas do CFTP.', 'success');
      } else if (actionModal.kind === 'aprovar' || actionModal.kind === 'rejeitar') {
        const res = await storage.decidirCftpAdequacao(courseId, {
          slotRowId: actionModal.row?.id || '',
          decisao: actionModal.kind === 'aprovar' ? 'APROVAR' : 'REJEITAR',
          justificativa: actionModal.justificativa.trim()
        });
        if (!res.success) {
          showTopAlert(res.error || 'Erro ao registrar decisão.', 'error');
          setBusy(false);
          return;
        }
        showTopAlert(
          actionModal.kind === 'aprovar'
            ? 'Adequação aprovada e protegida contra sobrescrita!'
            : 'Adequação rejeitada e restaurada para a aula original!',
          'success'
        );
      }

      setActionModal(null);
      await loadDetails();
      onUpdated?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="print:hidden fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3 bg-slate-950/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
              <Crosshair className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                Adequação Inteligente do Estande de Tiro — {details?.cursoModulo || courseLabel || details?.cursoNome || 'CFTP'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {details?.cursoCodigo ? `${details.cursoCodigo} • ` : ''}
                {details?.lessonPlanName ? `Plano de Aula: ${details.lessonPlanName} • ` : ''}
                Capacidade unitária do estande (1 turma por horário)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition shrink-0"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 pb-0 border-b border-slate-800 bg-slate-900/90 flex flex-wrap items-center gap-1.5">
          {[
            { id: 'resumo', label: 'Resumo Operacional', icon: ShieldCheck },
            { id: 'grade', label: 'Grade Ajustada × Original', icon: Eye },
            { id: 'historico', label: `Histórico de Adequação (${details?.historico?.length || 0})`, icon: History },
            ...(canManage ? [{ id: 'prioridades', label: 'Prioridades & Reprocessamento', icon: ListOrdered }] : [])
          ].map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-3.5 py-2 rounded-t-xl text-xs font-bold flex items-center gap-1.5 border-b-2 transition ${
                  active
                    ? 'bg-slate-800/80 text-amber-300 border-amber-400'
                    : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-800/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}

          {!canManage && !loading && (
            <span className="ml-auto mb-2 text-[11px] text-slate-400 italic">
              Modo consulta (alterações restritas a Administradores ACADEPOL / MEAF)
            </span>
          )}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading ? (
            <div className="py-16 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
              <RefreshCw className="w-6 h-6 text-amber-400 animate-spin" />
              <span>Carregando programação e histórico do estande de tiro...</span>
            </div>
          ) : errorMsg ? (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
              {errorMsg}
            </div>
          ) : (
            <>
              {aiBusy && (
                <div className="p-4 rounded-xl bg-violet-950/60 border border-violet-500/50 flex items-center gap-3 animate-pulse">
                  <Sparkles className="w-5 h-5 text-violet-300 shrink-0 animate-spin" />
                  <div>
                    <div className="text-xs sm:text-sm font-extrabold text-violet-200">
                      Inteligência Artificial otimizando a grade do estande de tiro...
                    </div>
                    <div className="text-[11px] text-violet-200/80 mt-0.5">
                      Analisando trocas coordenadas entre turmas, blocos de Revólver/Calibre 12 e aulas futuras de outros CFTPs, preservando 100% da integridade curricular.
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 1: RESUMO OPERACIONAL */}
              {activeTab === 'resumo' && (
                <div className="space-y-5">
                  {highlightCreationBanner && (
                    <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs flex items-start gap-3">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-extrabold text-sm text-emerald-300">
                          CFTP salvo e programação do estande de tiro processada automaticamente!
                        </p>
                        <p className="mt-1 text-emerald-200/90">
                          A programação operacional definitiva já está sincronizada com o Calendário do CFTP, Aulas do Dia e demais módulos da Academia.
                        </p>
                      </div>
                    </div>
                  )}

                  {!resumo ? (
                    <div className="p-6 rounded-xl bg-slate-950 border border-slate-800 text-center space-y-3">
                      <p className="text-xs text-slate-300">
                        Este CFTP ainda não possui execução registrada do motor de adequação do estande de tiro.
                      </p>
                      {canManage && (
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReprocessNow(false)}
                            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs inline-flex items-center gap-2"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${busy && !aiBusy ? 'animate-spin' : ''}`} />
                            <span>Executar Adequação Automática Agora</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReprocessNow(true)}
                            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-xs inline-flex items-center gap-2"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Executar com Inteligência Artificial</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Banner de Confirmação / Conflitos */}
                      {resumo.semConflitosEstande ? (
                        <div className="p-4 rounded-xl bg-emerald-950/50 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0" />
                            <div>
                              <div className="text-sm font-extrabold text-emerald-300">
                                Confirmado: não existem conflitos de utilização do estande de tiro
                              </div>
                              <div className="text-xs text-slate-300 mt-0.5">
                                Todas as {resumo.qtdAulasMeaf} aula(s) MEAF distribuídas em {resumo.qtdTurmas} turma(s) preservam 100% do plano de ensino original, sem exclusões ou duplicidades.
                              </div>
                            </div>
                          </div>
                          {canManage && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={handleOptimizeWithAi}
                              className="px-3.5 py-2 rounded-xl bg-violet-600/20 hover:bg-violet-600/35 border border-violet-400/50 text-violet-200 font-bold text-xs inline-flex items-center gap-1.5 disabled:opacity-50 transition"
                              title="Usar Inteligência Artificial para revisar o acoplamento pedagógico mantendo zero conflitos"
                            >
                              <Sparkles className={`w-3.5 h-3.5 ${aiBusy ? 'animate-spin' : ''}`} />
                              <span>{aiBusy ? 'Otimizando com IA...' : 'Refinar Grade com IA'}</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl bg-red-950/50 border border-red-500/50 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2 text-red-300 font-extrabold text-sm">
                              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
                              <span>
                                Atenção Administrativa: {resumo.conflitosNaoResolvidos.length} conflito(s) no estande pendente(s) de análise
                              </span>
                            </div>
                            {canManage && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={handleOptimizeWithAi}
                                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-xs inline-flex items-center gap-2 shadow-lg shadow-violet-950/50 disabled:opacity-50 transition"
                              >
                                <Sparkles className={`w-4 h-4 ${aiBusy ? 'animate-spin' : ''}`} />
                                <span>
                                  {aiBusy
                                    ? 'IA Resolvendo Conflitos...'
                                    : 'Otimizar com Inteligência Artificial (Eliminar Conflitos)'}
                                </span>
                              </button>
                            )}
                          </div>
                          <p className="text-xs text-red-200/90">
                            O motor padrão não encontrou troca simples sem conflito (ou há trava administrativa) para os horários abaixo. Utilize a Inteligência Artificial para buscar combinações coordenadas entre múltiplas turmas, blocos de armamento e outros CFTPs futuros.
                          </p>
                          <div className="space-y-1.5 pt-1">
                            {resumo.conflitosNaoResolvidos.map((c, idx) => (
                              <div
                                key={idx}
                                className="p-2.5 rounded-lg bg-slate-950/80 border border-red-500/30 text-xs text-red-200 flex flex-wrap items-center justify-between gap-2"
                              >
                                <span>
                                  <strong className="text-white">Turma {formatCftpTurmaDisplay(c.turma, courseId)}</strong> • {c.data} ({c.horario}) — Aula {String(c.aulaNum).padStart(2, '0')} ({c.atividade})
                                </span>
                                <span className="text-[11px] text-red-300">{c.motivo}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Card de Estratégia e Diagnóstico da Inteligência Artificial */}
                      {resumo.otimizacaoIA && (
                        <div className="p-4 rounded-xl bg-violet-950/35 border border-violet-500/40 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Sparkles className="w-4 h-4 text-violet-300 shrink-0" />
                              <h3 className="text-xs font-extrabold uppercase text-violet-200 tracking-wider">
                                Análise &amp; Otimização por Inteligência Artificial
                              </h3>
                              <span className="px-2 py-0.5 rounded bg-violet-500/20 border border-violet-400/40 text-[10px] font-mono font-bold text-violet-200">
                                {resumo.otimizacaoIA.rodadasIA} rodada(s)
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] font-mono">
                              <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                                Conflitos: <strong className="text-amber-300">{resumo.otimizacaoIA.conflitosAntes}</strong> →{' '}
                                <strong
                                  className={
                                    resumo.otimizacaoIA.conflitosDepois === 0 ? 'text-emerald-400' : 'text-red-300'
                                  }
                                >
                                  {resumo.otimizacaoIA.conflitosDepois}
                                </strong>
                              </span>
                              <span className="text-slate-400">{formatDateTimePt(resumo.otimizacaoIA.executadaEm)}</span>
                            </div>
                          </div>

                          <p className="text-xs text-slate-200 leading-relaxed">
                            {resumo.otimizacaoIA.estrategiaResumo}
                          </p>

                          {(resumo.otimizacaoIA.turmasReorganizadasIA.length > 0 ||
                            (resumo.otimizacaoIA.cursosCoordenadosIA &&
                              resumo.otimizacaoIA.cursosCoordenadosIA.length > 0)) && (
                            <div className="flex flex-wrap gap-2 text-[11px]">
                              {resumo.otimizacaoIA.turmasReorganizadasIA.length > 0 && (
                                <span className="px-2.5 py-1 rounded-lg bg-slate-950/80 border border-violet-500/30 text-violet-200">
                                  Turmas reorganizadas pela IA:{' '}
                                  <strong className="font-mono text-white">
                                    {resumo.otimizacaoIA.turmasReorganizadasIA
                                      .map(t => formatCftpTurmaDisplay(t, courseId))
                                      .join(', ')}
                                  </strong>
                                </span>
                              )}
                              {resumo.otimizacaoIA.cursosCoordenadosIA &&
                                resumo.otimizacaoIA.cursosCoordenadosIA.length > 0 && (
                                  <span className="px-2.5 py-1 rounded-lg bg-slate-950/80 border border-indigo-500/30 text-indigo-200">
                                    Outros CFTPs coordenados:{' '}
                                    <strong className="text-white">
                                      {resumo.otimizacaoIA.cursosCoordenadosIA.join(', ')}
                                    </strong>
                                  </span>
                                )}
                            </div>
                          )}

                          {resumo.otimizacaoIA.diagnosticoConflitosRestantes && (
                            <div className="p-3 rounded-lg bg-slate-950/80 border border-amber-500/35 text-xs text-amber-200 space-y-1">
                              <div className="font-extrabold text-[11px] uppercase text-amber-300">
                                Diagnóstico Técnico dos Conflitos Remanescentes
                              </div>
                              <p>{resumo.otimizacaoIA.diagnosticoConflitosRestantes}</p>
                            </div>
                          )}

                          {Array.isArray(resumo.otimizacaoIA.recomendacoesAdministrativas) &&
                            resumo.otimizacaoIA.recomendacoesAdministrativas.length > 0 && (
                              <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-300 space-y-1">
                                <div className="font-bold text-[10px] uppercase text-slate-400">
                                  Recomendações da IA para a Coordenação MEAF
                                </div>
                                <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                                  {resumo.otimizacaoIA.recomendacoesAdministrativas.map((rec, idx) => (
                                    <li key={idx}>{rec}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                        </div>
                      )}

                      {/* KPIs */}
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">Turmas MEAF</span>
                          <span className="text-2xl font-black text-white font-mono">{resumo.qtdTurmas}</span>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">Aulas de Tiro</span>
                          <span className="text-2xl font-black text-red-400 font-mono">{resumo.qtdAulasTiro}</span>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">Conflitos Identificados</span>
                          <span className="text-2xl font-black text-amber-400 font-mono">{resumo.qtdConflitosIdentificados}</span>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">Adequações Realizadas</span>
                          <span className="text-2xl font-black text-cyan-400 font-mono">{resumo.qtdAdequacoesRealizadas}</span>
                        </div>
                      </div>

                      {/* Turmas Modificadas */}
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                        <h3 className="text-xs font-extrabold uppercase text-amber-400 tracking-wider">
                          Turmas com Aulas Modificadas ({resumo.turmasModificadas.length})
                        </h3>
                        {resumo.turmasModificadas.length === 0 ? (
                          <p className="text-xs text-slate-400">
                            Nenhuma turma precisou sofrer alteração — todos os horários de tiro já estavam livres no estande.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {resumo.turmasModificadas.map(t => (
                              <span
                                key={t}
                                className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono font-bold text-xs"
                              >
                                Turma {formatCftpTurmaDisplay(t, courseId)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Cursos CFTP Relacionados Ajustados (Adequação Multi-CFTP em aulas futuras) */}
                      {Array.isArray(resumo.cursosRelacionadosAjustados) &&
                        resumo.cursosRelacionadosAjustados.length > 0 && (
                          <div className="bg-indigo-950/30 border border-indigo-500/40 rounded-xl p-4 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="text-xs font-extrabold uppercase text-indigo-300 tracking-wider">
                                Outros Cursos CFTP Ajustados Automaticamente ({resumo.cursosRelacionadosAjustados.length})
                              </h3>
                              <span className="text-[10px] text-indigo-200/80">
                                Somente aulas futuras (não ocorridas), preservando a 1ª aula e pares de tiro consecutivos
                              </span>
                            </div>
                            <div className="space-y-2">
                              {resumo.cursosRelacionadosAjustados.map((rc) => (
                                <div
                                  key={rc.cursoId}
                                  className="p-3 rounded-lg bg-slate-950/80 border border-indigo-500/30 flex flex-wrap items-center justify-between gap-2 text-xs"
                                >
                                  <div className="space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-bold text-white">{rc.cursoNome}</span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ${
                                          String(rc.situacaoCurso || '').toUpperCase() === 'NAO_INICIADO'
                                            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                                            : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                        }`}
                                      >
                                        {String(rc.situacaoCurso || '').toUpperCase() === 'NAO_INICIADO'
                                          ? 'Não iniciado'
                                          : 'Em andamento'}
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-400">
                                      Turmas ajustadas:{' '}
                                      <span className="font-mono text-indigo-200">
                                        {rc.turmasModificadas.map((tm) => formatCftpTurmaDisplay(tm, rc.cursoId)).join(', ') || '—'}
                                      </span>
                                    </div>
                                  </div>
                                  <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-400/40 font-mono font-bold text-indigo-200 text-xs">
                                    {rc.qtdAdequacoes} adequação(ões)
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                      {/* Relação das Aulas Antecipadas e Compensadas */}
                      <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                          <h3 className="text-xs font-extrabold uppercase text-slate-200 tracking-wider">
                            Relação das Aulas Antecipadas e Compensadas ({resumo.aulasAntecipadasECompensadas.length})
                          </h3>
                          <span className="text-[11px] text-slate-400 font-mono">
                            Processado em {formatDateTimePt(resumo.executadoEm)}
                          </span>
                        </div>
                        {resumo.aulasAntecipadasECompensadas.length === 0 ? (
                          <div className="p-5 text-center text-xs text-slate-400">
                            Nenhuma substituição ou compensação foi necessária neste curso.
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-slate-900/90 text-[10px] uppercase text-slate-400">
                                <tr>
                                  <th className="px-3 py-2.5">Turma</th>
                                  <th className="px-3 py-2.5">Data / Horário Original</th>
                                  <th className="px-3 py-2.5">Aula Original (Deslocada)</th>
                                  <th className="px-3 py-2.5">Substituta (Antecipada)</th>
                                  <th className="px-3 py-2.5">Compensação Programada</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800/80 text-slate-200">
                                {resumo.aulasAntecipadasECompensadas.map((m, idx) => (
                                  <tr key={idx} className="hover:bg-slate-900/50">
                                    <td className="px-3 py-2.5 font-mono font-bold text-amber-300">{formatCftpTurmaDisplay(m.turma, courseId)}</td>
                                    <td className="px-3 py-2.5 font-mono text-[11px]">
                                      <div>{m.dataOriginal}</div>
                                      <div className="text-slate-400">{m.horarioOriginal}</div>
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <span className="font-mono font-bold text-red-300">
                                        Aula {String(m.aulaOriginalNum).padStart(2, '0')}
                                      </span>
                                      <div className="text-[11px] text-slate-300">{m.atividadeOriginal}</div>
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <span className="font-mono font-bold text-cyan-300">
                                        Aula {String(m.aulaSubstitutaNum).padStart(2, '0')}
                                      </span>
                                      <div className="text-[11px] text-slate-300">{m.atividadeSubstituta}</div>
                                    </td>
                                    <td className="px-3 py-2.5 font-mono text-[11px] text-indigo-300">
                                      <div className="font-bold">{m.dataCompensacao}</div>
                                      <div className="text-slate-400">{m.horarioCompensacao}</div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 2: GRADE AJUSTADA X ORIGINAL */}
              {activeTab === 'grade' && (
                <div className="space-y-4">
                  {/* Legenda visual das situações (apenas aulas alteradas/adequadas/conflitos) */}
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-bold text-slate-400 uppercase text-[10px] mr-1">Legenda:</span>
                    {ADJUSTED_GRADE_STATUSES.map(st => {
                      const meta = ADEQUACAO_STATUS_META[st];
                      return (
                        <span
                          key={st}
                          className={`px-2 py-0.5 rounded-md border font-semibold inline-flex items-center gap-1.5 ${meta.badgeClass}`}
                        >
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: meta.dotColor }} />
                          <span>{meta.label}</span>
                        </span>
                      );
                    })}
                  </div>

                  {/* Controles de visualização e filtros */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-xs">
                    <div className="md:col-span-5">
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Visualização da Programação
                      </label>
                      <div className="grid grid-cols-3 gap-1 bg-slate-900 p-1 rounded-lg border border-slate-800">
                        {[
                          { id: 'comparativo', label: 'Comparativo' },
                          { id: 'ajustada', label: 'Operacional' },
                          { id: 'original', label: 'Original' }
                        ].map(opt => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setGradeMode(opt.id as any)}
                            className={`py-1.5 px-2 rounded-md text-[11px] font-bold transition ${
                              gradeMode === opt.id
                                ? 'bg-amber-500 text-slate-950'
                                : 'text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Turma</label>
                      <select
                        value={filterTurma}
                        onChange={e => setFilterTurma(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100"
                      >
                        <option value="TODAS">Todas as Turmas ({details?.turmasDisponiveis?.length || 0})</option>
                        {(details?.turmasDisponiveis || []).map(t => (
                          <option key={t} value={t}>
                            Turma {formatCftpTurmaDisplay(t, courseId)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-4">
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Situação</label>
                      <select
                        value={filterStatus}
                        onChange={e => setFilterStatus(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100"
                      >
                        <option value="TODOS">Todas as Situações Alteradas</option>
                        {ADJUSTED_GRADE_STATUSES.map(st => (
                          <option key={st} value={st}>
                            {ADEQUACAO_STATUS_META[st].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Tabela */}
                  <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
                          <tr>
                            <th className="px-3 py-2.5">Data / Horário</th>
                            <th className="px-3 py-2.5">Turma</th>
                            {gradeMode !== 'ajustada' && <th className="px-3 py-2.5">Programação Original</th>}
                            {gradeMode !== 'original' && <th className="px-3 py-2.5">Programação Efetiva (Operacional)</th>}
                            <th className="px-3 py-2.5">Situação</th>
                            {canManage && gradeMode !== 'original' && <th className="px-3 py-2.5 text-right">Controle MEAF</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80 text-slate-200">
                          {filteredGradeRows.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="p-6 text-center text-slate-400">
                                Nenhuma aula antecipada, adiada, reprogramada, alterada manualmente ou em conflito encontrada para os filtros selecionados.
                              </td>
                            </tr>
                          ) : (
                            filteredGradeRows.map((row, idx) => {
                              const resolvedSt: CftpAdequacaoStatus =
                                gradeMode === 'original'
                                  ? (row.id ? adjustedStatusByRowKey.get(`id:${row.id}`) : undefined) ||
                                    adjustedStatusByRowKey.get(`slot:${normTurmaKeyLocal(row.turma)}|${row.data}|${row.horario}`) ||
                                    'MANTIDA'
                                  : ((row.statusAdequacao || 'MANTIDA') as CftpAdequacaoStatus);
                              const st: CftpAdequacaoStatus = resolvedSt;
                              const meta = ADEQUACAO_STATUS_META[st] || ADEQUACAO_STATUS_META.MANTIDA;
                              const isModified = st !== 'MANTIDA';
                              return (
                                <tr key={row.id || idx} className="hover:bg-slate-900/60">
                                  <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap">
                                    <div className="font-bold text-white">{row.data}</div>
                                    <div className="text-slate-400">{row.horario}</div>
                                  </td>
                                  <td className="px-3 py-2.5 font-mono font-bold text-amber-300 whitespace-nowrap">
                                    {formatCftpTurmaDisplay(row.turma, courseId)}
                                  </td>

                                  {gradeMode !== 'ajustada' && (
                                    <td className="px-3 py-2.5">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-mono font-bold text-slate-200">
                                          Aula {String(row.aulaOriginalNum || idx + 1).padStart(2, '0')}
                                        </span>
                                        {row.modalidadeOriginal && (
                                          <span
                                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                              row.modalidadeOriginal === 'TIRO'
                                                ? 'bg-red-500/20 text-red-300'
                                                : 'bg-sky-500/20 text-sky-300'
                                            }`}
                                          >
                                            {row.modalidadeOriginal}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-slate-400">
                                        {row.atividadeOriginal || '—'}
                                      </div>
                                      {row.armamentoOriginal && (
                                        <div className="text-[10px] text-slate-500">{row.armamentoOriginal}</div>
                                      )}
                                    </td>
                                  )}

                                  {gradeMode !== 'original' && (
                                    <td className="px-3 py-2.5">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-mono font-bold text-white">
                                          Aula {String(row.aulaEfetivaNum || row.aulaOriginalNum || idx + 1).padStart(2, '0')}
                                        </span>
                                        {row.modalidadeEfetiva && (
                                          <span
                                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                              row.modalidadeEfetiva === 'TIRO'
                                                ? 'bg-red-500/20 text-red-300'
                                                : 'bg-sky-500/20 text-sky-300'
                                            }`}
                                          >
                                            {row.modalidadeEfetiva}
                                          </span>
                                        )}
                                        {Number(row.aprovadoAdmin || 0) === 1 && (
                                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/20 text-emerald-300">
                                            APROVADA
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-slate-200">
                                        {row.atividadeEfetiva || row.atividadeOriginal || '—'}
                                      </div>
                                      {row.armamentoEfetivo && (
                                        <div className="text-[10px] text-slate-400">{row.armamentoEfetivo}</div>
                                      )}
                                      {row.compensacaoRefData && isModified && (
                                        <div className="text-[10px] text-indigo-300 mt-0.5">
                                          Ref. compensação: {row.compensacaoRefData} ({row.compensacaoRefHorario || ''})
                                        </div>
                                      )}
                                    </td>
                                  )}

                                  <td className="px-3 py-2.5">
                                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold inline-block ${meta.badgeClass}`}>
                                      {meta.label}
                                    </span>
                                  </td>

                                  {canManage && gradeMode !== 'original' && (
                                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          title="Alterar / Reprogramar aula manualmente"
                                          onClick={() =>
                                            setActionModal({
                                              kind: 'manual',
                                              row,
                                              novaAulaNum: undefined,
                                              justificativa: ''
                                            })
                                          }
                                          className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-400 text-slate-300 hover:text-amber-300 transition"
                                        >
                                          <Edit3 className="w-3.5 h-3.5" />
                                        </button>
                                        {isModified && Number(row.aprovadoAdmin || 0) !== 1 && (
                                          <button
                                            type="button"
                                            title="Aprovar adequação sugerida"
                                            onClick={() =>
                                              setActionModal({
                                                kind: 'aprovar',
                                                row,
                                                justificativa: ''
                                              })
                                            }
                                            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-emerald-400 text-emerald-400 transition"
                                          >
                                            <ThumbsUp className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                        {isModified && (
                                          <>
                                            <button
                                              type="button"
                                              title="Rejeitar adequação sugerida"
                                              onClick={() =>
                                                setActionModal({
                                                  kind: 'rejeitar',
                                                  row,
                                                  justificativa: ''
                                                })
                                              }
                                              className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-red-400 text-red-400 transition"
                                            >
                                              <ThumbsDown className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                              type="button"
                                              title="Reverter alteração desta aula"
                                              onClick={() =>
                                                setActionModal({
                                                  kind: 'reverter-slot',
                                                  row,
                                                  justificativa: ''
                                                })
                                              }
                                              className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400 text-cyan-300 transition"
                                            >
                                              <RotateCcw className="w-3.5 h-3.5" />
                                            </button>
                                          </>
                                        )}
                                      </div>
                                    </td>
                                  )}
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: HISTÓRICO DE ADEQUAÇÃO */}
              {activeTab === 'historico' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-xs">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Filtrar por Turma</label>
                      <select
                        value={histFilterTurma}
                        onChange={e => setHistFilterTurma(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100"
                      >
                        <option value="TODAS">Todas as Turmas</option>
                        {(details?.turmasDisponiveis || []).map(t => (
                          <option key={t} value={t}>
                            Turma {formatCftpTurmaDisplay(t, courseId)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Tipo de Registro</label>
                      <select
                        value={histFilterTipo}
                        onChange={e => setHistFilterTipo(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100"
                      >
                        <option value="TODOS">Todos os Registros</option>
                        <option value="AUTOMATICA">Adequação Automática</option>
                        <option value="OTIMIZACAO_IA">Otimização por IA</option>
                        <option value="MANUAL">Alteração Manual</option>
                        <option value="APROVACAO">Aprovação Administrativa</option>
                        <option value="REJEICAO">Rejeição Administrativa</option>
                        <option value="REVERSAO">Reversão</option>
                        <option value="PRIORIDADE">Definição de Prioridades</option>
                        <option value="REPROCESSAMENTO">Reprocessamento</option>
                        <option value="ALERTA_CONFLITO">Alerta de Conflito</option>
                      </select>
                    </div>
                  </div>

                  {filteredHistory.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400 bg-slate-950 border border-slate-800 rounded-xl">
                      Nenhum registro de adequação encontrado para este filtro.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredHistory.map(item => (
                        <div
                          key={item.id}
                          className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-black text-amber-400">
                                REGISTRO DE ADEQUAÇÃO Nº {String(item.numeroRegistro).padStart(3, '0')}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  item.tipoOperacao === 'OTIMIZACAO_IA'
                                    ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40'
                                    : 'bg-slate-800 text-slate-200'
                                }`}
                              >
                                {item.tipoOperacao === 'OTIMIZACAO_IA' ? 'OTIMIZAÇÃO IA' : item.tipoOperacao}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  item.statusRegistro === 'PENDENTE_ANALISE'
                                    ? 'bg-red-500/20 text-red-300'
                                    : item.statusRegistro === 'APROVADA'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : item.statusRegistro === 'REJEITADA' || item.statusRegistro === 'REVERTIDA'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-cyan-500/20 text-cyan-300'
                                }`}
                              >
                                {item.statusRegistro}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono text-slate-400 inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatDateTimePt(item.dataHoraAdequacao)}
                            </span>
                          </div>

                          <div className="text-slate-200">
                            <span className="text-slate-400 font-semibold">Motivo: </span>
                            {item.motivo}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 bg-slate-900/60 rounded-lg p-3 border border-slate-800/80">
                            <div className="space-y-1">
                              <div>
                                <span className="text-slate-400 font-semibold">Turma afetada: </span>
                                <strong className="text-amber-300 font-mono">{formatCftpTurmaDisplay(item.turma, courseId)}</strong>
                              </div>
                              {item.atividadeOriginal && (
                                <div>
                                  <span className="text-slate-400 font-semibold">Aula original: </span>
                                  <span className="text-white">
                                    {item.aulaOriginalNum ? `Aula ${String(item.aulaOriginalNum).padStart(2, '0')} — ` : ''}
                                    {item.atividadeOriginal}
                                    {item.modalidadeOriginal ? ` [${item.modalidadeOriginal}]` : ''}
                                  </span>
                                </div>
                              )}
                              {item.dataOriginal && (
                                <div>
                                  <span className="text-slate-400 font-semibold">Programação original: </span>
                                  <span className="font-mono text-slate-200">
                                    {item.dataOriginal} — {item.horarioOriginal || '—'}
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="space-y-1">
                              {item.novaAtividade && (
                                <div>
                                  <span className="text-slate-400 font-semibold">Atividade substituta / ajustada: </span>
                                  <span className="text-cyan-300 font-semibold">
                                    {item.novaAulaNum ? `Aula ${String(item.novaAulaNum).padStart(2, '0')} — ` : ''}
                                    {item.novaAtividade}
                                    {item.novaModalidade ? ` [${item.novaModalidade}]` : ''}
                                  </span>
                                </div>
                              )}
                              {item.dataAjustada && (
                                <div>
                                  <span className="text-slate-400 font-semibold">Nova programação: </span>
                                  <span className="font-mono text-slate-200">
                                    {item.dataAjustada} — {item.horarioAjustado || '—'}
                                  </span>
                                </div>
                              )}
                              {item.aulaCompensadaInfo && (
                                <div>
                                  <span className="text-slate-400 font-semibold">Compensação: </span>
                                  <span className="text-indigo-300">{item.aulaCompensadaInfo}</span>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
                            <div>
                              <span className="text-slate-400 font-semibold">Situação: </span>
                              <span className="text-slate-200">{item.situacaoTexto || 'Registrado.'}</span>
                            </div>
                            {item.responsavelNome && (
                              <div className="text-fuchsia-300">
                                <span className="text-slate-400">Responsável: </span>
                                <strong>{item.responsavelNome}</strong>
                                {item.justificativaManual ? ` — "${item.justificativaManual}"` : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: PRIORIDADES & REPROCESSAMENTO (ADMIN MEAF) */}
              {activeTab === 'prioridades' && canManage && (
                <div className="space-y-4">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-extrabold uppercase text-amber-400 tracking-wider">
                          Ordem de Prioridade das Turmas no Estande de Tiro
                        </h3>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Em caso de conflito simultâneo, a turma melhor posicionada nesta lista mantém sua aula de tiro no horário original.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {priorityDraft.map((tKey, idx) => (
                        <div
                          key={tKey}
                          className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-6 h-6 rounded-md bg-amber-500/20 text-amber-300 font-mono font-black flex items-center justify-center text-[11px]">
                              {idx + 1}º
                            </span>
                            <span className="font-mono font-bold text-white">
                              Turma {formatCftpTurmaDisplay(turmaLabelByKey.get(tKey) || tKey, courseId)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0 || busy}
                              onClick={() => movePriority(idx, -1)}
                              className="p-1.5 rounded bg-slate-950 border border-slate-700 hover:border-amber-400 disabled:opacity-30 text-slate-200"
                              title="Aumentar prioridade"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === priorityDraft.length - 1 || busy}
                              onClick={() => movePriority(idx, 1)}
                              className="p-1.5 rounded bg-slate-950 border border-slate-700 hover:border-amber-400 disabled:opacity-30 text-slate-200"
                              title="Reduzir prioridade"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-200 pt-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preserveManual}
                        onChange={e => setPreserveManual(e.target.checked)}
                        className="rounded border-slate-600 bg-slate-900 text-amber-500"
                      />
                      <span>Preservar alterações administrativas previamente aprovadas durante o reprocessamento</span>
                    </label>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Justificativa Administrativa (opcional para histórico)
                      </label>
                      <input
                        type="text"
                        value={prioJustificativa}
                        onChange={e => setPrioJustificativa(e.target.value)}
                        placeholder="Ex.: Ajuste de prioridade operacional da coordenação MEAF"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSavePriorities(true)}
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs inline-flex items-center gap-2 disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                        <span>Salvar Prioridades e Reprocessar</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReprocessNow(false)}
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-bold text-xs inline-flex items-center gap-2 disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${busy && !aiBusy ? 'animate-spin' : ''}`} />
                        <span>Reprocessar Adequação</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setActionModal({
                            kind: 'reverter-curso',
                            justificativa: ''
                          })
                        }
                        className="px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 font-bold text-xs inline-flex items-center gap-2 ml-auto disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reverter Curso para Grade Original</span>
                      </button>
                    </div>
                  </div>

                  {/* Card Dedicado de Otimização com Inteligência Artificial */}
                  <div className="bg-violet-950/25 border border-violet-500/40 rounded-xl p-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-lg bg-violet-500/20 border border-violet-400/30 text-violet-300 shrink-0">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-xs font-extrabold uppercase text-violet-200 tracking-wider">
                          Otimização Avançada com Inteligência Artificial (Zero Conflitos)
                        </h3>
                        <p className="text-[11px] text-slate-300 mt-0.5">
                          A IA analisa simultaneamente todas as turmas, blocos de Revólver/Calibre 12 e aulas futuras de outros CFTPs para resolver impasses combinatórios complexos, validando matematicamente a 1ª aula, aulas passadas, tiros consecutivos e a integridade 100% do plano de ensino.
                        </p>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={aiIncludeRelated}
                        onChange={e => setAiIncludeRelated(e.target.checked)}
                        className="rounded border-slate-600 bg-slate-900 text-violet-500"
                      />
                      <span>Permitir que a IA coordene também aulas futuras (não ocorridas) de outros CFTPs em conflito</span>
                    </label>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Orientação Opcional para a Inteligência Artificial
                      </label>
                      <input
                        type="text"
                        value={aiInstructions}
                        onChange={e => setAiInstructions(e.target.value)}
                        placeholder="Ex.: Evitar mover aulas da 1ª turma; priorizar blocos de Revólver entre aulas de Pistola"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleOptimizeWithAi}
                        className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-xs inline-flex items-center gap-2 disabled:opacity-50"
                      >
                        <Sparkles className={`w-3.5 h-3.5 ${aiBusy ? 'animate-spin' : ''}`} />
                        <span>{aiBusy ? 'Otimizando com IA...' : 'Otimizar Grade Atual com IA'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReprocessNow(true)}
                        className="px-4 py-2 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/40 text-violet-200 font-bold text-xs inline-flex items-center gap-2 disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${aiBusy ? 'animate-spin' : ''}`} />
                        <span>Reprocessar do Zero + Otimizar com IA</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">
            Todo ajuste manual ou automático permanece rastreável no Histórico de Adequação sem exclusão de registros anteriores.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold"
          >
            Fechar
          </button>
        </div>
      </div>

      {/* SUB-MODAL DE CONTROLE ADMINISTRATIVO (ALTERAR / REVERTER / APROVAR / REJEITAR) */}
      {actionModal && (
        <div className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-extrabold text-white">
                {actionModal.kind === 'manual' && 'Alterar / Reprogramar Aula Manualmente'}
                {actionModal.kind === 'reverter-slot' && 'Reverter Adequação desta Aula'}
                {actionModal.kind === 'reverter-turma' && `Reverter Turma ${formatCftpTurmaDisplay(actionModal.turma, courseId)}`}
                {actionModal.kind === 'reverter-curso' && 'Reverter Todo o Curso para Grade Original'}
                {actionModal.kind === 'aprovar' && 'Aprovar Adequação Sugerida'}
                {actionModal.kind === 'rejeitar' && 'Rejeitar Adequação Sugerida'}
              </h3>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {actionModal.row && (
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1">
                <div className="font-mono font-bold text-amber-300">
                  Turma {formatCftpTurmaDisplay(actionModal.row.turma, courseId)} • {actionModal.row.data} ({actionModal.row.horario})
                </div>
                <div className="text-slate-300">
                  Aula atual neste horário:{' '}
                  <strong className="text-white">
                    Aula {String(actionModal.row.aulaEfetivaNum || actionModal.row.aulaOriginalNum || 0).padStart(2, '0')} —{' '}
                    {actionModal.row.atividadeEfetiva || actionModal.row.atividadeOriginal}
                  </strong>
                </div>
              </div>
            )}

            {actionModal.kind === 'manual' && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase text-slate-400">
                  Selecione qual aula da mesma turma assumirá este horário (troca íntegra sem duplicação)
                </label>
                <select
                  value={actionModal.novaAulaNum || ''}
                  onChange={e =>
                    setActionModal(prev =>
                      prev
                        ? {
                            ...prev,
                            novaAulaNum: Number(e.target.value) || undefined,
                            conflictWarning: undefined,
                            forceConflict: false
                          }
                        : null
                    )
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
                >
                  <option value="">Selecione a aula do plano de ensino...</option>
                  {manualSwapOptions.map(opt => (
                    <option key={opt.aulaNum} value={opt.aulaNum}>
                      Aula {String(opt.aulaNum).padStart(2, '0')} [{opt.modalidade}] — {opt.atividade} (atualmente em {opt.data} {opt.horario})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {actionModal.conflictWarning && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{actionModal.conflictWarning}</span>
                </div>
                <label className="flex items-center gap-2 text-[11px] font-bold text-red-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(actionModal.forceConflict)}
                    onChange={e =>
                      setActionModal(prev => (prev ? { ...prev, forceConflict: e.target.checked } : null))
                    }
                  />
                  <span>Confirmo que desejo registrar mesmo mantendo o alerta de conflito para resolução posterior</span>
                </label>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase text-slate-400">
                Justificativa {actionModal.kind === 'aprovar' ? '(opcional)' : '(obrigatória — mín. 5 caracteres)'}
              </label>
              <textarea
                rows={3}
                value={actionModal.justificativa}
                onChange={e =>
                  setActionModal(prev => (prev ? { ...prev, justificativa: e.target.value } : null))
                }
                placeholder="Descreva o motivo administrativo desta operação..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={busy}
                onClick={() => setActionModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  (actionModal.kind !== 'aprovar' && actionModal.justificativa.trim().length < 5) ||
                  (actionModal.kind === 'manual' && !actionModal.novaAulaNum)
                }
                onClick={handleExecuteActionModal}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{busy ? 'Salvando...' : 'Confirmar Operação'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
