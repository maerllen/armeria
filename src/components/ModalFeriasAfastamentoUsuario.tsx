import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Plus,
  Sun,
  Trash2,
  UserX,
  X
} from 'lucide-react';
import { FeriasTipo, User, UsuarioAfastamento, UsuarioFerias } from '../types';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import {
  addDaysDateStr,
  calculateFeriasPremioReturnDate,
  calculateReturnDateFromBusinessDays,
  countBusinessDaysBetween,
  diffDaysDateStr,
  formatDateBr,
  getDayOfWeekUtc,
  getHolidayName
} from '../utils/plantaoSchedule';

interface ModalFeriasAfastamentoUsuarioProps {
  targetUser: User;
  currentUser: User;
  canManageAfastamento: boolean;
  initialTab?: 'FERIAS' | 'AFASTAMENTO';
  onClose: () => void;
  onChanged?: () => void;
}

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export const ModalFeriasAfastamentoUsuario: React.FC<ModalFeriasAfastamentoUsuarioProps> = ({
  targetUser,
  currentUser,
  canManageAfastamento,
  initialTab = 'FERIAS',
  onClose,
  onChanged
}) => {
  const [activeTab, setActiveTab] = useState<'FERIAS' | 'AFASTAMENTO'>(
    initialTab === 'AFASTAMENTO' && canManageAfastamento ? 'AFASTAMENTO' : 'FERIAS'
  );

  const [loading, setLoading] = useState(true);
  const [feriasList, setFeriasList] = useState<UsuarioFerias[]>([]);
  const [afastamentosList, setAfastamentosList] = useState<UsuarioAfastamento[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Form Férias
  const currentYear = new Date().getFullYear();
  const [tipoFerias, setTipoFerias] = useState<FeriasTipo>('REGULAMENTAR');
  const [anoReferencia, setAnoReferencia] = useState<number>(currentYear);
  const [feriasInicio, setFeriasInicio] = useState<string>(getTodayIso());
  const [feriasRetorno, setFeriasRetorno] = useState<string>(() =>
    calculateReturnDateFromBusinessDays(getTodayIso(), 10)
  );
  const [premioDiasCorridos, setPremioDiasCorridos] = useState<15 | 30>(30);
  const [feriasObs, setFeriasObs] = useState<string>('');
  const [savingFerias, setSavingFerias] = useState(false);
  const [deletingFeriasId, setDeletingFeriasId] = useState<string | null>(null);

  // Form Afastamento
  const [afastInicio, setAfastInicio] = useState<string>(getTodayIso());
  const [afastFim, setAfastFim] = useState<string>('');
  const [afastMotivo, setAfastMotivo] = useState<string>('');
  const [afastExibirNaEscala, setAfastExibirNaEscala] = useState<boolean>(true);
  const [savingAfast, setSavingAfast] = useState(false);
  const [updatingAfastId, setUpdatingAfastId] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [feriasRes, afastRes] = await Promise.all([
        storage.getUsuariosFerias({ userId: targetUser.id }),
        storage.getUsuariosAfastamentos({ userId: targetUser.id })
      ]);
      setFeriasList(feriasRes);
      setAfastamentosList(afastRes);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetUser.id]);

  // Keep anoReferencia synced with feriasInicio year when changing start date
  const handleFeriasInicioChange = (val: string) => {
    setFeriasInicio(val);
    const m = /^(\d{4})-\d{2}-\d{2}$/.exec(val);
    if (m) {
      setAnoReferencia(Number(m[1]));
    }
  };

  // Annual usage for Férias Regulamentares in anoReferencia
  const regulamentarUsedDays = useMemo(() => {
    return feriasList
      .filter((f) => f.tipo === 'REGULAMENTAR' && Number(f.anoReferencia) === Number(anoReferencia))
      .reduce((acc, f) => acc + (Number(f.diasUteis) || 0), 0);
  }, [feriasList, anoReferencia]);

  const regulamentarRemainingDays = Math.max(0, 25 - regulamentarUsedDays);

  const premioCalc = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(feriasInicio)) {
      return { ultimoDiaFerias: '', dataRetorno: '' };
    }
    return calculateFeriasPremioReturnDate(feriasInicio, premioDiasCorridos);
  }, [feriasInicio, premioDiasCorridos]);

  const effectiveReturnDate = tipoFerias === 'PREMIO' ? premioCalc.dataRetorno : feriasRetorno;

  const calculatedDiasUteis = useMemo(() => {
    if (tipoFerias !== 'REGULAMENTAR') return 0;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(feriasInicio) || !/^\d{4}-\d{2}-\d{2}$/.test(feriasRetorno)) {
      return 0;
    }
    return countBusinessDaysBetween(feriasInicio, feriasRetorno);
  }, [tipoFerias, feriasInicio, feriasRetorno]);

  // Collect holidays inside [feriasInicio, effectiveReturnDate)
  const holidaysInRange = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(feriasInicio) || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveReturnDate)) {
      return [];
    }
    const diff = diffDaysDateStr(effectiveReturnDate, feriasInicio);
    if (diff <= 0 || diff > 90) return [];
    const found: Array<{ date: string; name: string }> = [];
    for (let i = 0; i < diff; i++) {
      const cur = addDaysDateStr(feriasInicio, i);
      const h = getHolidayName(cur);
      if (h) found.push({ date: cur, name: h });
    }
    return found;
  }, [feriasInicio, effectiveReturnDate]);

  const returnFallsOnFriday = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveReturnDate)) return false;
    return getDayOfWeekUtc(effectiveReturnDate) === 5;
  }, [effectiveReturnDate]);

  const handleQuickFillBusinessDays = (days: number) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(feriasInicio)) return;
    setFeriasRetorno(calculateReturnDateFromBusinessDays(feriasInicio, days));
  };

  const handleSaveFerias = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(feriasInicio)) {
      setErrorMsg('Informe uma data de saída válida.');
      return;
    }

    if (tipoFerias === 'REGULAMENTAR') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(feriasRetorno) || feriasRetorno <= feriasInicio) {
        setErrorMsg('A data de retorno deve ser posterior à data de saída.');
        return;
      }
      if (calculatedDiasUteis <= 0) {
        setErrorMsg('O período informado não contém nenhum dia útil (desconsiderando sábados, domingos e feriados).');
        return;
      }
      if (regulamentarUsedDays + calculatedDiasUteis > 25) {
        setErrorMsg(
          `Limite anual excedido para ${anoReferencia}: já utilizados ${regulamentarUsedDays} de 25 dias úteis (saldo restante: ${regulamentarRemainingDays} dias úteis).`
        );
        return;
      }
    }

    setSavingFerias(true);
    try {
      const res = await storage.saveUsuarioFerias({
        userId: targetUser.id,
        tipo: tipoFerias,
        anoReferencia,
        dataInicio: feriasInicio,
        dataRetorno: effectiveReturnDate,
        diasCorridos: tipoFerias === 'PREMIO' ? premioDiasCorridos : undefined,
        observacao: feriasObs.trim() || undefined
      });
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao registrar férias.');
        return;
      }
      setFeriasObs('');
      setSuccessMsg(
        tipoFerias === 'REGULAMENTAR'
          ? `Férias Regulamentares registradas (${res.data?.diasUteis || calculatedDiasUteis} dias úteis).`
          : `Férias-Prêmio de ${premioDiasCorridos} dias corridos registradas com retorno obrigatório em ${formatDateBr(res.data?.dataRetorno || effectiveReturnDate)}.`
      );
      await loadData();
      onChanged?.();
    } finally {
      setSavingFerias(false);
    }
  };

  const handleDeleteFerias = async (id: string) => {
    setErrorMsg('');
    setSuccessMsg('');
    setDeletingFeriasId(id);
    try {
      const res = await storage.deleteUsuarioFerias(id);
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao remover férias.');
        return;
      }
      setSuccessMsg('Período de férias removido.');
      await loadData();
      onChanged?.();
    } finally {
      setDeletingFeriasId(null);
    }
  };

  const handleSaveAfastamento = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const motivoClean = afastMotivo.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(afastInicio)) {
      setErrorMsg('Informe a data de início do afastamento.');
      return;
    }
    if (afastFim && (!/^\d{4}-\d{2}-\d{2}$/.test(afastFim) || afastFim < afastInicio)) {
      setErrorMsg('A data de término do afastamento deve ser igual ou posterior à data de início.');
      return;
    }
    if (!motivoClean) {
      setErrorMsg('Informe o motivo do afastamento das atividades (até 200 caracteres).');
      return;
    }
    if (motivoClean.length > 200) {
      setErrorMsg('O motivo do afastamento deve ter no máximo 200 caracteres.');
      return;
    }

    setSavingAfast(true);
    try {
      const res = await storage.saveUsuarioAfastamento({
        userId: targetUser.id,
        dataInicio: afastInicio,
        dataFim: afastFim || null,
        motivo: motivoClean,
        exibirNaEscala: afastExibirNaEscala
      });
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao registrar afastamento.');
        return;
      }
      setAfastMotivo('');
      setAfastFim('');
      setSuccessMsg(
        afastExibirNaEscala
          ? 'Afastamento registrado. O usuário aparecerá como (Afastado) na escala.'
          : 'Afastamento registrado. O nome do usuário será ocultado da escala.'
      );
      await loadData();
      onChanged?.();
    } finally {
      setSavingAfast(false);
    }
  };

  const handleToggleAfastamentoVisibility = async (af: UsuarioAfastamento) => {
    setErrorMsg('');
    setSuccessMsg('');
    setUpdatingAfastId(af.id);
    try {
      const res = await storage.updateUsuarioAfastamento(af.id, {
        exibirNaEscala: !af.exibirNaEscala
      });
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao atualizar visibilidade na escala.');
        return;
      }
      setSuccessMsg(
        !af.exibirNaEscala
          ? 'Usuário configurado para aparecer como (Afastado) na escala.'
          : 'Usuário configurado para ficar oculto na escala durante o afastamento.'
      );
      await loadData();
      onChanged?.();
    } finally {
      setUpdatingAfastId(null);
    }
  };

  const handleToggleAfastamentoAtivo = async (af: UsuarioAfastamento) => {
    setErrorMsg('');
    setSuccessMsg('');
    setUpdatingAfastId(af.id);
    try {
      const res = await storage.updateUsuarioAfastamento(af.id, {
        ativo: !af.ativo
      });
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao atualizar status do afastamento.');
        return;
      }
      setSuccessMsg(af.ativo ? 'Afastamento encerrado.' : 'Afastamento reativado.');
      await loadData();
      onChanged?.();
    } finally {
      setUpdatingAfastId(null);
    }
  };

  const handleDeleteAfastamento = async (id: string) => {
    setErrorMsg('');
    setSuccessMsg('');
    setUpdatingAfastId(id);
    try {
      const res = await storage.deleteUsuarioAfastamento(id);
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao excluir afastamento.');
        return;
      }
      setSuccessMsg('Registro de afastamento excluído.');
      await loadData();
      onChanged?.();
    } finally {
      setUpdatingAfastId(null);
    }
  };

  const isSelf = currentUser.id === targetUser.id;
  const canEditFerias = canManageAfastamento || isSelf;

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl shadow-2xl my-6 overflow-hidden">
        {/* Header */}
        <div className="bg-slate-950/80 px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <Sun className="w-5 h-5 text-amber-400" />
              <span>Férias e Afastamentos — {targetUser.name}</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
              MASP: {formatMasp(targetUser.masp)} • {targetUser.cargo}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-4 flex items-center gap-2 border-b border-slate-800 bg-slate-900/60">
          <button
            type="button"
            onClick={() => {
              setActiveTab('FERIAS');
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 ${
              activeTab === 'FERIAS'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sun className="w-4 h-4" />
            <span>Férias ({feriasList.length})</span>
          </button>
          {canManageAfastamento && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('AFASTAMENTO');
                setErrorMsg('');
                setSuccessMsg('');
              }}
              className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 ${
                activeTab === 'AFASTAMENTO'
                  ? 'border-rose-400 text-rose-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <UserX className="w-4 h-4" />
              <span>Afastamento de Atividades ({afastamentosList.filter((a) => a.ativo).length})</span>
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {errorMsg && (
            <div className="bg-red-500/10 border border-red-500/40 rounded-xl px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl px-3.5 py-2.5 text-xs text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {activeTab === 'FERIAS' ? (
            <>
              {/* Quota bar for Férias Regulamentares */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-200 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-amber-400" />
                    <span>Saldo de Férias Regulamentares ({anoReferencia})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-amber-300 font-bold">
                      {regulamentarUsedDays} / 25 dias úteis usados
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                      Saldo: {regulamentarRemainingDays} dias úteis
                    </span>
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      regulamentarUsedDays >= 25 ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, (regulamentarUsedDays / 25) * 100)}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Férias Regulamentares podem ser parceladas até completar <strong>25 dias úteis no ano</strong> (desconsiderando sábados, domingos e feriados). Férias-Prêmio são de <strong>30 ou 15 dias corridos</strong> (podendo haver mais de uma no ano), com retorno obrigatório no <strong>próximo dia útil</strong>.
                </p>
              </div>

              {canEditFerias && (
                <form
                  onSubmit={handleSaveFerias}
                  className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      Registrar Novo Período de Férias
                    </span>
                    <div className="inline-flex rounded-xl bg-slate-900 border border-slate-700 p-1">
                      <button
                        type="button"
                        onClick={() => setTipoFerias('REGULAMENTAR')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                          tipoFerias === 'REGULAMENTAR'
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Férias Regulamentares
                      </button>
                      <button
                        type="button"
                        onClick={() => setTipoFerias('PREMIO')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                          tipoFerias === 'PREMIO'
                            ? 'bg-cyan-500 text-slate-950'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Férias-Prêmio
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 uppercase mb-1">
                        Ano de Referência
                      </label>
                      <input
                        type="number"
                        min={2020}
                        max={2100}
                        value={anoReferencia}
                        onChange={(e) => setAnoReferencia(Number(e.target.value) || currentYear)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 uppercase mb-1">
                        Dia de Saída *
                      </label>
                      <input
                        type="date"
                        value={feriasInicio}
                        onChange={(e) => handleFeriasInicioChange(e.target.value)}
                        required
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    {tipoFerias === 'REGULAMENTAR' ? (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-300 uppercase mb-1">
                          Dia de Retorno *
                        </label>
                        <input
                          type="date"
                          value={feriasRetorno}
                          min={feriasInicio}
                          onChange={(e) => setFeriasRetorno(e.target.value)}
                          required
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-300 uppercase mb-1">
                          Período Férias-Prêmio *
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPremioDiasCorridos(30)}
                            className={`py-2 rounded-xl text-xs font-bold border transition ${
                              premioDiasCorridos === 30
                                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                                : 'bg-slate-900 border-slate-700 text-slate-400'
                            }`}
                          >
                            30 dias corridos
                          </button>
                          <button
                            type="button"
                            onClick={() => setPremioDiasCorridos(15)}
                            className={`py-2 rounded-xl text-xs font-bold border transition ${
                              premioDiasCorridos === 15
                                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                                : 'bg-slate-900 border-slate-700 text-slate-400'
                            }`}
                          >
                            15 dias corridos
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {tipoFerias === 'REGULAMENTAR' ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">
                          Preencher retorno:
                        </span>
                        {[5, 10, 15, 25].map((d) => (
                          <button
                            key={d}
                            type="button"
                            disabled={d > regulamentarRemainingDays}
                            onClick={() => handleQuickFillBusinessDays(d)}
                            className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-amber-500/20 hover:text-amber-200 border border-slate-700 text-[10px] font-bold text-slate-300 disabled:opacity-35 transition"
                          >
                            +{d} úteis
                          </button>
                        ))}
                      </div>
                      <div className="text-xs font-mono">
                        Calculado:{' '}
                        <strong
                          className={
                            calculatedDiasUteis > regulamentarRemainingDays
                              ? 'text-red-400'
                              : 'text-emerald-400'
                          }
                        >
                          {calculatedDiasUteis} dia(s) útil(eis)
                        </strong>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-cyan-500/10 border border-cyan-500/30 rounded-xl px-3.5 py-2.5 text-xs text-cyan-100 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Último dia corrido ({premioDiasCorridos}º dia):{' '}
                        <strong className="font-mono">{formatDateBr(premioCalc.ultimoDiaFerias)}</strong>
                      </span>
                      <span>
                        Retorno obrigatório (próximo dia útil):{' '}
                        <strong className="font-mono text-amber-300">
                          {formatDateBr(premioCalc.dataRetorno)}
                        </strong>
                      </span>
                    </div>
                  )}

                  {holidaysInRange.length > 0 && (
                    <div className="text-[11px] text-slate-400 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5">
                      <strong className="text-amber-300">Feriados no período (não contabilizados como dia útil):</strong>{' '}
                      {holidaysInRange.map((h) => `${formatDateBr(h.date)} (${h.name})`).join(' • ')}
                    </div>
                  )}

                  {returnFallsOnFriday && (
                    <div className="bg-sky-500/10 border border-sky-500/30 rounded-xl px-3 py-2 text-[11px] text-sky-200 flex items-start gap-2">
                      <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                      <span>
                        O retorno cai em uma <strong>sexta-feira ({formatDateBr(effectiveReturnDate)})</strong>. Em caso de escala de plantão, se a equipe natural deste policial estiver de plantão no sábado seguinte, o retorno operacional será automaticamente transferido para o <strong>sábado</strong>.
                      </span>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
                    <div className="flex-1">
                      <label className="block text-[11px] font-semibold text-slate-300 uppercase mb-1">
                        Observação (Opcional)
                      </label>
                      <input
                        type="text"
                        value={feriasObs}
                        onChange={(e) => setFeriasObs(e.target.value.slice(0, 200))}
                        placeholder="Ex.: 1ª parcela de férias regulamentares / Férias-prêmio 2026..."
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingFerias}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{savingFerias ? 'Salvando...' : 'Adicionar Férias'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Registered vacations list */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Períodos de Férias Registrados ({feriasList.length})
                </h4>
                {loading ? (
                  <p className="text-xs text-slate-500 italic">Carregando registros...</p>
                ) : feriasList.length === 0 ? (
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 text-xs text-slate-500 italic text-center">
                    Nenhum período de férias cadastrado para este usuário.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {feriasList.map((f) => (
                      <div
                        key={f.id}
                        className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                                f.tipo === 'PREMIO'
                                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                                  : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                              }`}
                            >
                              {f.tipo === 'PREMIO' ? 'Férias-Prêmio' : 'Férias Regulamentares'}
                            </span>
                            <span className="text-xs font-mono font-bold text-slate-100">
                              Saída: {formatDateBr(f.dataInicio)} → Retorno: {formatDateBr(f.dataRetorno)}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              ({f.tipo === 'PREMIO'
                                ? `${f.diasCorridos} dias corridos`
                                : `${f.diasUteis} dias úteis`} • Ref. {f.anoReferencia})
                            </span>
                          </div>
                          {f.observacao && (
                            <p className="text-[11px] text-slate-400">{f.observacao}</p>
                          )}
                        </div>
                        {canEditFerias && (
                          <button
                            type="button"
                            disabled={deletingFeriasId === f.id}
                            onClick={() => handleDeleteFerias(f.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-900 transition"
                            title="Excluir período de férias"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Afastamento Form */}
              <form
                onSubmit={handleSaveAfastamento}
                className="bg-slate-950/70 border border-rose-500/30 rounded-xl p-4 space-y-3.5"
              >
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                    <UserX className="w-4 h-4" />
                    <span>Registrar Afastamento das Atividades</span>
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Informe o período e o motivo (até 200 caracteres). Você pode escolher se o nome do policial continua aparecendo na escala marcado como <strong>(Afastado)</strong> ou se fica totalmente oculto da escala.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 uppercase mb-1">
                      Data de Início *
                    </label>
                    <input
                      type="date"
                      value={afastInicio}
                      onChange={(e) => setAfastInicio(e.target.value)}
                      required
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 uppercase mb-1">
                      Data de Término (Opcional — deixe em aberto se indeterminado)
                    </label>
                    <input
                      type="date"
                      value={afastFim}
                      min={afastInicio}
                      onChange={(e) => setAfastFim(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-300 uppercase">
                      Motivo do Afastamento *
                    </label>
                    <span
                      className={`text-[10px] font-mono font-bold ${
                        afastMotivo.length >= 190 ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      {afastMotivo.length}/200 caracteres
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={200}
                    value={afastMotivo}
                    onChange={(e) => setAfastMotivo(e.target.value.slice(0, 200))}
                    placeholder="Descreva objetivamente o motivo do afastamento (ex.: Licença médica, afastamento preventivo, curso externo...) — máximo 200 caracteres."
                    required
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-rose-500 resize-none"
                  />
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-200">
                      Exibição do nome na escala de plantão
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {afastExibirNaEscala
                        ? 'O nome do policial continuará aparecendo na equipe/escala com a marcação (Afastado).'
                        : 'O nome do policial NÃO aparecerá na escala enquanto estiver afastado.'}
                    </div>
                  </div>
                  <div className="inline-flex rounded-xl bg-slate-950 border border-slate-700 p-1">
                    <button
                      type="button"
                      onClick={() => setAfastExibirNaEscala(true)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition ${
                        afastExibirNaEscala
                          ? 'bg-rose-500 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Mostrar (Afastado)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAfastExibirNaEscala(false)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition ${
                        !afastExibirNaEscala
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Ocultar da Escala</span>
                    </button>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingAfast}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow flex items-center gap-1.5 disabled:opacity-50 transition"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{savingAfast ? 'Registrando...' : 'Registrar Afastamento'}</span>
                  </button>
                </div>
              </form>

              {/* Afastamentos List */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Histórico de Afastamentos ({afastamentosList.length})
                </h4>
                {loading ? (
                  <p className="text-xs text-slate-500 italic">Carregando registros...</p>
                ) : afastamentosList.length === 0 ? (
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 text-xs text-slate-500 italic text-center">
                    Nenhum afastamento registrado para este usuário.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {afastamentosList.map((af) => (
                      <div
                        key={af.id}
                        className={`bg-slate-950 border rounded-xl p-3 space-y-2 ${
                          af.ativo ? 'border-rose-500/40' : 'border-slate-800 opacity-70'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                                  af.ativo
                                    ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                                    : 'bg-slate-800 border-slate-700 text-slate-400'
                                }`}
                              >
                                {af.ativo ? 'Afastado (Ativo)' : 'Encerrado'}
                              </span>
                              <span className="text-xs font-mono font-bold text-slate-100">
                                Desde {formatDateBr(af.dataInicio)}
                                {af.dataFim ? ` até ${formatDateBr(af.dataFim)}` : ' (tempo indeterminado)'}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                  af.exibirNaEscala
                                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                    : 'bg-slate-800 border-slate-700 text-slate-300'
                                }`}
                              >
                                {af.exibirNaEscala ? 'Exibido como (Afastado)' : 'Oculto na escala'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-200">{af.motivo}</p>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={updatingAfastId === af.id}
                              onClick={() => handleToggleAfastamentoVisibility(af)}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200 transition"
                              title="Alternar visibilidade na escala"
                            >
                              {af.exibirNaEscala ? 'Ocultar na Escala' : 'Exibir (Afastado)'}
                            </button>
                            <button
                              type="button"
                              disabled={updatingAfastId === af.id}
                              onClick={() => handleToggleAfastamentoAtivo(af)}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-cyan-300 transition"
                            >
                              {af.ativo ? 'Encerrar' : 'Reativar'}
                            </button>
                            <button
                              type="button"
                              disabled={updatingAfastId === af.id}
                              onClick={() => handleDeleteAfastamento(af.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-900 transition"
                              title="Excluir afastamento"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
