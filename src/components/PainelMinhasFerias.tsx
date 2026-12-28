import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Edit2,
  Lock,
  Plus,
  ShieldCheck,
  Sun,
  Trash2
} from 'lucide-react';
import {
  Department,
  EquipeUnidade,
  FeriasTipo,
  Unit,
  User,
  UsuarioFerias
} from '../types';
import { storage } from '../services/storage';
import { getLocationHolidayLabel } from '../utils/feriadosBancarios';
import {
  HolidayLocationContext,
  calculateFeriasPremioReturnDate,
  calculateReturnDateFromBusinessDays,
  countBusinessDaysBetween,
  detectFeriasTeamConflicts,
  diffDaysDateStr,
  formatDateBr,
  getAllowedRegulamentarPackages,
  validateRegulamentarPackageDays
} from '../utils/plantaoSchedule';
import { MapaCalendarioFerias } from './MapaCalendarioFerias';

interface PainelMinhasFeriasProps {
  activeUser: User;
  unit?: Unit;
  department?: Department;
  allUsers: User[];
}

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export const PainelMinhasFerias: React.FC<PainelMinhasFeriasProps> = ({
  activeUser,
  unit,
  department,
  allUsers
}) => {
  const currentYear = new Date().getFullYear();
  const [feriasList, setFeriasList] = useState<UsuarioFerias[]>([]);
  const [unitFeriasList, setUnitFeriasList] = useState<UsuarioFerias[]>([]);
  const [unitEquipes, setUnitEquipes] = useState<EquipeUnidade[]>([]);
  const [loading, setLoading] = useState(true);

  const location: HolidayLocationContext = useMemo(
    () => ({
      estado: unit?.estado || department?.estado || undefined,
      cidade: unit?.cidade || department?.cidade || undefined
    }),
    [unit?.estado, unit?.cidade, department?.estado, department?.cidade]
  );
  const locationLabel = getLocationHolidayLabel(location);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [tipo, setTipo] = useState<FeriasTipo>('REGULAMENTAR');
  const [anoReferencia, setAnoReferencia] = useState<number>(currentYear);
  const [dataInicio, setDataInicio] = useState<string>(getTodayIso());
  const [regDiasUteis, setRegDiasUteis] = useState<number>(10);
  const [premioDias, setPremioDias] = useState<number>(30);
  const [observacao, setObservacao] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [mine, unitF] = await Promise.all([
        storage.getUsuariosFerias({ userId: activeUser.id }),
        activeUser.unitId ? storage.getUsuariosFerias({ unitId: activeUser.unitId }) : Promise.resolve([])
      ]);
      const eqs = activeUser.unitId
        ? storage.getEquipesUnidade().filter((e) => e.unitId === activeUser.unitId)
        : [];
      setFeriasList(mine);
      setUnitFeriasList(unitF);
      setUnitEquipes(eqs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUser.id, activeUser.unitId]);

  const allUsersById = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of allUsers) map.set(u.id, u);
    map.set(activeUser.id, activeUser);
    return map;
  }, [allUsers, activeUser]);

  const regUsed = useMemo(
    () =>
      feriasList
        .filter((f) => f.id !== editingId && f.tipo === 'REGULAMENTAR' && Number(f.anoReferencia) === Number(anoReferencia))
        .reduce((acc, f) => acc + Number(f.diasUteis || 0), 0),
    [feriasList, anoReferencia, editingId]
  );
  const regRemaining = Math.max(0, 25 - regUsed);
  const regPackageRule = useMemo(() => getAllowedRegulamentarPackages(regUsed), [regUsed]);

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

  const premioUsed = useMemo(
    () =>
      feriasList
        .filter((f) => f.id !== editingId && f.tipo === 'PREMIO' && Number(f.anoReferencia) === Number(anoReferencia))
        .reduce((acc, f) => acc + Number(f.diasCorridos || 0), 0),
    [feriasList, anoReferencia, editingId]
  );
  const premioRemaining = Math.max(0, 30 - premioUsed);

  const premioCalc = useMemo(
    () => calculateFeriasPremioReturnDate(dataInicio, premioDias, location),
    [dataInicio, premioDias, location]
  );

  const regReturn = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataInicio) || regDiasUteis <= 0) return '';
    return calculateReturnDateFromBusinessDays(dataInicio, regDiasUteis, location);
  }, [dataInicio, regDiasUteis, location]);

  const effectiveReturn = tipo === 'PREMIO' ? premioCalc.dataRetorno : regReturn;

  const calcUteis = useMemo(
    () =>
      tipo === 'REGULAMENTAR' && regReturn
        ? countBusinessDaysBetween(dataInicio, regReturn, location)
        : 0,
    [tipo, dataInicio, regReturn, location]
  );
  const calcCorridos = useMemo(
    () =>
      tipo === 'PREMIO'
        ? premioDias
        : regReturn && dataInicio
          ? Math.max(0, diffDaysDateStr(regReturn, dataInicio))
          : 0,
    [tipo, premioDias, dataInicio, regReturn]
  );

  const teamConflict = useMemo(() => {
    if (!effectiveReturn || !dataInicio) return null;
    const res = detectFeriasTeamConflicts({
      targetUser: { id: activeUser.id, name: activeUser.name, masp: activeUser.masp },
      equipes: unitEquipes,
      feriasList: unitFeriasList,
      allUsersById,
      candidateStart: dataInicio,
      candidateReturn: effectiveReturn,
      excludeFeriasId: editingId || undefined
    });
    return res.hasConflict ? res : null;
  }, [activeUser, unitEquipes, unitFeriasList, allUsersById, dataInicio, effectiveReturn, editingId]);

  const resetForm = () => {
    setEditingId(null);
    setTipo('REGULAMENTAR');
    setAnoReferencia(currentYear);
    setDataInicio(getTodayIso());
    setRegDiasUteis(10);
    setPremioDias(30);
    setObservacao('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (tipo === 'REGULAMENTAR') {
      const pkgCheck = validateRegulamentarPackageDays(regUsed, calcUteis, anoReferencia);
      if (!pkgCheck.valid) {
        setFeedback({ type: 'err', text: pkgCheck.error || 'Período de férias regulamentares inválido.' });
        return;
      }
    } else if (premioDias < 1 || premioDias > premioRemaining) {
      setFeedback({
        type: 'err',
        text: `Saldo insuficiente de Férias-Prêmio em ${anoReferencia} (${premioRemaining}/30 dias corridos disponíveis).`
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        tipo,
        anoReferencia,
        dataInicio,
        dataRetorno: effectiveReturn,
        diasCorridos: tipo === 'PREMIO' ? premioDias : undefined,
        observacao: observacao.trim() || undefined
      };
      const res = editingId
        ? await storage.updateUsuarioFerias(editingId, payload)
        : await storage.saveUsuarioFerias({ ...payload, userId: activeUser.id });
      if (!res.success) {
        setFeedback({ type: 'err', text: res.error || 'Erro ao salvar previsão de férias.' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: editingId
          ? 'Previsão de férias atualizada com sucesso.'
          : 'Previsão de férias lançada com sucesso. Aguarde aprovação no módulo Usuários.'
      });
      resetForm();
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setFeedback(null);
    setDeletingId(id);
    try {
      const res = await storage.deleteUsuarioFerias(id);
      if (!res.success) {
        setFeedback({ type: 'err', text: res.error || 'Erro ao remover férias.' });
        return;
      }
      if (editingId === id) resetForm();
      setFeedback({ type: 'ok', text: 'Previsão de férias removida.' });
      await loadData();
    } finally {
      setDeletingId(null);
    }
  };

  const formBlocked =
    (tipo === 'REGULAMENTAR' && regPackageRule.isComplete) ||
    (tipo === 'PREMIO' && premioRemaining <= 0);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
      <div className="border-b border-slate-800 pb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
          <Sun className="w-5 h-5 text-amber-400" />
          <span>Minhas Férias</span>
        </h2>
        {regPackageRule.isComplete ? (
          <span className="text-xs font-mono text-emerald-200 bg-emerald-500/20 border border-emerald-400/50 px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Pedido Completo ({anoReferencia}): 25/25 dias úteis
          </span>
        ) : (
          <span className="text-xs font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg font-bold">
            Saldo {anoReferencia}: {regRemaining} / 25 dias úteis
          </span>
        )}
      </div>

      <p className="text-xs text-slate-400">
        Lance ou ajuste seu <strong>Pedido de Férias</strong> (Regulamentares: <strong>25 dias úteis</strong> ou fracionado em <strong>10 + 15 dias úteis</strong> por ano; Férias-Prêmio: até 30 dias corridos).
        Calendário bancário: <strong className="text-slate-200">{locationLabel}</strong>.
        Após aprovação pelo gestor no módulo Usuários, alterações ficam bloqueadas neste perfil.
      </p>

      {feedback && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 border ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
              : 'bg-red-500/10 border-red-500/40 text-red-200'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-slate-900 border border-slate-700 p-1">
            <button
              type="button"
              onClick={() => setTipo('REGULAMENTAR')}
              className={`px-3 py-1 rounded-lg text-xs font-bold ${
                tipo === 'REGULAMENTAR' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
              }`}
            >
              Regulamentares
            </button>
            <button
              type="button"
              onClick={() => setTipo('PREMIO')}
              className={`px-3 py-1 rounded-lg text-xs font-bold ${
                tipo === 'PREMIO' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'
              }`}
            >
              Férias-Prêmio
            </button>
          </div>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-xs text-slate-400 hover:text-white underline">
              Cancelar edição
            </button>
          )}
        </div>

        {tipo === 'REGULAMENTAR' && (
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
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Ano</label>
            <select
              value={anoReferencia}
              onChange={(e) => setAnoReferencia(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono"
            >
              {[currentYear, currentYear + 1].map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Data de Saída</label>
            <input
              type="date"
              value={dataInicio}
              disabled={formBlocked}
              onChange={(e) => {
                setDataInicio(e.target.value);
                const m = /^(\d{4})-/.exec(e.target.value);
                if (m && !editingId) setAnoReferencia(Number(m[1]));
              }}
              required
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 disabled:opacity-50"
            />
          </div>
          {tipo === 'REGULAMENTAR' ? (
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Período (Dias Úteis)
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
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Dias Corridos (Saldo: {premioRemaining}/30)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, premioRemaining)}
                  value={premioDias}
                  disabled={premioRemaining <= 0}
                  onChange={(e) => setPremioDias(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                  className="w-20 bg-slate-900 border border-slate-700 rounded-xl px-2 py-2 text-xs text-slate-100 font-mono text-center disabled:opacity-50"
                />
                {[15, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={d > premioRemaining}
                    onClick={() => setPremioDias(d)}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold border disabled:opacity-35 ${
                      premioDias === d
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

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono bg-slate-900 rounded-lg px-3 py-2 border border-slate-800">
          <span className="text-slate-400">
            Retorno automático:{' '}
            <strong className="text-slate-100">
              {formBlocked ? '—' : formatDateBr(effectiveReturn)}
            </strong>
          </span>
          <span className={tipo === 'REGULAMENTAR' && calcUteis > regRemaining ? 'text-red-400 font-bold' : 'text-emerald-300 font-bold'}>
            {formBlocked
              ? '25/25 dias úteis completos'
              : tipo === 'REGULAMENTAR'
                ? `${calcUteis} úteis / ${calcCorridos} corridos`
                : `${premioDias} dias corridos`}
          </span>
        </div>

        {teamConflict && !formBlocked && (
          <div className="bg-amber-500/15 border border-amber-500/50 rounded-xl px-3.5 py-2.5 text-xs text-amber-100 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold text-amber-300">Alerta de Conflito na Equipe!</div>
              <p className="text-[11px]">{teamConflict.message}</p>
              <p className="text-[11px] text-emerald-300 font-semibold">
                Selecione abaixo no mapa uma das datas em verde sugeridas sem conflito.
              </p>
            </div>
          </div>
        )}

        {/* Mapa interativo de datas possíveis em verde */}
        <MapaCalendarioFerias
          targetUser={{ id: activeUser.id, name: activeUser.name, masp: activeUser.masp }}
          tipo={tipo}
          durationDays={
            tipo === 'PREMIO'
              ? Math.min(premioDias, premioRemaining)
              : regPackageRule.isComplete
                ? 0
                : regDiasUteis
          }
          anoReferencia={anoReferencia}
          selectedStart={formBlocked ? '' : dataInicio}
          selectedReturn={formBlocked ? '' : effectiveReturn}
          ownFeriasList={feriasList}
          unitEquipes={unitEquipes}
          unitFeriasList={unitFeriasList}
          allUsersById={allUsersById}
          location={location}
          excludeFeriasId={editingId || undefined}
          disabled={formBlocked}
          hasActiveConflict={Boolean(teamConflict && !formBlocked)}
          onSelectStartDate={(iso) => {
            setDataInicio(iso);
            const m = /^(\d{4})-/.exec(iso);
            if (m && !editingId) setAnoReferencia(Number(m[1]));
          }}
        />

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={observacao}
            disabled={formBlocked}
            onChange={(e) => setObservacao(e.target.value.slice(0, 200))}
            placeholder="Observação opcional..."
            className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={saving || formBlocked}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {editingId ? <CheckCircle2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{saving ? 'Salvando...' : editingId ? 'Salvar Alteração' : 'Lançar Previsão'}</span>
          </button>
        </div>
      </form>

      <div className="space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5" />
          <span>Meus Períodos ({feriasList.length})</span>
        </div>
        {loading ? (
          <p className="text-xs text-slate-500 italic">Carregando...</p>
        ) : feriasList.length === 0 ? (
          <p className="text-xs text-slate-500 italic bg-slate-950 p-4 rounded-xl border border-slate-800 text-center">
            Nenhum período de férias registrado ainda.
          </p>
        ) : (
          feriasList.map((f) => {
            const isApproved = f.statusAprovacao === 'APROVADA';
            return (
              <div
                key={f.id}
                className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                  isApproved ? 'bg-emerald-950/20 border-emerald-500/40' : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        f.tipo === 'PREMIO' ? 'bg-cyan-500/20 text-cyan-300' : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {f.tipo === 'PREMIO' ? 'Férias-Prêmio' : 'Regulamentares'}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase inline-flex items-center gap-1 ${
                        isApproved ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-amber-200'
                      }`}
                    >
                      {isApproved ? <ShieldCheck className="w-3 h-3" /> : null}
                      {isApproved ? 'Férias Aprovada' : 'Previsão de Férias'}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-200">
                    <strong>{formatDateBr(f.dataInicio)} → {formatDateBr(f.dataRetorno)}</strong> • Ref. {f.anoReferencia} ({f.diasUteis} úteis / {f.diasCorridos} corridos)
                  </div>
                </div>
                {isApproved ? (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[10px] text-slate-400">
                    <Lock className="w-3 h-3" />
                    Aprovada
                  </span>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(f.id);
                        setTipo(f.tipo);
                        setAnoReferencia(Number(f.anoReferencia));
                        setDataInicio(f.dataInicio);
                        setRegDiasUteis(Number(f.diasUteis) || 10);
                        setPremioDias(Math.max(1, Math.min(30, Number(f.diasCorridos || 30))));
                        setObservacao(f.observacao || '');
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-900"
                      title="Editar previsão"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === f.id}
                      onClick={() => handleDelete(f.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-900"
                      title="Excluir previsão"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
