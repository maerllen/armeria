import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Edit2,
  Eye,
  EyeOff,
  Info,
  Lock,
  Plus,
  ShieldCheck,
  Sun,
  Trash2,
  UserX,
  X
} from 'lucide-react';
import {
  EquipeUnidade,
  FeriasTipo,
  User,
  UsuarioAfastamento,
  UsuarioFerias
} from '../types';
import { storage } from '../services/storage';
import { formatMasp } from '../utils/masks';
import { getLocationHolidayLabel } from '../utils/feriadosBancarios';
import {
  HolidayLocationContext,
  addDaysDateStr,
  calculateFeriasPremioReturnDate,
  calculateReturnDateFromBusinessDays,
  countBusinessDaysBetween,
  detectFeriasTeamConflicts,
  diffDaysDateStr,
  formatDateBr,
  getAllowedRegulamentarPackages,
  getDayOfWeekUtc,
  getHolidayName,
  validateRegulamentarPackageDays
} from '../utils/plantaoSchedule';
import { MapaCalendarioFerias } from './MapaCalendarioFerias';

interface ModalFeriasAfastamentoUsuarioProps {
  targetUser: User;
  currentUser: User;
  canManageAfastamento: boolean;
  initialTab?: 'FERIAS' | 'AFASTAMENTO';
  location?: HolidayLocationContext;
  unitEquipes?: EquipeUnidade[];
  unitFeriasList?: UsuarioFerias[];
  allUsers?: User[];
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
  location,
  unitEquipes = [],
  unitFeriasList = [],
  allUsers = [],
  onClose,
  onChanged
}) => {
  const [activeTab, setActiveTab] = useState<'FERIAS' | 'AFASTAMENTO'>(
    initialTab === 'AFASTAMENTO' && canManageAfastamento ? 'AFASTAMENTO' : 'FERIAS'
  );

  const [loading, setLoading] = useState(true);
  const [feriasList, setFeriasList] = useState<UsuarioFerias[]>([]);
  const [afastamentosList, setAfastamentosList] = useState<UsuarioAfastamento[]>([]);
  const [loadedUnitFerias, setLoadedUnitFerias] = useState<UsuarioFerias[]>([]);
  const [loadedUnitEquipes, setLoadedUnitEquipes] = useState<EquipeUnidade[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Form Férias
  const currentYear = new Date().getFullYear();
  const [editingFeriasId, setEditingFeriasId] = useState<string | null>(null);
  const [tipoFerias, setTipoFerias] = useState<FeriasTipo>('REGULAMENTAR');
  const [anoReferencia, setAnoReferencia] = useState<number>(currentYear);
  const [feriasInicio, setFeriasInicio] = useState<string>(getTodayIso());
  const [regDiasUteis, setRegDiasUteis] = useState<number>(10);
  const [premioDiasCorridos, setPremioDiasCorridos] = useState<number>(30);
  const [feriasObs, setFeriasObs] = useState<string>('');
  const [savingFerias, setSavingFerias] = useState(false);
  const [deletingFeriasId, setDeletingFeriasId] = useState<string | null>(null);
  const [approvingFeriasId, setApprovingFeriasId] = useState<string | null>(null);

  // Form Afastamento
  const [afastInicio, setAfastInicio] = useState<string>(getTodayIso());
  const [afastFim, setAfastFim] = useState<string>('');
  const [afastMotivo, setAfastMotivo] = useState<string>('');
  const [afastExibirNaEscala, setAfastExibirNaEscala] = useState<boolean>(true);
  const [afastPodePlantaoPatrimonial, setAfastPodePlantaoPatrimonial] = useState<boolean>(false);
  const [savingAfast, setSavingAfast] = useState(false);
  const [updatingAfastId, setUpdatingAfastId] = useState<string | null>(null);

  const locationLabel = getLocationHolidayLabel(location);

  const loadData = async () => {
    setLoading(true);
    try {
      const needUnitFerias = unitFeriasList.length === 0 && Boolean(targetUser.unitId);
      const [feriasRes, afastRes, unitFeriasRes] = await Promise.all([
        storage.getUsuariosFerias({ userId: targetUser.id }),
        storage.getUsuariosAfastamentos({ userId: targetUser.id }),
        needUnitFerias
          ? storage.getUsuariosFerias({ unitId: targetUser.unitId })
          : Promise.resolve<UsuarioFerias[]>([])
      ]);
      setFeriasList(feriasRes);
      setAfastamentosList(afastRes);
      if (needUnitFerias) {
        setLoadedUnitFerias(unitFeriasRes);
      }
      if (unitEquipes.length === 0 && targetUser.unitId) {
        setLoadedUnitEquipes(
          storage.getEquipesUnidade().filter((e) => e.unitId === targetUser.unitId)
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetUser.id, targetUser.unitId]);

  const effectiveUnitEquipes = unitEquipes.length > 0 ? unitEquipes : loadedUnitEquipes;
  const effectiveUnitFeriasList = useMemo(() => {
    const base = unitFeriasList.length > 0 ? unitFeriasList : loadedUnitFerias;
    if (base.length > 0) return base;
    return feriasList;
  }, [unitFeriasList, loadedUnitFerias, feriasList]);

  const allUsersById = useMemo(() => {
    const map = new Map<string, User>();
    const sourceUsers = allUsers.length > 0 ? allUsers : storage.getUsers();
    for (const u of sourceUsers) map.set(u.id, u);
    map.set(targetUser.id, targetUser);
    return map;
  }, [allUsers, targetUser]);

  const handleFeriasInicioChange = (val: string) => {
    setFeriasInicio(val);
    const m = /^(\d{4})-\d{2}-\d{2}$/.exec(val);
    if (m && !editingFeriasId) {
      setAnoReferencia(Number(m[1]));
    }
  };

  const resetFeriasForm = () => {
    setEditingFeriasId(null);
    setFeriasObs('');
    setTipoFerias('REGULAMENTAR');
    setAnoReferencia(currentYear);
    setFeriasInicio(getTodayIso());
    setRegDiasUteis(10);
    setPremioDiasCorridos(30);
  };

  const startEditFerias = (f: UsuarioFerias) => {
    setErrorMsg('');
    setSuccessMsg('');
    setEditingFeriasId(f.id);
    setTipoFerias(f.tipo);
    setAnoReferencia(Number(f.anoReferencia || currentYear));
    setFeriasInicio(f.dataInicio);
    setRegDiasUteis(Number(f.diasUteis || 10));
    setPremioDiasCorridos(Math.max(1, Math.min(30, Number(f.diasCorridos || 30))));
    setFeriasObs(f.observacao || '');
  };

  // Annual usage for Férias Regulamentares in anoReferencia (excluding the entry being edited)
  const regulamentarUsedDays = useMemo(() => {
    return feriasList
      .filter(
        (f) =>
          f.id !== editingFeriasId &&
          f.tipo === 'REGULAMENTAR' &&
          Number(f.anoReferencia) === Number(anoReferencia)
      )
      .reduce((acc, f) => acc + (Number(f.diasUteis) || 0), 0);
  }, [feriasList, anoReferencia, editingFeriasId]);

  const regulamentarRemainingDays = Math.max(0, 25 - regulamentarUsedDays);
  const regPackageRule = useMemo(
    () => getAllowedRegulamentarPackages(regulamentarUsedDays),
    [regulamentarUsedDays]
  );

  useEffect(() => {
    if (regPackageRule.allowed.length > 0 && !regPackageRule.allowed.includes(regDiasUteis)) {
      setRegDiasUteis(regPackageRule.allowed[0]);
    }
  }, [regPackageRule.allowed, regDiasUteis]);

  const regPackageOptions = useMemo(() => {
    const base = [10, 15, 25];
    for (const d of regPackageRule.allowed) {
      if (!base.includes(d)) base.push(d);
    }
    return base.sort((a, b) => a - b);
  }, [regPackageRule.allowed]);

  const premioUsedDays = useMemo(() => {
    return feriasList
      .filter(
        (f) =>
          f.id !== editingFeriasId &&
          f.tipo === 'PREMIO' &&
          Number(f.anoReferencia) === Number(anoReferencia)
      )
      .reduce((acc, f) => acc + (Number(f.diasCorridos) || 0), 0);
  }, [feriasList, anoReferencia, editingFeriasId]);

  const premioRemainingDays = Math.max(0, 30 - premioUsedDays);

  const premioCalc = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(feriasInicio)) {
      return { ultimoDiaFerias: '', dataRetorno: '' };
    }
    return calculateFeriasPremioReturnDate(feriasInicio, premioDiasCorridos, location);
  }, [feriasInicio, premioDiasCorridos, location]);

  const regReturnDate = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(feriasInicio) || regDiasUteis <= 0) return '';
    return calculateReturnDateFromBusinessDays(feriasInicio, regDiasUteis, location);
  }, [feriasInicio, regDiasUteis, location]);

  const effectiveReturnDate = tipoFerias === 'PREMIO' ? premioCalc.dataRetorno : regReturnDate;

  const calculatedDiasUteis = useMemo(() => {
    if (tipoFerias !== 'REGULAMENTAR') return 0;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(feriasInicio) || !/^\d{4}-\d{2}-\d{2}$/.test(regReturnDate)) {
      return 0;
    }
    return countBusinessDaysBetween(feriasInicio, regReturnDate, location);
  }, [tipoFerias, feriasInicio, regReturnDate, location]);

  const calculatedDiasCorridos = useMemo(() => {
    if (tipoFerias === 'PREMIO') return premioDiasCorridos;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(feriasInicio) || !/^\d{4}-\d{2}-\d{2}$/.test(regReturnDate)) {
      return 0;
    }
    return Math.max(0, diffDaysDateStr(regReturnDate, feriasInicio));
  }, [tipoFerias, premioDiasCorridos, feriasInicio, regReturnDate]);

  const holidaysInRange = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(feriasInicio) || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveReturnDate)) {
      return [];
    }
    const diff = diffDaysDateStr(effectiveReturnDate, feriasInicio);
    if (diff <= 0 || diff > 90) return [];
    const found: Array<{ date: string; name: string }> = [];
    for (let i = 0; i < diff; i++) {
      const cur = addDaysDateStr(feriasInicio, i);
      const h = getHolidayName(cur, location);
      if (h) found.push({ date: cur, name: h });
    }
    return found;
  }, [feriasInicio, effectiveReturnDate, location]);

  const teamConflict = useMemo(() => {
    if (effectiveUnitEquipes.length === 0 || effectiveUnitFeriasList.length === 0) return null;
    if (!effectiveReturnDate || !feriasInicio) return null;
    const res = detectFeriasTeamConflicts({
      targetUser: { id: targetUser.id, name: targetUser.name, masp: targetUser.masp },
      equipes: effectiveUnitEquipes,
      feriasList: effectiveUnitFeriasList,
      allUsersById,
      candidateStart: feriasInicio,
      candidateReturn: effectiveReturnDate,
      excludeFeriasId: editingFeriasId || undefined
    });
    return res.hasConflict ? res : null;
  }, [
    effectiveUnitEquipes,
    effectiveUnitFeriasList,
    allUsersById,
    targetUser,
    feriasInicio,
    effectiveReturnDate,
    editingFeriasId
  ]);

  const returnFallsOnFriday = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveReturnDate)) return false;
    return getDayOfWeekUtc(effectiveReturnDate) === 5;
  }, [effectiveReturnDate]);

  const feriasFormBlocked =
    (tipoFerias === 'REGULAMENTAR' && regPackageRule.isComplete) ||
    (tipoFerias === 'PREMIO' && premioRemainingDays <= 0);

  const handleSaveFerias = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(feriasInicio)) {
      setErrorMsg('Informe uma data de saída válida.');
      return;
    }

    if (tipoFerias === 'REGULAMENTAR') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(regReturnDate) || regReturnDate <= feriasInicio) {
        setErrorMsg('Não foi possível calcular a data de retorno para o período informado.');
        return;
      }
      const pkgCheck = validateRegulamentarPackageDays(
        regulamentarUsedDays,
        calculatedDiasUteis,
        anoReferencia
      );
      if (!pkgCheck.valid) {
        setErrorMsg(pkgCheck.error || 'Período de férias regulamentares inválido.');
        return;
      }
    } else if (premioDiasCorridos < 1 || premioDiasCorridos > premioRemainingDays) {
      setErrorMsg(
        `Limite anual de Férias-Prêmio excedido para ${anoReferencia}: já utilizados ${premioUsedDays} de 30 dias corridos (saldo restante: ${premioRemainingDays} dias).`
      );
      return;
    }

    setSavingFerias(true);
    try {
      const payload = {
        tipo: tipoFerias,
        anoReferencia,
        dataInicio: feriasInicio,
        dataRetorno: effectiveReturnDate,
        diasCorridos: tipoFerias === 'PREMIO' ? premioDiasCorridos : undefined,
        observacao: feriasObs.trim() || undefined
      };
      const res = editingFeriasId
        ? await storage.updateUsuarioFerias(editingFeriasId, payload)
        : await storage.saveUsuarioFerias({ ...payload, userId: targetUser.id });

      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao salvar férias.');
        return;
      }
      setSuccessMsg(
        editingFeriasId
          ? `Período de férias atualizado (${res.data?.diasUteis || calculatedDiasUteis} dias úteis / ${res.data?.diasCorridos || calculatedDiasCorridos} dias corridos).`
          : tipoFerias === 'REGULAMENTAR'
            ? `Previsão de Férias Regulamentares registrada (${res.data?.diasUteis || calculatedDiasUteis} dias úteis / ${res.data?.diasCorridos || calculatedDiasCorridos} dias corridos).`
            : `Previsão de Férias-Prêmio de ${premioDiasCorridos} dias corridos registrada com retorno obrigatório em ${formatDateBr(res.data?.dataRetorno || effectiveReturnDate)}.`
      );
      resetFeriasForm();
      await loadData();
      onChanged?.();
    } finally {
      setSavingFerias(false);
    }
  };

  const handleAprovarFerias = async (id: string) => {
    setErrorMsg('');
    setSuccessMsg('');
    setApprovingFeriasId(id);
    try {
      const res = await storage.aprovarUsuarioFerias(id);
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao aprovar férias.');
        return;
      }
      setSuccessMsg('Férias aprovadas com sucesso! Alterações futuras agora exigem privilégio no módulo Usuários.');
      await loadData();
      onChanged?.();
    } finally {
      setApprovingFeriasId(null);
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
      if (editingFeriasId === id) resetFeriasForm();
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
        exibirNaEscala: afastExibirNaEscala,
        podeParticiparPlantaoPatrimonial: afastPodePlantaoPatrimonial
      });
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao registrar afastamento.');
        return;
      }
      setAfastMotivo('');
      setAfastFim('');
      setAfastPodePlantaoPatrimonial(false);
      setSuccessMsg(
        afastPodePlantaoPatrimonial
          ? 'Afastamento registrado. Usuário marcado como LIBERADO para participar do plantão patrimonial.'
          : 'Afastamento registrado. Usuário marcado como IMPEDIDO de participar do plantão patrimonial (será retirado da escala).'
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

  const handleToggleAfastamentoPatrimonial = async (af: UsuarioAfastamento) => {
    setErrorMsg('');
    setSuccessMsg('');
    setUpdatingAfastId(af.id);
    const nextVal = !(af.podeParticiparPlantaoPatrimonial === true);
    try {
      const res = await storage.updateUsuarioAfastamento(af.id, {
        podeParticiparPlantaoPatrimonial: nextVal
      });
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao atualizar participação no plantão patrimonial.');
        return;
      }
      setSuccessMsg(
        nextVal
          ? 'Usuário liberado para participar do plantão patrimonial mesmo afastado.'
          : 'Usuário impedido de participar do plantão patrimonial durante o afastamento.'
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
              MASP: {formatMasp(targetUser.masp)} • {targetUser.cargo} • Feriados bancários: {locationLabel}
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
              <span>Afastamento das Funções ({afastamentosList.filter((a) => a.ativo).length})</span>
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
                    {regPackageRule.isComplete ? (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[10px] font-bold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        Pedido Completo (25/25)
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                        Saldo: {regulamentarRemainingDays} dias úteis
                      </span>
                    )}
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      regulamentarUsedDays >= 25 ? 'bg-emerald-400' : 'bg-amber-500'
                    }`}
                    style={{ width: `${Math.min(100, (regulamentarUsedDays / 25) * 100)}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Dias úteis consideram segunda a sexta, excluindo sábados, domingos e feriados bancários ({locationLabel}). Férias Regulamentares: <strong>25 dias úteis/ano</strong> (inteiro ou parcelado em <strong>10 + 15 dias úteis</strong>). Férias-Prêmio: <strong>15 ou 30 dias corridos</strong>.
                </p>
              </div>

              {canEditFerias && (
                <form
                  onSubmit={handleSaveFerias}
                  className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      {editingFeriasId ? 'Alterar Período de Férias' : 'Registrar Novo Período de Férias'}
                    </span>
                    <div className="flex items-center gap-2">
                      {editingFeriasId && (
                        <button
                          type="button"
                          onClick={resetFeriasForm}
                          className="text-[11px] text-slate-400 hover:text-slate-200 underline"
                        >
                          Cancelar edição
                        </button>
                      )}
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
                  </div>

                  {tipoFerias === 'REGULAMENTAR' && (
                    <div
                      className={`rounded-xl px-3 py-2 text-xs border flex items-center gap-2 ${
                        regPackageRule.isComplete
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                          : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                      }`}
                    >
                      {regPackageRule.isComplete ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <span>
                        <strong>{anoReferencia}:</strong> {regPackageRule.statusLabel}
                      </span>
                    </div>
                  )}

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
                        disabled={feriasFormBlocked}
                        onChange={(e) => handleFeriasInicioChange(e.target.value)}
                        required
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-50"
                      />
                    </div>

                    {tipoFerias === 'REGULAMENTAR' ? (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-300 uppercase mb-1">
                          Período (Dias Úteis) *
                        </label>
                        <div className="flex items-center gap-1.5">
                          {regPackageOptions.map((d) => {
                            const isAllowed = regPackageRule.allowed.includes(d);
                            const isSelected = !regPackageRule.isComplete && regDiasUteis === d;
                            const disabledReason = regPackageRule.isComplete
                              ? 'Pedido anual já completo (25/25 dias úteis).'
                              : regPackageRule.requiredNext
                                ? `Obrigatório selecionar ${regPackageRule.requiredNext} dias úteis para completar 25 dias úteis no ano.`
                                : 'Opção indisponível para o saldo atual.';
                            return (
                              <button
                                key={d}
                                type="button"
                                disabled={!isAllowed}
                                title={!isAllowed ? disabledReason : `Selecionar ${d} dias úteis`}
                                onClick={() => setRegDiasUteis(d)}
                                className={`flex-1 py-2 rounded-xl text-xs font-bold border transition ${
                                  isSelected
                                    ? 'bg-amber-500 text-slate-950 border-amber-300 shadow'
                                    : isAllowed
                                      ? 'bg-slate-900 hover:bg-amber-500/20 border-slate-700 text-slate-200'
                                      : 'bg-slate-950 border-slate-800 text-slate-600 line-through cursor-not-allowed opacity-45'
                                }`}
                              >
                                {d}d
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-300 uppercase mb-1">
                          Dias Corridos (Saldo: {premioRemainingDays}/30) *
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, premioRemainingDays)}
                            value={premioDiasCorridos}
                            disabled={premioRemainingDays <= 0}
                            onChange={(e) =>
                              setPremioDiasCorridos(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
                            }
                            className="w-20 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-slate-100 font-mono text-center focus:outline-none focus:border-cyan-500 disabled:opacity-50"
                          />
                          {[15, 30].map((d) => (
                            <button
                              key={d}
                              type="button"
                              disabled={d > premioRemainingDays}
                              onClick={() => setPremioDiasCorridos(d)}
                              className={`flex-1 py-2 rounded-xl text-xs font-bold border transition disabled:opacity-35 ${
                                premioDiasCorridos === d
                                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                                  : 'bg-slate-900 border-slate-700 text-slate-400'
                              }`}
                            >
                              {d}d
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {tipoFerias === 'REGULAMENTAR' ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono">
                      <span className="text-slate-400">
                        Retorno automático (próx. dia útil):{' '}
                        <strong className="text-amber-300">
                          {feriasFormBlocked ? '—' : formatDateBr(effectiveReturnDate)}
                        </strong>
                      </span>
                      <div>
                        <strong
                          className={
                            calculatedDiasUteis > regulamentarRemainingDays
                              ? 'text-red-400'
                              : 'text-emerald-400'
                          }
                        >
                          {feriasFormBlocked ? '25/25 úteis' : `${calculatedDiasUteis} útil(eis)`}
                        </strong>{' '}
                        {!feriasFormBlocked && (
                          <span className="text-slate-400">/ {calculatedDiasCorridos} corrido(s)</span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-cyan-500/10 border border-cyan-500/30 rounded-xl px-3.5 py-2.5 text-xs text-cyan-100 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Último dia ({premioDiasCorridos}º corrido):{' '}
                        <strong className="font-mono">{formatDateBr(premioCalc.ultimoDiaFerias)}</strong>
                      </span>
                      <span>
                        Retorno (próx. dia útil):{' '}
                        <strong className="font-mono text-amber-300">
                          {formatDateBr(premioCalc.dataRetorno)}
                        </strong>
                      </span>
                    </div>
                  )}

                  {teamConflict && !feriasFormBlocked && (
                    <div className="bg-amber-500/15 border border-amber-500/50 rounded-xl px-3.5 py-2.5 text-xs text-amber-100 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <div className="font-bold text-amber-300">
                          Alerta de Conflito na Equipe ({teamConflict.equipeNames.join(', ')})
                        </div>
                        <p className="text-[11px]">{teamConflict.message}</p>
                        <p className="text-[11px] text-emerald-300 font-semibold">
                          Selecione abaixo no mapa uma das datas em verde sugeridas sem conflito.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Mapa interativo de datas possíveis em verde */}
                  <MapaCalendarioFerias
                    targetUser={{ id: targetUser.id, name: targetUser.name, masp: targetUser.masp }}
                    tipo={tipoFerias}
                    durationDays={
                      tipoFerias === 'PREMIO'
                        ? Math.min(premioDiasCorridos, premioRemainingDays)
                        : regPackageRule.isComplete
                          ? 0
                          : regDiasUteis
                    }
                    anoReferencia={anoReferencia}
                    selectedStart={feriasFormBlocked ? '' : feriasInicio}
                    selectedReturn={feriasFormBlocked ? '' : effectiveReturnDate}
                    ownFeriasList={feriasList}
                    unitEquipes={effectiveUnitEquipes}
                    unitFeriasList={effectiveUnitFeriasList}
                    allUsersById={allUsersById}
                    location={location}
                    excludeFeriasId={editingFeriasId || undefined}
                    disabled={feriasFormBlocked}
                    hasActiveConflict={Boolean(teamConflict && !feriasFormBlocked)}
                    onSelectStartDate={(iso) => handleFeriasInicioChange(iso)}
                  />

                  {holidaysInRange.length > 0 && !feriasFormBlocked && (
                    <div className="text-[11px] text-slate-400 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5">
                      <strong className="text-amber-300">Feriados bancários no período ({locationLabel}):</strong>{' '}
                      {holidaysInRange.map((h) => `${formatDateBr(h.date)} (${h.name})`).join(' • ')}
                    </div>
                  )}

                  {returnFallsOnFriday && !feriasFormBlocked && (
                    <div className="bg-sky-500/10 border border-sky-500/30 rounded-xl px-3 py-2 text-[11px] text-sky-200 flex items-start gap-2">
                      <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                      <span>
                        O retorno cai em uma <strong>sexta-feira ({formatDateBr(effectiveReturnDate)})</strong>. Em caso de escala de plantão com turno no sábado seguinte, o retorno operacional será transferido automaticamente para o <strong>sábado</strong>.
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
                        disabled={feriasFormBlocked}
                        onChange={(e) => setFeriasObs(e.target.value.slice(0, 200))}
                        placeholder="Ex.: 1ª parcela de férias regulamentares / Férias-prêmio 2026..."
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-50"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingFerias || feriasFormBlocked}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
                    >
                      {editingFeriasId ? <CheckCircle2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                      <span>
                        {savingFerias ? 'Salvando...' : editingFeriasId ? 'Salvar Alteração' : 'Adicionar Previsão'}
                      </span>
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
                    {feriasList.map((f) => {
                      const isApproved = f.statusAprovacao === 'APROVADA';
                      const canModifyEntry = canManageAfastamento || (isSelf && !isApproved);
                      return (
                        <div
                          key={f.id}
                          className={`bg-slate-950 border rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 ${
                            isApproved ? 'border-emerald-500/40' : 'border-slate-800'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                                  f.tipo === 'PREMIO'
                                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                                    : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                }`}
                              >
                                {f.tipo === 'PREMIO' ? 'Férias-Prêmio' : 'Regulamentares'}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border inline-flex items-center gap-1 ${
                                  isApproved
                                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                                    : 'bg-slate-800 border-slate-700 text-amber-200'
                                }`}
                              >
                                {isApproved ? <ShieldCheck className="w-3 h-3" /> : null}
                                <span>{isApproved ? 'Férias Aprovada' : 'Previsão de Férias'}</span>
                              </span>
                              {f.origem === 'COLETIVA' && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border bg-indigo-500/15 border-indigo-500/40 text-indigo-300">
                                  Coletiva
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                              <span className="font-bold text-slate-100">
                                {formatDateBr(f.dataInicio)} → {formatDateBr(f.dataRetorno)}
                              </span>
                              <span className="text-slate-400">
                                Ref. {f.anoReferencia} • {f.diasUteis} dia(s) útil(eis) • {f.diasCorridos} dia(s) corrido(s)
                              </span>
                            </div>
                            {f.observacao && (
                              <p className="text-[11px] text-slate-400">{f.observacao}</p>
                            )}
                            {isApproved && f.aprovadoPorNome && (
                              <p className="text-[10px] text-emerald-400/80">
                                Aprovado por {f.aprovadoPorNome}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            {canManageAfastamento && !isApproved && (
                              <button
                                type="button"
                                disabled={approvingFeriasId === f.id}
                                onClick={() => handleAprovarFerias(f.id)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold flex items-center gap-1 transition disabled:opacity-50"
                                title="Aprovar férias (bloqueia edição pelo usuário comum)"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{approvingFeriasId === f.id ? '...' : 'Aprovado'}</span>
                              </button>
                            )}
                            {canModifyEntry ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => startEditFerias(f)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-900 transition"
                                  title="Editar período de férias"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingFeriasId === f.id}
                                  onClick={() => handleDeleteFerias(f.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-900 transition"
                                  title="Excluir período de férias"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[10px] text-slate-400"
                                title="Aprovadas: alteração permitida somente por gestor do módulo Usuários"
                              >
                                <Lock className="w-3 h-3" />
                                <span>Bloqueado</span>
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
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
                    <span>Marcar Usuário como Afastado das Funções</span>
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Informe o motivo (até 200 caracteres) e defina se o usuário pode ou não participar do plantão patrimonial enquanto estiver afastado.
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
                      Data de Término (Opcional — indeterminado se vazio)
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
                    placeholder="Descreva objetivamente o motivo do afastamento (máximo 200 caracteres)."
                    required
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-rose-500 resize-none"
                  />
                </div>

                {/* Pode participar do plantão patrimonial? */}
                <div className="bg-slate-900 border border-amber-500/30 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-amber-200">
                      Pode participar do plantão patrimonial?
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {afastPodePlantaoPatrimonial
                        ? 'SIM — Mesmo afastado das funções, permanece apto na escala de plantão patrimonial.'
                        : 'NÃO — Será informado e retirado automaticamente da escala de plantão patrimonial.'}
                    </div>
                  </div>
                  <div className="inline-flex rounded-xl bg-slate-950 border border-slate-700 p-1">
                    <button
                      type="button"
                      onClick={() => setAfastPodePlantaoPatrimonial(true)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                        afastPodePlantaoPatrimonial
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Sim
                    </button>
                    <button
                      type="button"
                      onClick={() => setAfastPodePlantaoPatrimonial(false)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                        !afastPodePlantaoPatrimonial
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Não
                    </button>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-200">
                      Exibição do nome na escala de plantão
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {afastExibirNaEscala
                        ? 'O nome do policial aparecerá na escala com a marcação (Afastado).'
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
                      <span>Ocultar</span>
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
                    {afastamentosList.map((af) => {
                      const canPatrimonial = af.podeParticiparPlantaoPatrimonial === true;
                      return (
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
                                  {af.dataFim ? ` até ${formatDateBr(af.dataFim)}` : ' (indeterminado)'}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                    canPatrimonial
                                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                      : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                                  }`}
                                >
                                  Plantão Patrimonial: {canPatrimonial ? 'SIM' : 'NÃO'}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                    af.exibirNaEscala
                                      ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                      : 'bg-slate-800 border-slate-700 text-slate-300'
                                  }`}
                                >
                                  {af.exibirNaEscala ? 'Exibido (Afastado)' : 'Oculto'}
                                </span>
                              </div>
                              <p className="text-xs text-slate-200">{af.motivo}</p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={updatingAfastId === af.id}
                                onClick={() => handleToggleAfastamentoPatrimonial(af)}
                                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-amber-200 transition"
                              >
                                {canPatrimonial ? 'Impedir Patrimonial' : 'Liberar Patrimonial'}
                              </button>
                              <button
                                type="button"
                                disabled={updatingAfastId === af.id}
                                onClick={() => handleToggleAfastamentoVisibility(af)}
                                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200 transition"
                              >
                                {af.exibirNaEscala ? 'Ocultar' : 'Exibir'}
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
                      );
                    })}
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
