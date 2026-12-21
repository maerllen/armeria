import React, { useEffect, useState, useMemo } from 'react';
import {
  X,
  Flag,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  Users,
  Car,
  Plane,
  Dog,
  DollarSign,
  Target,
  ShieldCheck,
  Package
} from 'lucide-react';
import {
  PopOperacional,
  PopResumoEncerramento,
  PopEncerramentoPreso,
  PopEncerramentoMaterialApreendido,
  PopEncerramentoMaterialCategoria
} from '../types';
import { storage } from '../services/storage';

interface PopEncerrarGerenciaModalProps {
  pop: PopOperacional;
  onClose: () => void;
  onClosedSuccess: (closedPop: PopOperacional) => void;
}

const MATERIAL_CATEGORIES: Array<{ value: PopEncerramentoMaterialCategoria; label: string }> = [
  { value: 'ARMA_FOGO', label: 'Arma de Fogo' },
  { value: 'MUNICAO', label: 'Munição' },
  { value: 'DROGA', label: 'Entorpecente / Droga' },
  { value: 'VEICULO', label: 'Veículo' },
  { value: 'ELETRONICO', label: 'Eletrônico' },
  { value: 'DINHEIRO', label: 'Valores / Espécie' },
  { value: 'DOCUMENTO', label: 'Documento' },
  { value: 'OUTRO', label: 'Outro Material' }
];

const PRISAO_TYPES: Array<{ value: NonNullable<PopEncerramentoPreso['tipoPrisao']>; label: string }> = [
  { value: 'MANDADO', label: 'Mandado' },
  { value: 'FLAGRANTE', label: 'Flagrante' },
  { value: 'MENOR_APREENDIDO', label: 'Menor Apreendido' },
  { value: 'OUTRO', label: 'Outro' }
];

export const PopEncerrarGerenciaModal: React.FC<PopEncerrarGerenciaModalProps> = ({
  pop,
  onClose,
  onClosedSuccess
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canClose, setCanClose] = useState(false);
  const [pendingSupportUnits, setPendingSupportUnits] = useState<string[]>([]);
  const [resumo, setResumo] = useState<PopResumoEncerramento | null>(null);
  const [sinopse, setSinopse] = useState(pop.sinopseEncerramento || '');
  const [activeTab, setActiveTab] = useState<'GERAL' | 'EFETIVIDADE' | 'FINANCAS'>('GERAL');

  // Mini-form states for adding arrests / seized materials
  const [newPresoNome, setNewPresoNome] = useState('');
  const [newPresoCpf, setNewPresoCpf] = useState('');
  const [newPresoTipo, setNewPresoTipo] = useState<NonNullable<PopEncerramentoPreso['tipoPrisao']>>('MANDADO');
  const [newPresoAlvo, setNewPresoAlvo] = useState('');

  const [newMatCat, setNewMatCat] = useState<PopEncerramentoMaterialCategoria>('ARMA_FOGO');
  const [newMatDesc, setNewMatDesc] = useState('');
  const [newMatQty, setNewMatQty] = useState('1');
  const [newMatUnit, setNewMatUnit] = useState('un');
  const [newMatAlvo, setNewMatAlvo] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      const res = await storage.getPopEncerramentoResumo(pop.id);
      if (!active) return;
      if (!res.success || !res.data) {
        setError(res.error || 'Erro ao carregar consolidação sistêmica da operação.');
        setLoading(false);
        return;
      }
      setCanClose(Boolean(res.data.canClose));
      setPendingSupportUnits(Array.isArray(res.data.pendingSupportUnits) ? res.data.pendingSupportUnits : []);
      setResumo(res.data.resumoSugerido || null);
      if (res.data.resumoSugerido?.sinopse && !sinopse) {
        setSinopse(String(res.data.resumoSugerido.sinopse).slice(0, 200));
      }
      setLoading(false);
    };
    load();
    return () => {
      active = false;
    };
  }, [pop.id]);

  const computedStats = useMemo(() => {
    if (!resumo) {
      return { custoTotal: 0, totalPrevistos: 0, totalCumpridos: 0, taxaSucesso: 0, totalPresos: 0 };
    }
    const custoTotal =
      Math.round(
        (Number(resumo.gastoHospedagem || 0) +
          Number(resumo.gastoAlimentacao || 0) +
          Number(resumo.gastoCombustivel || 0) +
          Number(resumo.gastoVoo || 0) +
          Number(resumo.outrosGastos || 0)) *
          100
      ) / 100;
    const totalPrevistos = resumo.alvosResultados.length;
    const totalCumpridos = resumo.alvosResultados.filter(a => a.cumprido).length;
    const taxaSucesso =
      totalPrevistos > 0 ? Math.round((totalCumpridos / totalPrevistos) * 1000) / 10 : 100;
    const totalPresos = Math.max(Number(resumo.totalPresos || 0), resumo.presosDetalhes.length);
    return { custoTotal, totalPrevistos, totalCumpridos, taxaSucesso, totalPresos };
  }, [resumo]);

  const handleAddPreso = () => {
    const nome = newPresoNome.trim();
    if (!nome || !resumo) return;
    const nextItem: PopEncerramentoPreso = {
      id: `pr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      nome,
      cpf: newPresoCpf.trim() || undefined,
      tipoPrisao: newPresoTipo,
      alvoLabel: newPresoAlvo.trim() || undefined
    };
    const nextList = [...resumo.presosDetalhes, nextItem];
    setResumo({
      ...resumo,
      presosDetalhes: nextList,
      totalPresos: Math.max(resumo.totalPresos, nextList.length)
    });
    setNewPresoNome('');
    setNewPresoCpf('');
    setNewPresoAlvo('');
  };

  const handleRemovePreso = (id: string) => {
    if (!resumo) return;
    const nextList = resumo.presosDetalhes.filter(p => p.id !== id);
    setResumo({
      ...resumo,
      presosDetalhes: nextList,
      totalPresos: nextList.length
    });
  };

  const handleAddMaterial = () => {
    const descricao = newMatDesc.trim();
    if (!descricao || !resumo) return;
    const nextItem: PopEncerramentoMaterialApreendido = {
      id: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      categoria: newMatCat,
      descricao,
      quantidade: Math.max(1, Number(newMatQty || 1)),
      unidadeMedida: newMatUnit.trim() || 'un',
      alvoLabel: newMatAlvo.trim() || undefined
    };
    setResumo({
      ...resumo,
      materiaisApreendidos: [...resumo.materiaisApreendidos, nextItem]
    });
    setNewMatDesc('');
    setNewMatQty('1');
    setNewMatAlvo('');
  };

  const handleRemoveMaterial = (id: string) => {
    if (!resumo) return;
    setResumo({
      ...resumo,
      materiaisApreendidos: resumo.materiaisApreendidos.filter(m => m.id !== id)
    });
  };

  const handleConfirmClose = async () => {
    if (!resumo || !canClose) return;
    const trimmedSinopse = sinopse.trim();
    if (!trimmedSinopse) {
      setError('Informe a sinopse final da operação (máximo de 200 caracteres).');
      setActiveTab('GERAL');
      return;
    }
    if (trimmedSinopse.length > 200) {
      setError(`A sinopse deve conter no máximo 200 caracteres (atual: ${trimmedSinopse.length}).`);
      setActiveTab('GERAL');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payloadResumo: PopResumoEncerramento = {
        ...resumo,
        sinopse: trimmedSinopse,
        totalPresos: computedStats.totalPresos,
        custoTotalEstimado: computedStats.custoTotal,
        totalAlvosPrevistos: computedStats.totalPrevistos,
        totalAlvosCumpridos: computedStats.totalCumpridos,
        taxaSucessoPercent: computedStats.taxaSucesso
      };
      const res = await storage.encerrarPop(pop.id, {
        sinopseEncerramento: trimmedSinopse,
        resumoEncerramento: payloadResumo
      });
      if (!res.success || !res.data) {
        setError(res.error || 'Erro ao encerrar e arquivar POP de Gerência.');
        return;
      }
      onClosedSuccess(res.data);
    } finally {
      setSaving(false);
    }
  };

  const formatBrl = (v: number) =>
    Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-slate-950/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
              <Flag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-100 truncate">
                Encerramento Sistêmico e Arquivamento — POP de Gerência
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {pop.codigoUnico || pop.id} · {pop.tituloPop || 'Operação Policial'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
              <span>Consolidando efetivo, viaturas, distâncias, aeronaves, animais e relatórios vinculados...</span>
            </div>
          ) : (
            <>
              {error && (
                <div className="bg-red-950/60 border border-red-500/40 rounded-lg p-3 text-red-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {!canClose && pendingSupportUnits.length > 0 && (
                <div className="bg-red-950/60 border border-red-500/40 rounded-lg p-3.5 text-red-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold text-red-300">
                      Encerramento bloqueado — {pendingSupportUnits.length} POP(s) de Apoio em aberto
                    </div>
                    <p>
                      Somente após o encerramento de todos os POPs de apoio das equipes este POP de Gerência poderá ser finalizado e arquivado. Pendentes: <strong>{pendingSupportUnits.join(', ')}</strong>.
                    </p>
                  </div>
                </div>
              )}

              {resumo && (
                <>
                  {/* Systemic KPI Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Users className="w-3 h-3 text-amber-400" /> Policiais
                      </div>
                      <div className="text-lg font-bold text-slate-100 tabular-nums mt-0.5">
                        {resumo.totalPoliciais}
                      </div>
                    </div>
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Car className="w-3 h-3 text-sky-400" /> Viaturas
                      </div>
                      <div className="text-lg font-bold text-slate-100 tabular-nums mt-0.5">
                        {resumo.totalViaturas}
                      </div>
                    </div>
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Plane className="w-3 h-3 text-cyan-400" /> Aeronaves
                      </div>
                      <div className="text-lg font-bold text-slate-100 tabular-nums mt-0.5">
                        {resumo.totalAeronaves}
                      </div>
                    </div>
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Dog className="w-3 h-3 text-emerald-400" /> Animais
                      </div>
                      <div className="text-lg font-bold text-slate-100 tabular-nums mt-0.5">
                        {resumo.totalAnimais}
                      </div>
                    </div>
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-rose-400" /> Presos
                      </div>
                      <div className="text-lg font-bold text-slate-100 tabular-nums mt-0.5">
                        {computedStats.totalPresos}
                      </div>
                    </div>
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Target className="w-3 h-3 text-emerald-400" /> Taxa Sucesso
                      </div>
                      <div className="text-lg font-bold text-emerald-400 tabular-nums mt-0.5">
                        {computedStats.taxaSucesso.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
                      </div>
                    </div>
                  </div>

                  {/* Section Tabs */}
                  <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('GERAL')}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                        activeTab === 'GERAL'
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-950 text-slate-300 border border-slate-800 hover:text-white'
                      }`}
                    >
                      1. Sinopse e Recursos
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('EFETIVIDADE')}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                        activeTab === 'EFETIVIDADE'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-950 text-slate-300 border border-slate-800 hover:text-white'
                      }`}
                    >
                      2. Presos, Materiais e Alvos ({computedStats.totalCumpridos}/{computedStats.totalPrevistos})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('FINANCAS')}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                        activeTab === 'FINANCAS'
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-slate-950 text-slate-300 border border-slate-800 hover:text-white'
                      }`}
                    >
                      3. Logística e Finanças ({formatBrl(computedStats.custoTotal)})
                    </button>
                  </div>

                  {/* TAB 1: Sinopse & Systemic Counts */}
                  {activeTab === 'GERAL' && (
                    <div className="space-y-4">
                      <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="font-bold text-amber-300 uppercase tracking-wider text-[11px]">
                            Sinopse de Encerramento da Operação * (máximo 200 caracteres)
                          </label>
                          <span
                            className={`text-[11px] font-mono tabular-nums ${
                              sinopse.length > 200
                                ? 'text-red-400 font-bold'
                                : sinopse.length >= 180
                                ? 'text-amber-300'
                                : 'text-slate-400'
                            }`}
                          >
                            {sinopse.length}/200
                          </span>
                        </div>
                        <textarea
                          rows={3}
                          maxLength={200}
                          value={sinopse}
                          onChange={e => setSinopse(e.target.value.slice(0, 200))}
                          placeholder="Descreva de forma objetiva o desfecho da operação (ex.: Cumprimento integral de 4 mandados de busca e 2 de prisão com apreensão de armamento, sem intercorrências)."
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 outline-none focus:border-amber-400"
                        />
                        <p className="text-[11px] text-slate-400">
                          Esta sinopse será arquivada no histórico da unidade e exibida nos relatórios de <strong>Logística e Finanças</strong> e <strong>Efetividade</strong>.
                        </p>
                      </div>

                      <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-3">
                        <div className="font-bold text-slate-200 uppercase tracking-wider text-[11px]">
                          Totais Sistêmicos Consolidados (ajustáveis se necessário)
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Policiais</label>
                            <input
                              type="number"
                              min={0}
                              value={resumo.totalPoliciais}
                              onChange={e =>
                                setResumo({ ...resumo, totalPoliciais: Math.max(0, Number(e.target.value || 0)) })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Viaturas</label>
                            <input
                              type="number"
                              min={0}
                              value={resumo.totalViaturas}
                              onChange={e =>
                                setResumo({ ...resumo, totalViaturas: Math.max(0, Number(e.target.value || 0)) })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Aeronaves</label>
                            <input
                              type="number"
                              min={0}
                              value={resumo.totalAeronaves}
                              onChange={e =>
                                setResumo({ ...resumo, totalAeronaves: Math.max(0, Number(e.target.value || 0)) })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Animais (Cães)</label>
                            <input
                              type="number"
                              min={0}
                              value={resumo.totalAnimais}
                              onChange={e =>
                                setResumo({ ...resumo, totalAnimais: Math.max(0, Number(e.target.value || 0)) })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Distância (km)</label>
                            <input
                              type="number"
                              min={0}
                              step="0.1"
                              value={resumo.distanciaTotalKm}
                              onChange={e =>
                                setResumo({ ...resumo, distanciaTotalKm: Math.max(0, Number(e.target.value || 0)) })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Voo (min)</label>
                            <input
                              type="number"
                              min={0}
                              value={resumo.tempoVooTotalMin}
                              onChange={e =>
                                setResumo({ ...resumo, tempoVooTotalMin: Math.max(0, Number(e.target.value || 0)) })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 tabular-nums"
                            />
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Fontes consolidadas automaticamente: {resumo.popsApoioEncerradosCount} POP(s) de apoio encerrado(s) · {resumo.relatoriosVinculadosCount} relatório(s) de operação vinculado(s).
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: Presos, Materiais Apreendidos e Resultado dos Alvos */}
                  {activeTab === 'EFETIVIDADE' && (
                    <div className="space-y-4">
                      {/* Alvos e Taxa de Sucesso */}
                      <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-emerald-300 uppercase tracking-wider text-[11px]">
                            Resultado por Alvo ({computedStats.totalCumpridos}/{computedStats.totalPrevistos} cumpridos · Taxa: {computedStats.taxaSucesso}%)
                          </span>
                        </div>
                        {resumo.alvosResultados.length === 0 ? (
                          <p className="text-slate-500 italic">Nenhum alvo cadastrado neste POP.</p>
                        ) : (
                          <div className="space-y-2">
                            {resumo.alvosResultados.map((alvo, idx) => (
                              <div
                                key={alvo.alvoId || idx}
                                className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
                              >
                                <div className="md:col-span-5 min-w-0">
                                  <div className="font-semibold text-slate-100 truncate">{alvo.label}</div>
                                  {alvo.endereco && (
                                    <div className="text-[10px] text-slate-400 truncate">
                                      {alvo.endereco} {alvo.cidade ? `· ${alvo.cidade}` : ''}
                                    </div>
                                  )}
                                </div>
                                <div className="md:col-span-2">
                                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                                    <input
                                      type="checkbox"
                                      checked={alvo.cumprido}
                                      onChange={e => {
                                        const next = resumo.alvosResultados.map((x, i) =>
                                          i === idx ? { ...x, cumprido: e.target.checked } : x
                                        );
                                        setResumo({ ...resumo, alvosResultados: next });
                                      }}
                                      className="accent-emerald-500"
                                    />
                                    <span className={alvo.cumprido ? 'text-emerald-300' : 'text-rose-300'}>
                                      {alvo.cumprido ? 'Cumprido' : 'Não cumprido'}
                                    </span>
                                  </label>
                                </div>
                                <div className="md:col-span-2">
                                  <input
                                    type="number"
                                    min={0}
                                    value={alvo.presosNoAlvo || 0}
                                    onChange={e => {
                                      const next = resumo.alvosResultados.map((x, i) =>
                                        i === idx ? { ...x, presosNoAlvo: Math.max(0, Number(e.target.value || 0)) } : x
                                      );
                                      setResumo({ ...resumo, alvosResultados: next });
                                    }}
                                    placeholder="Presos"
                                    title="Presos neste alvo"
                                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100 tabular-nums"
                                  />
                                </div>
                                <div className="md:col-span-3">
                                  <input
                                    type="text"
                                    value={alvo.materiaisNoAlvo || ''}
                                    onChange={e => {
                                      const next = resumo.alvosResultados.map((x, i) =>
                                        i === idx ? { ...x, materiaisNoAlvo: e.target.value } : x
                                      );
                                      setResumo({ ...resumo, alvosResultados: next });
                                    }}
                                    placeholder="Materiais / obs. do alvo"
                                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Presos */}
                      <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-rose-300 uppercase tracking-wider text-[11px]">
                            Presos / Conduzidos ({computedStats.totalPresos})
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-slate-400">Total consolidado:</span>
                            <input
                              type="number"
                              min={resumo.presosDetalhes.length}
                              value={computedStats.totalPresos}
                              onChange={e =>
                                setResumo({
                                  ...resumo,
                                  totalPresos: Math.max(resumo.presosDetalhes.length, Number(e.target.value || 0))
                                })
                              }
                              className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <input
                            type="text"
                            value={newPresoNome}
                            onChange={e => setNewPresoNome(e.target.value)}
                            placeholder="Nome do preso / conduzido"
                            className="sm:col-span-4 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                          />
                          <input
                            type="text"
                            value={newPresoCpf}
                            onChange={e => setNewPresoCpf(e.target.value)}
                            placeholder="CPF (opcional)"
                            className="sm:col-span-2 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                          />
                          <select
                            value={newPresoTipo}
                            onChange={e => setNewPresoTipo(e.target.value as any)}
                            className="sm:col-span-2 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                          >
                            {PRISAO_TYPES.map(t => (
                              <option key={t.value} value={t.value}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={newPresoAlvo}
                            onChange={e => setNewPresoAlvo(e.target.value)}
                            placeholder="Alvo / Local"
                            className="sm:col-span-2 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={handleAddPreso}
                            className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-bold inline-flex items-center justify-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" /> Adicionar
                          </button>
                        </div>

                        {resumo.presosDetalhes.length > 0 && (
                          <div className="space-y-1.5">
                            {resumo.presosDetalhes.map(p => (
                              <div
                                key={p.id}
                                className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded px-3 py-1.5"
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold text-slate-100">{p.nome}</span>
                                  {p.cpf && <span className="text-slate-400 ml-2">CPF: {p.cpf}</span>}
                                  <span className="text-slate-400 ml-2">· {p.tipoPrisao || 'MANDADO'}</span>
                                  {p.alvoLabel && <span className="text-slate-400 ml-2">· {p.alvoLabel}</span>}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemovePreso(p.id)}
                                  className="text-red-400 hover:text-red-300"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Materiais Apreendidos */}
                      <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-2.5">
                        <div className="font-bold text-amber-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5" /> Materiais Apreendidos ({resumo.materiaisApreendidos.length})
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <select
                            value={newMatCat}
                            onChange={e => setNewMatCat(e.target.value as PopEncerramentoMaterialCategoria)}
                            className="sm:col-span-3 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                          >
                            {MATERIAL_CATEGORIES.map(c => (
                              <option key={c.value} value={c.value}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={newMatDesc}
                            onChange={e => setNewMatDesc(e.target.value)}
                            placeholder="Descrição (ex.: Pistola 9mm, Maconha, Celular)"
                            className="sm:col-span-4 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                          />
                          <input
                            type="number"
                            min={1}
                            value={newMatQty}
                            onChange={e => setNewMatQty(e.target.value)}
                            className="sm:col-span-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100 tabular-nums"
                          />
                          <input
                            type="text"
                            value={newMatUnit}
                            onChange={e => setNewMatUnit(e.target.value)}
                            placeholder="un/g/kg"
                            className="sm:col-span-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                          />
                          <input
                            type="text"
                            value={newMatAlvo}
                            onChange={e => setNewMatAlvo(e.target.value)}
                            placeholder="Alvo"
                            className="sm:col-span-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={handleAddMaterial}
                            className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-bold inline-flex items-center justify-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" /> Adicionar
                          </button>
                        </div>

                        {resumo.materiaisApreendidos.length > 0 && (
                          <div className="space-y-1.5">
                            {resumo.materiaisApreendidos.map(m => (
                              <div
                                key={m.id}
                                className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded px-3 py-1.5"
                              >
                                <div className="min-w-0">
                                  <span className="text-amber-300 font-semibold">[{m.categoria}]</span>{' '}
                                  <span className="font-semibold text-slate-100">{m.descricao}</span>
                                  <span className="text-slate-400 ml-2 tabular-nums">
                                    · {m.quantidade} {m.unidadeMedida || 'un'}
                                  </span>
                                  {m.alvoLabel && <span className="text-slate-400 ml-2">· {m.alvoLabel}</span>}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMaterial(m.id)}
                                  className="text-red-400 hover:text-red-300"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 3: Logística e Finanças */}
                  {activeTab === 'FINANCAS' && (
                    <div className="space-y-4">
                      <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-3">
                        <div className="font-bold text-sky-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                          <DollarSign className="w-3.5 h-3.5" /> Gastos Operacionais Estimados (Relatório Logística e Finanças)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Hospedagens (R$)</label>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={resumo.gastoHospedagem}
                              onChange={e =>
                                setResumo({ ...resumo, gastoHospedagem: Math.max(0, Number(e.target.value || 0)) })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Alimentação / Diárias (R$)</label>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={resumo.gastoAlimentacao}
                              onChange={e =>
                                setResumo({ ...resumo, gastoAlimentacao: Math.max(0, Number(e.target.value || 0)) })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Combustível / Km (R$)</label>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={resumo.gastoCombustivel}
                              onChange={e =>
                                setResumo({ ...resumo, gastoCombustivel: Math.max(0, Number(e.target.value || 0)) })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Horas de Voo (R$)</label>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={resumo.gastoVoo}
                              onChange={e =>
                                setResumo({ ...resumo, gastoVoo: Math.max(0, Number(e.target.value || 0)) })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Outros Gastos (R$)</label>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={resumo.outrosGastos}
                              onChange={e =>
                                setResumo({ ...resumo, outrosGastos: Math.max(0, Number(e.target.value || 0)) })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 tabular-nums"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                          <span className="text-slate-300 font-semibold">Custo Total Estimado da Operação</span>
                          <span className="text-base font-bold text-sky-300 tabular-nums">
                            {formatBrl(computedStats.custoTotal)}
                          </span>
                        </div>
                      </div>

                      {resumo.distanciasPorUnidade.length > 0 && (
                        <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-2">
                          <div className="font-bold text-slate-200 uppercase tracking-wider text-[11px]">
                            Distâncias e Recursos por Unidade ({resumo.distanciasPorUnidade.length})
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                              <thead>
                                <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                                  <th className="py-1.5 pr-2">Unidade</th>
                                  <th className="py-1.5 px-2">Papel</th>
                                  <th className="py-1.5 px-2 text-right">Distância</th>
                                  <th className="py-1.5 px-2 text-right">Policiais</th>
                                  <th className="py-1.5 px-2 text-right">Viaturas</th>
                                  <th className="py-1.5 px-2 text-right">Aeronaves</th>
                                  <th className="py-1.5 pl-2 text-right">Animais</th>
                                </tr>
                              </thead>
                              <tbody>
                                {resumo.distanciasPorUnidade.map((u, idx) => (
                                  <tr key={`${u.unidadeNome}-${idx}`} className="border-b border-slate-800/60">
                                    <td className="py-1.5 pr-2 font-medium text-slate-200">{u.unidadeNome}</td>
                                    <td className="py-1.5 px-2 text-slate-400">{u.popTipo}</td>
                                    <td className="py-1.5 px-2 text-right tabular-nums text-slate-200">
                                      {Number(u.distanciaKm || 0).toFixed(1)} km
                                    </td>
                                    <td className="py-1.5 px-2 text-right tabular-nums text-slate-200">{u.policiais}</td>
                                    <td className="py-1.5 px-2 text-right tabular-nums text-slate-200">{u.viaturas}</td>
                                    <td className="py-1.5 px-2 text-right tabular-nums text-slate-200">{u.aeronaves}</td>
                                    <td className="py-1.5 pl-2 text-right tabular-nums text-slate-200">{u.animais}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-800 bg-slate-950/70">
          <div className="text-[11px] text-slate-400">
            Ao confirmar, o POP será arquivado no histórico com impressão disponível para <strong>Logística e Finanças</strong> e <strong>Efetividade</strong>.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={loading || saving || !canClose || !resumo}
              onClick={handleConfirmClose}
              className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>Encerrar e Arquivar POP</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
